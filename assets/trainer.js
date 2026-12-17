/* ============================================================
   trainer.js — حائط القاعة: كلمة سر، بطاقات، ترتيب، عدّاد،
   وأدوات التعتيم (تلقائي/يدوي) والقص.
   ============================================================ */
(function () {
  const AW = window.AW, cfg = AW.cfg;
  const $ = (s) => document.querySelector(s);
  const SS = {
    get(k) { try { return sessionStorage.getItem("awt_" + k) || ""; } catch (e) { return ""; } },
    set(k, v) { try { sessionStorage.setItem("awt_" + k, v); } catch (e) {} },
    del(k) { try { sessionStorage.removeItem("awt_" + k); } catch (e) {} }
  };
  let pass = SS.get("pass");
  let token = "";
  let timer = null, records = [];
  const photoCache = {}; // sid -> dataUrl (تُقرأ مرة واحدة فقط)

  async function ensurePhotos() {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (photoCache[r.sid]) { r.photo = photoCache[r.sid]; continue; }
      if (!r.hasPhoto) continue;
      try {
        var p = await AW.backend({ action: "photo", sid: r.sid, token: token });
        if (p && p.dataUrl) { photoCache[r.sid] = p.dataUrl; r.photo = p.dataUrl; }
      } catch (e) {}
    }
  }

  function gate(html) { $("#gateBody").innerHTML = html; $("#gate").classList.remove("hidden"); $("#wall").classList.add("hidden"); }

  /* ---------- التهيئة ---------- */
  async function boot() {
    if (!AW.backendReady()) {
      gate('<h2>لوحة المدرب غير مربوطة</h2>' +
        '<p class="note danger">لم يُضبط <span class="mono">BACKEND_URL</span> في ملف <span class="mono">config.js</span>. حتى يُضبط، لا تعرض هذه الصفحة أي بيانات — وهذا مقصود: لا يوجد وضع مفتوح.</p>' +
        '<p class="muted">خطوات الربط في ملف README داخل المستودع: نشر تطبيق Apps Script ثم لصق رابطه في config.js.</p>');
      return;
    }
    try {
      const h = await AW.backend({ action: "hello" });
      if (!h.configured) return askCreate();
      if (pass) return login(pass, true);
      return askLogin();
    } catch (e) {
      gate('<h2>تعذّر الوصول إلى السيرفر</h2><p class="note danger">' + AW.esc(e.message) + "</p><p class=\"muted\">تأكد أن تطبيق Apps Script منشور بصلاحية «أي شخص» وأن الرابط ينتهي بـ /exec.</p>");
    }
  }

  function askCreate() {
    // لا يوجد تعيين لكلمة السر من هذه الصفحة: الإعداد يتم من محرر Apps Script فقط،
    // حتى لا يستحوذ أول من يفتح الرابط على اللوحة.
    gate('<h2>اللوحة لم تُفعَّل بعد</h2>' +
      '<p class="note danger">كلمة سر المدرب لم تُعيَّن بعد. تعيينها لا يتم من هذه الصفحة، بل من محرر Apps Script على حساب صاحب الجلسة فقط — بهذا لا يستطيع أي شخص يملك الرابط أن يستحوذ على اللوحة.</p>' +
      '<h3 style="margin-top:12px">خطوات التفعيل (مرة واحدة)</h3>' +
      '<ol class="muted" style="line-height:2">' +
      '<li>افتح <span class="mono">script.google.com</span> بحساب صاحب الجلسة، وافتح مشروع <strong>awareness-live backend</strong>.</li>' +
      '<li>في أعلى الملف سطر اسمه <span class="mono">NEW_TRAINER_PASSWORD</span> — اكتب كلمة السر بين علامتي التنصيص (٨ أحرف على الأقل).</li>' +
      '<li>احفظ بـ Ctrl+S (أو ⌘+S).</li>' +
      '<li>من قائمة الدوال أعلى المحرر اختر <span class="mono">setTrainerPassword</span> ثم اضغط <strong>Run</strong>.</li>' +
      '<li>ارجع إلى هذه الصفحة واكتب كلمة السر.</li>' +
      '</ol>' +
      '<p class="muted">نسيت الكلمة لاحقًا؟ شغّل <span class="mono">resetTrainerPassword</span> من المحرر ثم أعد الخطوات.</p>' +
      '<div class="row" style="margin-top:10px"><button class="primary" id="btnRecheck">تحقّقت من المحرر — أعد المحاولة</button></div>');
    const btn = $("#btnRecheck");
    if (btn) btn.onclick = () => boot();
  }

  function askLogin() {
    gate('<h2>كلمة سر المدرب</h2>' +
      '<div style="max-width:420px"><input id="p1" type="password" placeholder="كلمة السر"></div>' +
      '<div class="row" style="margin-top:10px"><button class="primary" id="btnLogin">دخول</button></div>' +
      '<p class="muted" style="margin-top:8px">تُتحقق الكلمة على السيرفر، ولا تُحفظ في الرابط.</p>');
    $("#btnLogin").onclick = () => login($("#p1").value, false);
    $("#p1").addEventListener("keydown", (e) => { if (e.key === "Enter") login($("#p1").value, false); });
  }

  async function login(p, silent) {
    try {
      const r = await AW.backend({ action: "auth", pass: p });
      if (!r.ok) {
        SS.del("pass"); pass = ""; token = "";
        if (r.locked) { gate('<h2>اللوحة مقفولة مؤقتًا</h2><p class="note danger">' + AW.esc(r.error) + "</p>"); return; }
        askLogin();
        if (!silent) AW.toast(r.error || "كلمة السر غير صحيحة.");
        return;
      }
      token = r.token || "";
      pass = p; SS.set("pass", p);
      $("#gate").classList.add("hidden");
      $("#wall").classList.remove("hidden");
      refresh();
      clearInterval(timer);
      timer = setInterval(() => { if (!document.hidden) refresh(); }, 3000);
    } catch (e) { gate('<h2>خطأ</h2><p class="note danger">' + AW.esc(e.message) + "</p>"); }
  }

  /* ---------- التحديث ---------- */
  async function refresh() {
    try {
      const r = await AW.backend({ action: "list", token: token });
      records = (r.records || []);
      await ensurePhotos();
      render(r.counts || {});
      $("#livePill").className = "pill ok";
      $("#livePill").textContent = "مباشر · " + new Date().toLocaleTimeString("ar-EG");
    } catch (e) {
      if (/انتهت الجلسة|expired/.test(e.message) && pass) {
        try {
          const a = await AW.backend({ action: "auth", pass: pass });
          if (a.ok) { token = a.token; return refresh(); }
        } catch (e2) {}
      }
      $("#livePill").className = "pill no";
      $("#livePill").textContent = "انقطع الاتصال";
      if (/كلمة|مقفول|locked/.test(e.message)) { SS.del("pass"); pass = ""; token = ""; askLogin(); }
    }
  }

  function render(counts) {
    const total = counts.participants || 0, cons = counts.consented || 0, ph = counts.phish || 0;
    $("#numParticipants").textContent = total;
    $("#numConsented").textContent = cons;
    $("#numPhish").textContent = ph;
    $("#phishLine").textContent = ph + " من " + total + " ضغطوا صفحة الدخول المزيفة (المحاكاة). العدد يشمل غير الموافقين كأرقام فقط.";
    $("#emptyNote").style.display = records.length ? "none" : "block";
    $("#cards").innerHTML = records.map((r) => {
      const d = r.device || {}, n = r.net || {};
      return '<div class="tcard">' +
        '<div class="nm">' + AW.esc(r.name || ("مشارك " + String(r.sid || "").slice(0, 4))) + "</div>" +
        '<div class="muted">' + AW.esc(d.platform || "") + " · " + AW.esc(d.screen || "") + "</div>" +
        '<div class="muted">' + AW.esc(n.country || "") + (n.vpn ? " · " + AW.esc(n.vpn) : "") + "</div>" +
        '<div class="muted mono">' + AW.esc(n.ip || "") + "</div>" +
        '<div class="sc">' + (r.score != null ? r.score : "—") + "</div>" +
        (r.photo ? '<img src="' + r.photo + '" alt="">' : "") +
        '<div class="row" style="margin-top:8px"><button class="ghost" data-open="' + AW.esc(r.sid) + '">عرض / تنقيح</button></div>' +
        "</div>";
    }).join("");
    document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openCard(b.getAttribute("data-open")));

    const sorted = records.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
    $("#ranking").innerHTML = sorted.length ? sorted.map((r, i) =>
      '<div class="rank-row"><span>' + (i + 1) + ". " + AW.esc(r.name) + "</span><span class=\"pill\">" + (r.score != null ? r.score : "—") + "</span></div>").join("")
      : '<p class="muted">لا بيانات بعد.</p>';
  }

  /* ---------- بطاقة + أدوات التنقيح ---------- */
  function openCard(sid) {
    const r = records.find((x) => x.sid === sid);
    if (!r) return;
    const d = r.device || {}, n = r.net || {};
    const modal = $("#modal");
    modal.classList.remove("hidden");
    $("#mTitle").textContent = r.name || "بطاقة";
    $("#mBody").innerHTML =
      '<div class="grid">' +
      '<div><div class="kv">' +
      '<div class="k">الجهاز</div><div>' + AW.esc(d.platform || "—") + "</div>" +
      '<div class="k">الشاشة</div><div>' + AW.esc(d.screen || "—") + "</div>" +
      '<div class="k">المنطقة الزمنية</div><div>' + AW.esc(d.tz || "—") + "</div>" +
      '<div class="k">كرت الرسوم</div><div class="mono">' + AW.esc(d.gpu || "—") + "</div>" +
      '<div class="k">IP</div><div class="mono">' + AW.esc(n.ip || "—") + "</div>" +
      '<div class="k">المزوّد</div><div>' + AW.esc(n.isp || "—") + "</div>" +
      '<div class="k">الموقع</div><div>' + AW.esc(n.country || "—") + "</div>" +
      '<div class="k">WebRTC</div><div class="mono">' + AW.esc(r.rtc || "—") + "</div>" +
      '<div class="k">الكاميرا</div><div>' + (r.camera ? "فُتحت" : "لم تُفتح") + "</div>" +
      '<div class="k">السيناريوهات</div><div>' + (r.quiz != null ? r.quiz + "/10" : "—") + "</div>" +
      '<div class="k">قبلي/بعدي</div><div>' + (r.pre != null ? r.pre : "—") + " / " + (r.post != null ? r.post : "—") + "</div>" +
      '<div class="k">التصيّد</div><div>' + (r.phish ? "ضغط" : "لم يضغط") + "</div>" +
      "</div></div>" +
      '<div>' + (r.photo
        ? '<div class="toolbar">' +
          '<button id="tFace">تعتيم الوجوه تلقائيًا</button>' +
          '<button id="tBrush">فرشاة تعتيم</button>' +
          '<button id="tCrop">قص</button>' +
          '<button id="tUndo">إعادة</button>' +
          '<button id="tSave">نزّل نسخة منظّفة</button>' +
          "</div><canvas id=\"rc\"></canvas><p class=\"muted\" id=\"rcHint\"></p>"
        : '<p class="muted">لا صورة لهذا المشارك (لم يختر صورة، أو لم يوافق).</p>') +
      "</div></div>";
    $("#mClose").onclick = () => modal.classList.add("hidden");
    if (r.photo) initRedactor(r.photo);
  }

  function initRedactor(src) {
    const cv = $("#rc"), hint = $("#rcHint");
    const ctx = cv.getContext("2d");
    const img = new Image();
    let mode = "none", drag = null;
    img.onload = () => {
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      hint.textContent = "أدوات التنقيح تعمل على هذه النسخة داخل المتصفح فقط. النسخة الأصلية عند المشارك لا تتغير.";
    };
    img.src = src;

    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
    };
    cv.addEventListener("pointerdown", (e) => {
      const p = pos(e);
      if (mode === "brush") { AW.blurRect(cv, p.x - 22, p.y - 22, 44, 44, 14); }
      else if (mode === "crop") { drag = { x: p.x, y: p.y, w: 0, h: 0 }; }
    });
    cv.addEventListener("pointermove", (e) => {
      const p = pos(e);
      if (mode === "brush" && e.buttons === 1) AW.blurRect(cv, p.x - 22, p.y - 22, 44, 44, 14);
      if (mode === "crop" && drag && e.buttons === 1) {
        const snap = drag.snap || ctx.getImageData(0, 0, cv.width, cv.height);
        drag.snap = snap;
        ctx.putImageData(snap, 0, 0);
        ctx.strokeStyle = "#4da3ff"; ctx.lineWidth = 3;
        ctx.strokeRect(drag.x, drag.y, p.x - drag.x, p.y - drag.y);
        drag.w = p.x - drag.x; drag.h = p.y - drag.y;
      }
    });
    cv.addEventListener("pointerup", () => {
      if (mode === "crop" && drag && Math.abs(drag.w) > 10 && Math.abs(drag.h) > 10) {
        const rect = { x: Math.min(drag.x, drag.x + drag.w), y: Math.min(drag.y, drag.y + drag.h), w: Math.abs(drag.w), h: Math.abs(drag.h) };
        const out = AW.cropCanvas(cv, rect);
        cv.width = out.width; cv.height = out.height;
        ctx.drawImage(out, 0, 0);
        hint.textContent = "تم القص. يمكنك المتابعة أو التنزيل.";
      }
      drag = null;
    });

    $("#tBrush").onclick = () => { mode = mode === "brush" ? "none" : "brush"; $("#tBrush").classList.toggle("on", mode === "brush"); hint.textContent = mode === "brush" ? "اسحب بإصبعك أو بالفأرة على الوجه لتعتيمه." : ""; };
    $("#tCrop").onclick = () => { mode = mode === "crop" ? "none" : "crop"; $("#tCrop").classList.toggle("on", mode === "crop"); hint.textContent = mode === "crop" ? "اسحب مستطيلًا حول ما تريد الإبقاء عليه." : ""; };
    $("#tUndo").onclick = () => { ctx.drawImage(img, 0, 0, cv.width, cv.height); hint.textContent = "تمت الإعادة."; };
    $("#tFace").onclick = async () => {
      hint.textContent = "نبحث عن وجوه…";
      const r = await AW.faceBoxes(cv);
      if (!r.ok) { hint.textContent = r.why + " استخدم الفرشاة اليدوية."; return; }
      if (!r.boxes.length) { hint.textContent = "لم نجد وجوهًا واضحة. استخدم الفرشاة اليدوية."; return; }
      r.boxes.forEach((b) => AW.blurRect(cv, b.x, b.y, b.w, b.h, 18));
      hint.textContent = "تم تعتيم " + r.boxes.length + " وجهًا. راجع النتيجة قبل العرض.";
    };
    $("#tSave").onclick = () => cv.toBlob((b) => AW.downloadBlob(b, "redacted.jpg"), "image/jpeg", 0.9);
  }

  /* ---------- بطاقة مجهولة ---------- */
  $("#btnGuess").onclick = () => {
    const pool = records.filter((r) => r.photo || r.name);
    if (!pool.length) return AW.toast("لا بطاقات بعد.");
    const r = pool[Math.floor(Math.random() * pool.length)];
    const d = r.device || {}, n = r.net || {};
    $("#modal").classList.remove("hidden");
    $("#mTitle").textContent = "من هذا؟";
    $("#mBody").innerHTML =
      '<div class="card" style="margin:0">' +
      (r.photo ? '<div class="media-shell" style="max-width:420px"><img src="' + r.photo + '" alt=""><div class="wm">TRAINING</div></div>' : "") +
      '<div class="kv" style="margin-top:10px">' +
      '<div class="k">الجهاز</div><div>' + AW.esc(d.platform || "—") + " · " + AW.esc(d.screen || "") + "</div>" +
      '<div class="k">المكان</div><div>' + AW.esc(n.country || "—") + "</div>" +
      '<div class="k">النتيجة</div><div>' + (r.score != null ? r.score : "—") + "</div>" +
      "</div>" +
      '<div class="row" style="margin-top:12px"><button class="primary" id="gReveal">اكشف الاسم</button></div>' +
      '<div id="gName" style="margin-top:10px;font-weight:800;font-size:1.3rem"></div>' +
      "</div>";
    $("#mClose").onclick = () => $("#modal").classList.add("hidden");
    $("#gReveal").onclick = () => { $("#gName").textContent = r.name || "—"; };
  };

  $("#btnRefresh").onclick = refresh;
  $("#btnOut").onclick = () => { SS.del("pass"); pass = ""; token = ""; clearInterval(timer); askLogin(); };
  $("#btnEnd").onclick = async () => {
    if (!confirm("سيُمسح كل ما جُمع في هذه الجلسة من الجدول ومن مجلد Drive، ولا يمكن التراجع. متابعة؟")) return;
    try {
      const r = await AW.backend({ action: "wipe", token: token });
      AW.toast("تم مسح " + (r.deleted || 0) + " سجلًا وإنهاء الجلسة.");
      refresh();
    } catch (e) { AW.toast("تعذّر المسح: " + e.message); }
  };

  boot();
})();
