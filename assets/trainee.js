/* ============================================================
   trainee.js — تشغيل صفحة المشارك خطوة بخطوة.
   ============================================================ */
(function () {
  const AW = window.AW, cfg = AW.cfg;
  const $ = (s) => document.querySelector(s);
  const col = {}; // كل ما جُمع في هذه الجلسة على الجهاز
  let anonJoinSent = false;

  /* ---------- تذييل ---------- */
  (function foot() {
    const el = $("#footTrainer");
    if (!el) return;
    el.innerHTML = '<a href="' + AW.esc(cfg.TRAINER_LINK || "#") + '" target="_blank" rel="noopener">' +
      AW.esc(cfg.TRAINER_NAME || "") + "</a>" + (cfg.TRAINER_TITLE ? " — " + AW.esc(cfg.TRAINER_TITLE) : "");
  })();

  /* ---------- إرسال إلى لوحة المدرب ---------- */
  function buildRec() {
    const f = col.fp || {}, n = col.net || {};
    return {
      sid: AW.state.sid,
      token: AW.state.token,
      name: AW.state.name,
      ts: new Date().toISOString(),
      device: {
        screen: f.screen || "", tz: f.tz || "", cores: f.cores || "", mem: f.mem || "",
        platform: f.platform || "", ua: (f.ua || "").slice(0, 180), gpu: f.webglRenderer || "",
        fpId: f.id || ""
      },
      net: { ip: n.ip || "", isp: n.isp || "", country: n.country || "", vpn: n.vpnHint || "" },
      rtc: (col.rtc || []).join(", "),
      camera: !!col.camera,
      photo: col.photoThumb || "",
      score: col.exposure != null ? col.exposure : null,
      quiz: col.quiz != null ? col.quiz : null,
      pre: col.pre != null ? col.pre : null,
      post: col.post != null ? col.post : null,
      phish: !!col.phishClicked
    };
  }

  let pushTimer = null;
  function push(immediate) {
    if (!AW.backendReady() || !AW.state.joined) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      try {
        if (AW.state.consent) {
          await AW.backend({ action: "push", rec: buildRec() });
        } else if (!anonJoinSent) {
          anonJoinSent = true;
          await AW.backend({ action: "anon", kind: "join" });
        }
        setBackendPill(true);
      } catch (e) { setBackendPill(false, e.message); }
    }, immediate ? 0 : 600);
  }

  function setBackendPill(ok, msg) {
    const p = $("#backendPill");
    if (!p) return;
    if (!AW.backendReady()) { p.className = "pill warn"; p.textContent = "لوحة المدرب غير مربوطة"; p.title = "BACKEND_URL فارغ في config.js"; return; }
    if (ok) { p.className = "pill ok"; p.textContent = "مربوط بلوحة المدرب"; p.title = ""; }
    else { p.className = "pill no"; p.textContent = "تعذّر الإرسال"; p.title = msg || ""; }
  }

  /* ---------- 1) بوابة الدخول ---------- */
  const ckYes = $("#ckYes"), ckNo = $("#ckNo");
  ckYes.addEventListener("change", () => { if (ckYes.checked) ckNo.checked = false; });
  ckNo.addEventListener("change", () => { if (ckNo.checked) ckYes.checked = false; });

  $("#btnEnter").addEventListener("click", () => {
    const name = ($("#tName").value || "").trim();
    const yes = ckYes.checked, no = ckNo.checked;
    if (!name) return AW.toast("اكتب اسمك المعروض أولًا.");
    if (!yes && !no) return AW.toast("اختر: أوافق أو لا أوافق.");
    if (!AW.state.sid) { AW.state.sid = AW.rand(8); AW.state.token = AW.rand(16); AW.LS.set("sid", AW.state.sid); AW.LS.set("token", AW.state.token); }
    AW.state.name = name; AW.state.consent = yes; AW.state.joined = true;
    AW.LS.set("name", name); AW.LS.set("consent", yes); AW.LS.set("joined", true);
    applySession();
    push(true);
  });

  function applySession() {
    $("#gate").classList.add("hidden");
    $("#main").classList.remove("hidden");
    $("#whoName").textContent = AW.state.name;
    const pill = $("#consentPill");
    if (AW.state.consent) { pill.className = "pill ok"; pill.textContent = "موافق: بياناتي تُعرض"; }
    else { pill.className = "pill no"; pill.textContent = "غير موافق: عدد فقط"; }
    $("#consentExplain").textContent = AW.state.consent
      ? "سيظهر اسمك وجهازك وموقعك ونتائجك على شاشة المدرب. صورتك (نسخة صغيرة عليها علامة TRAINING) قد تظهر أيضًا. الفيديو لا يخرج من جهازك."
      : "لن يظهر عنك شيء على شاشة المدرب سوى أنك مشارك في العدد. لا اسم ولا جهاز ولا موقع ولا صورة.";
    setBackendPill(AW.backendReady());
    renderDataList();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (AW.state.joined && AW.state.name) applySession();
  else $("#gateHint").textContent = "لن يُرسل أي شيء قبل أن تختار.";

  /* ---------- 2) البصمة ---------- */
  const kvHtml = (rows) => rows.map((r) => '<div class="k">' + AW.esc(r[0]) + '</div><div class="mono">' + AW.esc(r[1]) + "</div>").join("");

  async function collectAll() {
    const b = $("#btnFp");
    if (b) { b.disabled = true; b.textContent = "نقرأ…"; }
    const fp = AW.fp(); col.fp = fp;
    const bat = await AW.battery(); if (bat) col.battery = bat;
    $("#fpKv").innerHTML = kvHtml([
      ["بصمة الجهاز (ID)", fp.id],
      ["الرسم (Canvas)", fp.canvas],
      ["كرت الرسوم (WebGL)", fp.webglRenderer],
      ["خطوط مثبّتة", fp.fonts.length + ": " + fp.fonts.slice(0, 10).join(", ")],
      ["الشاشة", fp.screen + " · DPR " + fp.dpr],
      ["المنطقة الزمنية", fp.tz + " · " + fp.tzOffset],
      ["اللغات", fp.langs],
      ["أنوية المعالج", String(fp.cores)],
      ["الذاكرة التقديرية", String(fp.mem)],
      ["نظام/منصة", fp.platform],
      ["البطارية", bat ? bat.level + "% " + (bat.charging ? "(تشحن)" : "") : "غير متاح"]
    ]);
    $("#fpOut").classList.remove("hidden");
    if (b) { b.disabled = false; b.textContent = "أعد القراءة"; }

    const net = await AW.network(); col.net = net;
    $("#netKv").innerHTML = kvHtml([
      ["عنوان IP", net.ip || "—"],
      ["المزوّد (ISP)", net.isp || "—"],
      ["الموقع التقريبي", net.country || "—"],
      ["شبكة/ASN", (net.asn || "—") + (net.vpnHint ? " · " + net.vpnHint : "")],
      ["ملاحظة", net.err || "مقروء بدون أي إذن منك"]
    ]);
    $("#netMeaning").textContent = net.vpnHint
      ? "الشبكة تبدو كـ VPN أو استضافة. هذا يخفي مصدر الاتصال، لكنه لا يخفي بصمة المتصفح أعلاه."
      : "المزوّد والبلد معروفان قبل أي إذن. الـVPN يغيّر هذا السطر فقط، ولا يغيّر البصمة.";

    const ips = await AW.rtcIps(); col.rtc = ips;
    $("#rtcKv").innerHTML = kvHtml([["عناوين ظهرت", ips.length ? ips.join(" · ") : "لا شيء (محجوب أو مخفي)"]]);
    const real = ips.filter((i) => /^\d{1,3}(\.\d{1,3}){3}$/.test(i) && !/^0\./.test(i));
    $("#rtcMeaning").textContent = real.length
      ? "ظهر عنوان شبكتك الداخلية (" + real.join(", ") + "). هذا يحدث أحيانًا حتى مع VPN، لأن WebRTC لا يمر به."
      : "المتصفح الحديث يخفي العنوان المحلي وراء اسم عشوائي (.local). هذه حماية جديدة نسبيًا — لا تعتمد عليها وحدها.";
    push();
  }

  $("#btnFp").addEventListener("click", collectAll);

  /* ---------- نافذة الإذن التي تظهر أول ما الصفحة تفتح ---------- */
  const permModal = $("#permModal");
  const permNote = $("#permNote");
  col.perm = "pending";

  function closePerm() {
    if (permModal) permModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  async function requestRealPermissions() {
    let cam = "denied";
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("unsupported");
      const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      st.getTracks().forEach((t) => t.stop());
      cam = "granted";
    } catch (e) {
      cam = (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) ? "blocked" : "unavailable";
    }
    col.cameraPerm = cam;

    let geo = "denied";
    if (navigator.geolocation) {
      geo = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        setTimeout(() => finish("timeout"), 12000);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            col.geo = { lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5), acc: Math.round(pos.coords.accuracy || 0) };
            finish("granted");
          },
          (err) => finish(err && err.code === 1 ? "blocked" : "unavailable"),
          { enableHighAccuracy: false, timeout: 11000, maximumAge: 60000 }
        );
      });
    } else { geo = "unavailable"; }
    col.geoPerm = geo;

    const say = {
      granted: "المتصفح وافق",
      blocked: "المتصفح رفض",
      unavailable: "غير متاح على هذا الجهاز",
      timeout: "لم يصل رد من المتصفح",
      denied: "لم يُطلب"
    };
    if (permNote) {
      permNote.textContent = "الكاميرا: " + say[cam] + " · الموقع: " + say[geo] + ". الصفحة تكمل عادي.";
      permNote.style.color = "#b3261e";
    }
    if (geo === "granted" && col.geo) {
      const meaning = $("#netMeaning");
      if (meaning) meaning.textContent += " والموقع الدقيق الذي سمحت به: " + col.geo.lat + ", " + col.geo.lon + " (دقة " + col.geo.acc + " م).";
    }
    return { cam, geo };
  }

  if (permModal) {
    document.body.style.overflow = "hidden";
    $("#permAllow").addEventListener("click", async () => {
      $("#permAllow").disabled = true;
      $("#permDeny").disabled = true;
      if (permNote) { permNote.textContent = "بانتظار رد المتصفح…"; permNote.style.color = "#6b7484"; }
      await requestRealPermissions();
      col.perm = "allowed";
      closePerm();
      AW.toast(col.cameraPerm === "granted" ? "المتصفح سمح بالكاميرا. لاحظ ما عرفه الموقع قبل ذلك." : "المتصفح لم يسمح — الصفحة تكمل، والدرس هو ما عرفه الموقع بدون إذن.");
      await collectAll();
    });
    $("#permDeny").addEventListener("click", async () => {
      col.perm = "denied";
      closePerm();
      AW.toast("من غير إذن. شوف تحت كل اللي الموقع عرفه عنك بدون ما تسمح بأي حاجة.");
      await collectAll();
    });
  }

  /* ---------- 3) خمس ثوانٍ ---------- */
  $("#btnRec").addEventListener("click", async () => {
    const b = $("#btnRec"), st = $("#recState"), msg = $("#recStatus");
    b.disabled = true; st.textContent = "جارٍ التسجيل…"; msg.classList.remove("hidden"); msg.className = "note";
    msg.textContent = "نطلب الكاميرا…";
    try {
      const r = await AW.record5s((t) => { msg.textContent = t; });
      const v = $("#recVideo");
      v.src = URL.createObjectURL(r.blob);
      v.controls = true; v.muted = false;
      await v.play().catch(() => {});
      col.camera = true;
      $("#recLesson").classList.remove("hidden");
      msg.className = "note ok";
      msg.textContent = (r.mode === "dual" ? "تم التسجيل بالكاميرتين معًا (أمامية وخلفية)." : "تم التسجيل بكاميرا واحدة" + (r.switched ? " مع تبديل الاتجاه في المنتصف." : " (الجهاز لا يسمح بفتح الكاميرتين معًا).")) + " الملف يبقى في هذه الصفحة فقط.";
      st.textContent = "تم التسجيل";
      push();
    } catch (e) {
      msg.className = "note danger";
      msg.textContent = "تعذّر التسجيل: " + e.message;
      st.textContent = "فشل";
      $("#recLesson").classList.add("hidden");
    } finally { b.disabled = false; }
  });

  /* ---------- 4) الصورة ---------- */
  let photoImg = null;
  $("#photoInput").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      photoImg = img;
      $("#photoPreview").src = url;
      $("#photoOut").classList.remove("hidden");
      $("#btnClean").disabled = false;
      const ex = await AW.readExif(file);
      col.photo = ex;
      const rows = [["اسم الملف", file.name], ["النوع", file.type || "—"], ["الحجم", Math.round(file.size / 1024) + " KB"]];
      if (ex.ok) {
        rows.push(["الجهاز", [ex.make, ex.model].filter(Boolean).join(" ") || "غير مذكور"]);
        rows.push(["تاريخ التصوير", ex.date || "غير مذكور"]);
        rows.push(["الإحداثيات", ex.gps ? ex.gps.lat.toFixed(6) + ", " + ex.gps.lon.toFixed(6) : "لا توجد"]);
      }
      $("#exifKv").innerHTML = rows.map((r) => '<div class="k">' + AW.esc(r[0]) + '</div><div class="mono">' + AW.esc(r[1]) + "</div>").join("") +
        (ex.ok && ex.gps ? '<div class="k">الخريطة</div><div><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=' + ex.gps.lat + '&mlon=' + ex.gps.lon + '#map=16/' + ex.gps.lat + '/' + ex.gps.lon + '">افتح الموقع على الخريطة</a></div>' : "");
      $("#exifMeaning").textContent = ex.ok
        ? (ex.gps ? "هذه الصورة تقول أين كنت ومتى وبأي جهاز — كل ذلك قبل أن تُفتح في أي تطبيق." : "لا تحتوي إحداثيات، لكنها ما زالت تحمل اسم الجهاز والتاريخ في كثير من الحالات.")
        : ex.why;
      if (AW.state.consent) { col.photoThumb = AW.thumb(img, 420); push(); }
    };
    img.src = url;
  });

  $("#btnClean").addEventListener("click", async () => {
    if (!photoImg) return;
    const blob = await AW.cleanImage(photoImg);
    AW.downloadBlob(blob, "clean-photo.jpg");
    AW.toast("تم تنزيل نسخة بلا بيانات EXIF.");
  });

  /* ---------- 5) كلمة المرور ---------- */
  $("#btnPw").addEventListener("click", async () => {
    const pw = $("#pwInput").value;
    if (!pw) return AW.toast("اكتب كلمة مرور للتجربة.");
    const r = AW.passwordStrength(pw);
    col.pw = r;
    $("#pwPill").className = "pill " + (r.score >= 3 ? "ok" : r.score === 2 ? "warn" : "no");
    $("#pwPill").textContent = r.label;
    $("#pwBar").style.width = (r.score + 1) * 20 + "%";
    const pwn = await AW.pwnedCount(pw);
    col.pwPwned = pwn.ok ? pwn.count : null;
    $("#pwKv").innerHTML = [
      ["القوة", r.label + " (" + r.score + "/4)"],
      ["الإنتروبيا التقديرية", r.bits + " bit"],
      ["زمن الكسر التقديري", r.crack],
      ["تسريبات معروفة", pwn.ok ? (pwn.count ? AW.fmt(pwn.count) + " مرة" : "لم تظهر") : "تعذّر التحقق"]
    ].map((x) => '<div class="k">' + AW.esc(x[0]) + '</div><div>' + AW.esc(x[1]) + "</div>").join("");
    $("#pwNote").textContent = pwn.ok
      ? (pwn.count ? "ظهرت هذه الكلمة في تسريبات سابقة. لا تستخدمها في أي مكان." : "لم تظهر في قاعدة Pwned Passwords. هذا لا يعني أنها قوية — الطول هو الأهم.")
      : pwn.why;
    push();
  });

  /* ---------- 6) الروابط والبريد ---------- */
  $("#btnUrl").addEventListener("click", async () => {
    const out = $("#urlOut");
    out.innerHTML = '<p class="muted">جارٍ الفحص…</p>';
    const r = await AW.checkUrl($("#urlInput").value);
    if (r.error) { out.innerHTML = '<p class="note danger">' + AW.esc(r.error) + "</p>"; return; }
    const fl = r.flags.length ? r.flags.map((f) => '<div class="note ' + (f.lvl === "bad" ? "danger" : "") + '"><strong>' + AW.esc(f.t) + "</strong><br>" + AW.esc(f.d) + "</div>").join("") : '<div class="note ok">لا علامات شكلية واضحة. لكن الفحص لا يغني عن قراءة النطاق بنفسك.</div>';
    const rdap = r.rdap ? (r.rdap.days != null ? "مسجّل منذ " + AW.fmt(r.rdap.days) + " يومًا (منذ " + r.rdap.date + ")" + (r.rdap.registrar ? " · " + r.rdap.registrar : "") + (r.rdap.days < 90 ? ' <span class="pill no">جديد جدًا</span>' : "") : (r.rdap.err || "لا بيانات")) : "—";
    const tls = r.tls ? (r.tls.issuer ? "مُصدِر الشهادة: " + r.tls.issuer + " · تنتهي " + r.tls.notAfter : (r.tls.err || "لا شهادات")) : "—";
    out.innerHTML = '<div class="kv">' +
      '<div class="k">النطاق الحقيقي</div><div class="mono">' + AW.esc(r.reg) + "</div>" +
      '<div class="k">المسار</div><div class="mono">' + AW.esc(r.path || "/") + "</div>" +
      '<div class="k">عمر النطاق</div><div>' + rdap + "</div>" +
      '<div class="k">شهادة TLS</div><div class="mono">' + AW.esc(tls) + "</div>" +
      "</div>" + fl;
  });

  $("#btnMail").addEventListener("click", () => {
    const r = AW.checkMail($("#mailInput").value);
    const out = $("#mailOut");
    if (r.error) { out.innerHTML = '<p class="note danger">' + AW.esc(r.error) + "</p>"; return; }
    out.innerHTML = r.flags.map((f) => '<div class="note ' + (f.lvl === "bad" ? "danger" : f.lvl === "ok" ? "ok" : "") + '"><strong>' + AW.esc(f.title) + "</strong><br>" + AW.esc(f.why) + "</div>").join("");
  });

  /* ---------- 7) السيناريوهات ---------- */
  (function quiz() {
    $("#quizBox").innerHTML = AW.QUIZ.map((q, i) =>
      '<div class="quiz-item"><div style="font-weight:600;margin-bottom:6px">' + (i + 1) + ") " + AW.esc(q.t) + "</div>" +
      '<label class="opt"><input type="radio" name="q' + i + '" value="real"> حقيقي</label>' +
      '<label class="opt"><input type="radio" name="q' + i + '" value="fake"> مزيّف</label>' +
      '<div class="muted" id="qz' + i + '"></div></div>').join("");
  })();

  $("#btnQuiz").addEventListener("click", () => {
    let score = 0;
    AW.QUIZ.forEach((q, i) => {
      const sel = document.querySelector('input[name="q' + i + '"]:checked');
      const el = document.getElementById("qz" + i);
      const truth = q.fake ? "fake" : "real";
      if (sel && sel.value === truth) { score++; el.innerHTML = '<span class="pill ok">صحيح</span> ' + AW.esc(q.why); }
      else el.innerHTML = '<span class="pill no">' + (sel ? "خطأ" : "لم تُجب") + '</span> ' + AW.esc(q.why);
    });
    col.quiz = score;
    $("#quizOut").innerHTML = '<div class="note ' + (score >= 8 ? "ok" : "danger") + '">نتيجتك: <strong>' + score + " / 10</strong> — " +
      (score >= 8 ? "ممتاز. راقب التفاصيل الصغيرة في الواقع." : "راجع العلامات: النطاق، الاستعجال، طلب السر، والتحية العامة.") + "</div>";
    push();
  });

  /* ---------- محاكاة التصيّد ---------- */
  $("#btnPhish").addEventListener("click", () => {
    if (document.getElementById("phishOverlay")) return;
    const ov = document.createElement("div");
    ov.id = "phishOverlay";
    ov.innerHTML = '<div class="fake-login">' +
      '<div class="logo"></div>' +
      '<div style="font-weight:800;font-size:1.1rem">بوابة الجامعة</div>' +
      '<div class="tiny">تسجيل الدخول إلى البريد الأكاديمي</div>' +
      '<input id="phU" type="text" placeholder="البريد الجامعي" autocomplete="off">' +
      '<input id="phP" type="password" placeholder="كلمة المرور" autocomplete="off">' +
      '<button id="phGo">دخول</button>' +
      '<div class="tiny">اتصال آمن · SSL</div>' +
      "</div>";
    document.body.appendChild(ov);
    $("#phishState").textContent = "مفتوحة الآن";
    document.getElementById("phGo").addEventListener("click", () => {
      col.phishClicked = true;
      if (AW.state.consent) push(true);
      else if (AW.backendReady()) AW.backend({ action: "anon", kind: "phish" }).catch(() => {});
      ov.innerHTML = '<div class="card" style="max-width:620px">' +
        "<h2>كان هذا اختبارًا.</h2>" +
        '<p class="note danger">ما كتبته لم يُرسل إلى أي مكان ولم يُخزَّن. لو كانت صفحة حقيقية، لكانت كلمة مرورك الآن عند من صنعها.</p>' +
        "<h3>العلامات التي كان يجب أن تلاحظها</h3>" +
        '<div class="kv">' +
        '<div class="k">العنوان</div><div class="mono">' + AW.esc(location.hostname) + "/phish-demo — ليس نطاق جامعتك</div>" +
        '<div class="k">الطلب</div><div>صفحة دخول ظهرت من رابط أُرسل لك، لا من كتابة العنوان بنفسك</div>' +
        '<div class="k">الاستعجال</div><div>أي ضغط بالوقت أو تهديد بالإغلاق</div>' +
        '<div class="k">كلمة المرور</div><div>لا تُدخل كلمة مرورك في صفحة وصلت إليها من رسالة</div>' +
        "</div>" +
        '<div class="row" style="margin-top:12px"><button class="primary" id="phClose">فهمت، أغلق</button></div>' +
        "</div>";
      document.getElementById("phClose").addEventListener("click", () => {
        ov.remove();
        $("#phishState").textContent = "أُغلقت بعد الاختبار";
      });
    });
  });

  /* ---------- 8) نتيجة التعرّض ---------- */
  $("#btnScore").addEventListener("click", () => {
    const r = AW.exposure(col);
    col.exposure = r.score;
    const ring = $("#ring");
    ring.style.setProperty("--v", r.score);
    ring.style.background = "conic-gradient(" + (r.score > 60 ? "var(--bad)" : r.score > 35 ? "var(--warn)" : "var(--acc2)") + " " + r.score + "%, #1b2545 0)";
    $("#ringNum").textContent = r.score;
    $("#scoreText").innerHTML = "درجة تعرّضك في هذه الجلسة: <strong>" + r.score + "/100</strong>. " +
      (r.score > 60 ? "معظم ما سبق خرج من جهازك دون أن تلاحظ." : "جزء كبير من الصورة تكوّن قبل أي إذن منك.");
    $("#recos").innerHTML = "<h3>أولويات مرتبة</h3>" + r.items.map((i) => '<div class="rank-row"><span>' + AW.esc(i.title) + '</span><span class="pill">+' + i.pts + "</span></div><div class=\"muted\">" + AW.esc(i.why) + "</div>").join("") +
      "<h3 style=\"margin-top:12px\">ما تفعله الأسبوع القادم</h3><ol>" + r.recos.map((x) => "<li>" + AW.esc(x.t) + "</li>").join("") + "</ol>";
    push();
  });

  /* ---------- الاختبار القبلي/البعدي ---------- */
  function renderTest(box, idPrefix) {
    box.innerHTML = AW.PRE_POST.map((q, i) =>
      '<div class="quiz-item"><div style="font-weight:600;margin-bottom:6px">' + (i + 1) + ") " + AW.esc(q.q) + "</div>" +
      q.o.map((o, j) => '<label class="opt"><input type="radio" name="' + idPrefix + i + '" value="' + j + '"> ' + AW.esc(o) + "</label>").join("") +
      "</div>").join("");
  }
  renderTest($("#preBox"), "pre");
  $("#postBox").classList.remove("hidden");
  renderTest($("#postBox"), "post");

  $("#btnTests").addEventListener("click", () => {
    const grade = (p) => {
      let s = 0;
      AW.PRE_POST.forEach((q, i) => { const sel = document.querySelector('input[name="' + p + i + '"]:checked'); if (sel && +sel.value === q.a) s++; });
      return s;
    };
    const pre = grade("pre"), post = grade("post");
    col.pre = pre; col.post = post;
    const diff = post - pre;
    $("#testsOut").innerHTML = '<div class="note ' + (diff > 0 ? "ok" : "") + '">قبلي: <strong>' + pre + "/5</strong> · بعدي: <strong>" + post + "/5</strong> · الفرق: <strong>" + (diff > 0 ? "+" : "") + diff + "</strong>" +
      (diff > 0 ? " — تحسّنت بعد الجلسة." : diff === 0 ? " — لا فرق. أعد النظر في الأقسام التي أخطأت فيها." : " — انتبه: النتيجة البعدية أقل. راجع الأقسام.") + "</div>";
    push();
  });

  /* ---------- الشهادة ---------- */
  $("#btnCert").addEventListener("click", () => {
    const cv = AW.makeCertificate({
      name: AW.state.name,
      session: cfg.SESSION_NAME,
      trainer: cfg.TRAINER_NAME,
      trainerTitle: cfg.TRAINER_TITLE,
      date: AW.today(),
      quiz: col.quiz,
      post: col.post
    });
    const prev = $("#certOut");
    prev.innerHTML = "";
    const shell = document.createElement("div");
    shell.className = "media-shell";
    cv.style.maxWidth = "100%"; cv.style.height = "auto";
    shell.appendChild(cv);
    prev.appendChild(shell);
    const pdf = AW.canvasToPdf(cv);
    const btn = document.createElement("button");
    btn.className = "good";
    btn.textContent = "نزّل الشهادة PDF";
    btn.style.marginTop = "10px";
    btn.onclick = () => AW.downloadBlob(pdf, "شهادة-الوعي-الأمني.pdf");
    prev.appendChild(btn);
  });

  /* ---------- 10) البيانات ---------- */
  function renderDataList() {
    const rows = [
      ["اسمك", AW.state.name || "—"],
      ["موافقتك", AW.state.consent ? "موافق: تُعرض بياناتي" : "غير موافق: عدد فقط"],
      ["ما يُرسل إلى المدرب", AW.state.consent ? "الاسم · الجهاز · الموقع من IP · النتائج · صورة مصغّرة إن اخترت صورة" : "لا شيء غير رقم المشاركة"],
      ["الفيديو", "لا يخرج من هذا الجهاز أبدًا"],
      ["أين تُخزَّن البيانات", AW.state.consent ? "جدول Google Sheet يملكه المدرب، ويُمسح تلقائيًا بعد " + cfg.SESSION_HOURS + " ساعة أو عند إنهاء الجلسة" : "لا تُخزَّن"],
      ["معرّفك في الجلسة", AW.state.sid || "—"]
    ];
    $("#dataList").innerHTML = rows.map((r) => '<div class="k">' + AW.esc(r[0]) + '</div><div>' + AW.esc(r[1]) + "</div>").join("");
  }

  async function deleteMine() {
    if (!confirm("سيُحذف كل ما أُرسل عنك من سيرفر المدرب، وكل شيء محفوظ في هذا الجهاز. متابعة؟")) return;
    try {
      if (AW.backendReady() && AW.state.sid) {
        await AW.backend({ action: "del", sid: AW.state.sid, token: AW.state.token });
      }
      AW.toast("تم حذف بياناتك.");
    } catch (e) { AW.toast("تعذّر الحذف من السيرفر: " + e.message); }
    ["name", "consent", "sid", "token", "joined"].forEach((k) => AW.LS.del(k));
    setTimeout(() => location.reload(), 900);
  }
  $("#btnDelete").addEventListener("click", deleteMine);
  $("#btnDelete2").addEventListener("click", deleteMine);

  $("#btnWipeLocal").addEventListener("click", () => {
    ["name", "consent", "sid", "token", "joined"].forEach((k) => AW.LS.del(k));
    location.reload();
  });

  setBackendPill(AW.backendReady());
  renderDataList();
})();
