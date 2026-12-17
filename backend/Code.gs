/*************************************************************
 * awareness-live — خادم الجلسة (Google Apps Script)
 * -----------------------------------------------------------
 * ما يفعله:
 *   • ينشئ بنفسه جدول Google Sheet ومجلد Drive داخل حساب المدرب
 *     عند أول تشغيل (لا حاجة لإنشائهما يدويًا).
 *   • يستقبل بيانات المشاركين الموافقين فقط، ويحفظ الصور المصغّرة
 *     (بعلامة TRAINING) في مجلد Drive.
 *   • يخزّن كلمة سر المدرب كبصمة SHA-256 + ملح داخل Script Properties.
 *     لا تُكتب كلمة السر في أي ملف داخل المستودع.
 *   • يمسح كل شيء عند «إنهاء الجلسة»، ويمسح تلقائيًا أي سجل أقدم
 *     من SESSION_HOURS عبر مؤقّت كل ساعة.
 *
 * طريقة النشر: انظر README.md (خطوة بخطوة).
 *************************************************************/

var SESSION_HOURS = 12;
var TOKEN_TTL = 1800;      // صلاحية توكن المدرب: ٣٠ دقيقة
var MAX_FAILS = 5;         // بعد ٥ محاولات غلط
var LOCK_MINUTES = 15;     // حظر ١٥ دقيقة
var SHEET_TAB = "participants";
var HEADERS = ["sid", "token_hash", "name", "ts", "device", "net", "rtc",
               "score", "quiz", "pre", "post", "phish", "photo_file_id"];

/* ---------------- أدوات ---------------- */
function P() { return PropertiesService.getScriptProperties(); }

function setup() {
  var p = P();
  if (!p.getProperty("SHEET_ID")) {
    var ss = SpreadsheetApp.create("awareness-live — بيانات الجلسة");
    var sh = ss.getSheets()[0];
    sh.setName(SHEET_TAB);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    p.setProperty("SHEET_ID", ss.getId());
  }
  if (!p.getProperty("FOLDER_ID")) {
    var f = DriveApp.createFolder("awareness-live — صور المشاركين");
    p.setProperty("FOLDER_ID", f.getId());
  }
  if (!p.getProperty("TRIGGER_SET")) {
    try {
      ScriptApp.newTrigger("autoWipe").timeBased().everyHours(1).create();
      p.setProperty("TRIGGER_SET", "1");
    } catch (err) { /* قد يفشل قبل منح الأذونات */ }
  }
  return p;
}

function sheet() {
  var p = setup();
  return SpreadsheetApp.openById(p.getProperty("SHEET_ID")).getSheetByName(SHEET_TAB);
}

function sha(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return raw.map(function (b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function rows() {
  var sh = sheet();
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
}

function findRow(sid) {
  var data = rows();
  for (var i = 0; i < data.length; i++) if (String(data[i][0]) === String(sid)) return i + 2;
  return -1;
}

function num(key) { var v = P().getProperty(key); return v ? parseInt(v, 10) || 0 : 0; }
function bump(key) { P().setProperty(key, String(num(key) + 1)); }

/* ---------------- API ---------------- */
function doPost(e) {
  try {
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { body = {}; }
    var action = body.action;
    var p = setup();

    if (action === "hello") {
      return json({ ok: true, configured: !!p.getProperty("PASS_HASH"), sessionHours: SESSION_HOURS });
    }

    // تعيين كلمة السر ممنوع من الويب نهائيًا: يتم من محرر Apps Script فقط
    // عبر الدالة setTrainerPassword. أي محاولة من هنا تُرفض صراحةً.
    if (action === "setPass" || action === "setPassword" || action === "setTrainerPassword") {
      return json({
        error: "غير مسموح: تعيين كلمة سر المدرب يتم من محرر Apps Script فقط (الدالة setTrainerPassword). لا يمكن تعيينها من الصفحة."
      });
    }

    if (action === "auth") {
      var r = checkPass(body.pass);
      if (r.locked) {
        return json({ ok: false, locked: true, error: "محاولات كثيرة. الحظر لمدة " + r.wait + " دقيقة." });
      }
      if (!r.ok) {
        return json({ ok: false, error: "كلمة سر غير صحيحة. باقي " + r.left + " محاولة قبل الحظر ١٥ دقيقة." });
      }
      var tok = Utilities.getUuid() + "-" + Utilities.getUuid();
      CacheService.getScriptCache().put("tok:" + tok, "1", TOKEN_TTL);
      return json({ ok: true, token: tok, expiresIn: TOKEN_TTL });
    }

    if (action === "push") {
      var rec = body.rec || {};
      if (!rec.sid || !rec.token) return json({ ok: false, msg: "لا معرّف." });
      var tokHash = sha("tok|" + rec.token);
      var sh = sheet();
      var r = findRow(rec.sid);
      var photoId = "";
      if (rec.photo && String(rec.photo).indexOf("data:image/") === 0) {
        photoId = savePhoto(rec.sid, rec.photo);
        if (!photoId && r > 0) photoId = sh.getRange(r, 13).getValue();
      } else if (r > 0) {
        photoId = sh.getRange(r, 13).getValue();
      }
      var line = [
        String(rec.sid), tokHash, String(rec.name || "").slice(0, 60), String(rec.ts || new Date().toISOString()),
        JSON.stringify(rec.device || {}), JSON.stringify(rec.net || {}), String(rec.rtc || ""),
        rec.score === null || rec.score === undefined ? "" : rec.score,
        rec.quiz === null || rec.quiz === undefined ? "" : rec.quiz,
        rec.pre === null || rec.pre === undefined ? "" : rec.pre,
        rec.post === null || rec.post === undefined ? "" : rec.post,
        rec.phish ? "1" : "",
        photoId
      ];
      if (r > 0) sh.getRange(r, 1, 1, HEADERS.length).setValues([line]);
      else sh.appendRow(line);
      return json({ ok: true });
    }

    if (action === "anon") {
      var kind = body.kind === "phish" ? "ANON_PHISH" : "ANON_JOIN";
      bump(kind);
      return json({ ok: true });
    }

    if (action === "list") {
      if (!tokenOk(body.token)) return json({ error: "انتهت الجلسة. أعد تسجيل الدخول.", expired: true });
      var data = rows();
      var out = data.map(function (row) {
        var dev = {}, net = {};
        try { dev = JSON.parse(row[4] || "{}"); } catch (e) {}
        try { net = JSON.parse(row[5] || "{}"); } catch (e) {}
        return {
          sid: row[0], name: row[2], ts: row[3], device: dev, net: net, rtc: row[6],
          score: row[7] === "" ? null : row[7], quiz: row[8] === "" ? null : row[8],
          pre: row[9] === "" ? null : row[9], post: row[10] === "" ? null : row[10],
          phish: String(row[11]) === "1", hasPhoto: !!row[12], photo: ""
        };
      });
      var phishConsented = out.filter(function (o) { return o.phish; }).length;
      return json({
        ok: true,
        records: out,
        counts: {
          consented: out.length,
          participants: out.length + num("ANON_JOIN"),
          phish: phishConsented + num("ANON_PHISH")
        }
      });
    }

    if (action === "photo") {
      if (!tokenOk(body.token)) return json({ error: "انتهت الجلسة. أعد تسجيل الدخول.", expired: true });
      var rr = findRow(body.sid);
      if (rr < 0) return json({ ok: false });
      var fid = sheet().getRange(rr, 13).getValue();
      if (!fid) return json({ ok: false });
      var blob = DriveApp.getFileById(fid).getBlob();
      var b64 = Utilities.base64Encode(blob.getBytes());
      return json({ ok: true, dataUrl: "data:" + (blob.getContentType() || "image/jpeg") + ";base64," + b64 });
    }

    if (action === "del") {
      var idx = findRow(body.sid);
      if (idx < 0) return json({ ok: true, deleted: 0 });
      var sh2 = sheet();
      var stored = String(sh2.getRange(idx, 2).getValue());
      if (stored !== sha("tok|" + String(body.token || ""))) return json({ error: "الرمز غير مطابق." });
      var f2 = sh2.getRange(idx, 13).getValue();
      if (f2) { try { DriveApp.getFileById(f2).setTrashed(true); } catch (e2) {} }
      sh2.deleteRow(idx);
      return json({ ok: true, deleted: 1 });
    }

    if (action === "wipe") {
      if (!tokenOk(body.token)) return json({ error: "انتهت الجلسة. أعد تسجيل الدخول.", expired: true });
      return json({ ok: true, deleted: wipeAll() });
    }

    return json({ error: "إجراء غير معروف: " + action });
  } catch (err) {
    return json({ error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return json({ ok: true, msg: "awareness-live backend. استخدم POST." });
}

/* ---------------- مساعدات ---------------- */
function checkPass(pw) {
  var p = P();
  var lock = Number(p.getProperty("LOCK_UNTIL") || 0);
  if (lock && lock > Date.now()) {
    return { ok: false, locked: true, wait: Math.ceil((lock - Date.now()) / 60000) };
  }
  var hash = p.getProperty("PASS_HASH");
  if (!hash) return { ok: false, locked: false, left: 0 };
  var good = sha(p.getProperty("PASS_SALT") + "|" + String(pw || "")) === hash;
  if (good) {
    p.deleteProperty("FAIL_COUNT");
    p.deleteProperty("LOCK_UNTIL");
    return { ok: true };
  }
  var n = Number(p.getProperty("FAIL_COUNT") || 0) + 1;
  if (n >= MAX_FAILS) {
    p.setProperty("LOCK_UNTIL", String(Date.now() + LOCK_MINUTES * 60000));
    p.deleteProperty("FAIL_COUNT");
    return { ok: false, locked: true, wait: LOCK_MINUTES };
  }
  p.setProperty("FAIL_COUNT", String(n));
  return { ok: false, locked: false, left: MAX_FAILS - n };
}

function tokenOk(tok) {
  if (!tok) return false;
  return CacheService.getScriptCache().get("tok:" + tok) === "1";
}

function savePhoto(sid, dataUrl) {
  try {
    var parts = dataUrl.split(",");
    var meta = parts[0];
    var mime = (meta.match(/data:([^;]+);/) || [])[1] || "image/jpeg";
    var bytes = Utilities.base64Decode(parts[1]);
    var blob = Utilities.newBlob(bytes, mime, "trainee-" + sid + ".jpg");
    var folder = DriveApp.getFolderById(setup().getProperty("FOLDER_ID"));
    var file = folder.createFile(blob);
    return file.getId();
  } catch (err) { return ""; }
}

function wipeAll() {
  var sh = sheet();
  var last = sh.getLastRow();
  var count = 0;
  if (last > 1) {
    var data = sh.getRange(2, 13, last - 1, 1).getValues();
    data.forEach(function (row) {
      if (row[0]) { try { DriveApp.getFileById(row[0]).setTrashed(true); } catch (e) {} }
    });
    count = last - 1;
    sh.deleteRows(2, last - 1);
  }
  P().deleteProperty("ANON_JOIN");
  P().deleteProperty("ANON_PHISH");
  return count;
}

/**
 * تعيين كلمة سر المدرب (من محرر Apps Script فقط).
 * الخطوات: اكتب كلمة السر بين علامتي التنصيص في NEW_TRAINER_PASSWORD
 * ثم احفظ (Ctrl+S) ثم اختر setTrainerPassword من قائمة الدوال واضغط Run.
 */
var NEW_TRAINER_PASSWORD = ""; // <-- اكتب كلمة السر هنا (٨ أحرف على الأقل)

function setTrainerPassword(pw) {
  var pass = String(pw || NEW_TRAINER_PASSWORD || "");
  if (pass.length < 8) {
    throw new Error("كلمة السر قصيرة: ٨ أحرف على الأقل. اكتبها في NEW_TRAINER_PASSWORD أعلى الملف ثم Run.");
  }
  var p = PropertiesService.getScriptProperties();
  var salt = Utilities.getUuid();
  p.setProperty("PASS_SALT", salt);
  p.setProperty("PASS_HASH", sha(salt + "|" + pass));
  Logger.log("Trainer password set. You can now sign in on trainer.html.");
  return "ok";
}

/**
 * للاستخدام الطارئ فقط: يمسح كلمة سر المدرب من Script Properties
 * حتى تُعاد من صفحة المدرب من جديد.
 * طريقة التشغيل: افتح المحرِّر → اختر resetTrainerPassword من قائمة الدوال
 * أعلى الملف → اضغط تشغيل (Run) → امنح الأذونات إن طُلبت.
 */
function resetTrainerPassword() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty("PASS_HASH");
  p.deleteProperty("PASS_SALT");
  Logger.log("Trainer password cleared. Set a new one from trainer.html.");
  return "cleared";
}

function autoWipe() {
  try {
    var sh = sheet();
    var last = sh.getLastRow();
    if (last < 2) return;
    var cutoff = Date.now() - SESSION_HOURS * 3600 * 1000;
    var data = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
    for (var i = data.length - 1; i >= 0; i--) {
      var ts = new Date(data[i][3]).getTime();
      if (!ts || ts < cutoff) {
        if (data[i][12]) { try { DriveApp.getFileById(data[i][12]).setTrashed(true); } catch (e) {} }
        sh.deleteRow(i + 2);
      }
    }
  } catch (e) {}
}
