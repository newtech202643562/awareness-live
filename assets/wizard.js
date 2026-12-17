/* ============================================================
   wizard.js — مسار واحد متسلسل بدل قائمة أقسام.
   كل خطوة: عنوان قصير + سطر واحد + الفعل + زر «التالي».
   ============================================================ */
(function () {
  const AW = window.AW, cfg = AW.cfg;
  const $ = (s) => document.querySelector(s);
  const col = {};
  let idx = 0, path = "full", anonJoinSent = false;

  /* ---------- الحالة ---------- */
  const state = AW.state;

  function ensureIds() {
    if (!state.sid) { state.sid = AW.rand(8); state.token = AW.rand(16); AW.LS.set("sid", state.sid); AW.LS.set("token", state.token); }
  }

  function buildRec() {
    const f = col.fp || {}, n = col.net || {};
    return {
      sid: state.sid, token: state.token, name: state.name, ts: new Date().toISOString(),
      device: {
        screen: f.screen || "", tz: f.tz || "", cores: f.cores || "", mem: f.mem || "",
        platform: f.platform || "", ua: (f.ua || "").slice(0, 180), gpu: f.webglRenderer || "", fpId: f.id || ""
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
  function push(now) {
    if (!AW.backendReady() || !state.joined) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      try {
        if (state.consent) await AW.backend({ action: "push", rec: buildRec() });
        else if (!anonJoinSent) { anonJoinSent = true; await AW.backend({ action: "anon", kind: "join" }); }
      } catch (e) {}
    }, now ? 0 : 500);
  }

  /* ---------- جمع ما يعرفه الموقع ---------- */
  async function collectAll() {
    const fp = AW.fp(); col.fp = fp;
    const bat = await AW.battery(); if (bat) col.battery = bat;
    const net = await AW.network(); col.net = net;
    col.rtc = await AW.rtcIps();
    push();
    return { fp, net, bat };
  }

  /* ---------- أدوات ---------- */
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = AW.esc;

  function head(title, sub) {
    return '<h1 class="step-h">' + esc(title) + "</h1>" + (sub ? '<p class="step-s">' + esc(sub) + "</p>" : "");
  }

  /* ---------- الخطوات ---------- */
  const FULL = [];
  const SHORT = [];

  /* 1) الدخول */
  FULL.push({
    title: "اسمك وموافقتك",
    route: "start",
    sub: "الموافقة واحدة: بياناتك كاملة، أو عدد مجهول فقط.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><input id="tName" type="text" placeholder="الاسم المعروض" maxlength="40" autocomplete="off" style="margin-bottom:10px">' +
        '<label class="ck" for="ckYes"><input type="checkbox" id="ckYes"><span><strong>أوافق</strong> — تُعرض صورتي وبياناتي على شاشة المدرب.</span></label>' +
        '<label class="ck" for="ckNo" style="margin-top:8px"><input type="checkbox" id="ckNo"><span><strong>لا أوافق</strong> — عدد مجهول فقط.</span></label></div>';
      $("#tName").value = state.name || "";
      const y = $("#ckYes"), n = $("#ckNo");
      if (state.consent === true) y.checked = true;
      if (state.consent === false) n.checked = true;
      y.onchange = () => { if (y.checked) n.checked = false; };
      n.onchange = () => { if (n.checked) y.checked = false; };
    },
    beforeNext() {
      const name = ($("#tName").value || "").trim();
      const y = $("#ckYes").checked, n = $("#ckNo").checked;
      if (!name) { AW.toast("اكتب اسمك المعروض."); return false; }
      if (!y && !n) { AW.toast("اختر: أوافق أو لا أوافق."); return false; }
      ensureIds();
      state.name = name; state.consent = y; state.joined = true;
      AW.LS.set("name", name); AW.LS.set("consent", y); AW.LS.set("joined", true);
      push(true);
      return true;
    }
  });

  /* 2) ما يعرفه الموقع بدون إذن */
  FULL.push({
    title: "قبل أي إذن… هذا ما يعرفه عنك",
    route: "know",
    sub: "قرأته من متصفحك وشبكتك الآن، بدون أي موافقة.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) + '<div class="step-card"><div class="mini" id="knowMini">نقرأ…</div></div>';
      collectAll().then(({ fp, net }) => {
        const m = $("#knowMini");
        if (!m) return;
        m.innerHTML = [
          ["IP", net.ip || "—"],
          ["المزوّد", (net.isp || "—") + (net.country ? " · " + net.country : "")],
          ["الجهاز", fp.platform + " · " + fp.screen],
          ["البصمة", fp.id],
          ["WebRTC", (col.rtc && col.rtc.length ? col.rtc.join(", ") : "مخفي")]
        ].map((r) => '<div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div>").join("");
      });
    }
  });

  /* 4) الكاميرا */
  FULL.push({
    title: "خمس ثوانٍ من كاميرتك",
    route: "camera",
    sub: "بموافقتك: نسجّل ٥ ثواني ونعرضها لك. الفيديو ما يخرجش من الجهاز.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><div class="row"><button class="primary" id="btnRec">سجّل ٥ ثوانٍ</button><span class="pill" id="recState">جاهز</span></div>' +
        '<p class="step-s" id="recMsg" style="margin-top:8px"></p></div>' +
        '<div class="media-fit" id="recWrap"></div>';
      $("#btnRec").onclick = async () => {
        const b = $("#btnRec"), msg = $("#recMsg");
        b.disabled = true; msg.textContent = "نطلب الكاميرا…";
        try {
          const r = await AW.record5s((t) => { msg.textContent = t; });
          const v = document.createElement("video");
          v.src = URL.createObjectURL(r.blob); v.controls = true; v.playsInline = true; v.muted = false;
          const shell = el("div", "media-shell");
          shell.appendChild(v); shell.appendChild(el("div", "wm", "TRAINING"));
          const w = $("#recWrap"); w.innerHTML = ""; w.appendChild(shell);
          await v.play().catch(() => {});
          col.camera = true;
          $("#recState").textContent = "تم";
          msg.innerHTML = "سجّلتك. <strong>الموقع الخبيث لا يعرض لك هذا أبدًا.</strong>";
          push();
        } catch (e) {
          $("#recState").textContent = "فشل";
          msg.textContent = "تعذّر التسجيل: " + e.message;
        } finally { b.disabled = false; }
      };
    }
  });

  /* 5) الموقع الجغرافي */
  FULL.push({
    title: "وموقعه الدقيق؟",
    route: "location",
    sub: "اضغط الزر: المتصفح هيسألك، ولو وافقت هيظهر إحداثياتك.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><button class="primary" id="btnGeo">اطلب موقعي</button>' +
        '<div class="mini" id="geoOut" style="margin-top:10px"></div></div>';
      $("#btnGeo").onclick = () => {
        const out = $("#geoOut");
        out.innerHTML = '<div class="k">الحالة</div><div class="v">بانتظار رد المتصفح…</div>';
        if (!navigator.geolocation) { out.innerHTML = '<div class="k">الحالة</div><div class="v">غير متاح</div>'; return; }
        navigator.geolocation.getCurrentPosition(
          (p) => {
            col.geo = { lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy || 0) };
            out.innerHTML = '<div class="k">الإحداثيات</div><div class="v">' + col.geo.lat + ", " + col.geo.lon + '</div><div class="k">الدقة</div><div class="v">' + col.geo.acc + " متر</div>";
            push();
          },
          (e) => { out.innerHTML = '<div class="k">الحالة</div><div class="v">' + (e.code === 1 ? "رفضت — وهذا حقك" : "تعذّر تحديد الموقع") + "</div>"; },
          { enableHighAccuracy: true, timeout: 10000 }
        );
      };
    }
  });

  /* 6) الصورة و EXIF */
  FULL.push({
    title: "صورة واحدة تكفي",
    route: "photo",
    sub: "اختر صورة: هنقرأ اللي جوّاها من بيانات مخفية.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><label class="btn" style="display:inline-block">اختر صورة<input id="photoInput" type="file" accept="image/*" style="display:none"></label>' +
        '<button class="ghost" id="btnClean" disabled style="margin-inline-start:8px">نسخة منظّفة</button>' +
        '<div class="mini" id="exifOut" style="margin-top:10px"></div></div><div class="media-fit" id="photoWrap"></div>';
      let img = null;
      $("#photoInput").onchange = async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = async () => {
          img = im;
          const shell = el("div", "media-shell");
          const pic = el("img"); pic.src = url; shell.appendChild(pic); shell.appendChild(el("div", "wm", "TRAINING"));
          const w = $("#photoWrap"); w.innerHTML = ""; w.appendChild(shell);
          $("#btnClean").disabled = false;
          const ex = await AW.readExif(file);
          col.photo = ex;
          const rows = [["الملف", file.name], ["الجهاز", ex.ok ? ([ex.make, ex.model].filter(Boolean).join(" ") || "غير مذكور") : "—"],
            ["التاريخ", ex.ok ? (ex.date || "غير مذكور") : "—"],
            ["الإحداثيات", ex.ok && ex.gps ? ex.gps.lat.toFixed(5) + ", " + ex.gps.lon.toFixed(5) : (ex.ok ? "لا توجد" : ex.why)]];
          $("#exifOut").innerHTML = rows.map((r) => '<div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div>").join("") +
            (ex.ok && ex.gps ? '<div class="k">الخريطة</div><div class="v"><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=' + ex.gps.lat + '&mlon=' + ex.gps.lon + '#map=16/' + ex.gps.lat + '/' + ex.gps.lon + '">افتح الموقع</a></div>' : "");
          if (state.consent) { col.photoThumb = AW.thumb(im, 420); push(); }
        };
        im.src = url;
      };
      $("#btnClean").onclick = async () => {
        if (!img) return;
        AW.downloadBlob(await AW.cleanImage(img), "clean-photo.jpg");
        AW.toast("نسخة بلا بيانات EXIF.");
      };
    }
  });

  /* 7) كلمة المرور */
  FULL.push({
    title: "كلمة مرورك",
    route: "password",
    sub: "تُحلَّل هنا فقط. للفحص يخرج أول ٥ حروف من بصمة SHA-1.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><input id="pwInput" type="password" placeholder="اكتب كلمة للتجربة (مش كلمتك الحقيقية)" autocomplete="off">' +
        '<div class="row" style="margin-top:8px"><button class="primary" id="btnPw">حلّل</button><span class="pill" id="pwPill">—</span></div>' +
        '<div class="bar" style="margin-top:8px"><i id="pwBar"></i></div>' +
        '<div class="mini" id="pwOut" style="margin-top:8px"></div></div>';
      $("#btnPw").onclick = async () => {
        const pw = $("#pwInput").value;
        if (!pw) return AW.toast("اكتب كلمة للتجربة.");
        const r = AW.passwordStrength(pw); col.pw = r;
        const pill = $("#pwPill");
        pill.className = "pill " + (r.score >= 3 ? "ok" : r.score === 2 ? "warn" : "no");
        pill.textContent = r.label;
        $("#pwBar").style.width = (r.score + 1) * 20 + "%";
        const pwn = await AW.pwnedCount(pw); col.pwPwned = pwn.ok ? pwn.count : null;
        $("#pwOut").innerHTML = [["زمن الكسر", r.crack], ["تسريبات معروفة", pwn.ok ? (pwn.count ? AW.fmt(pwn.count) + " مرة" : "لم تظهر") : "تعذّر التحقق"]]
          .map((x) => '<div class="k">' + esc(x[0]) + '</div><div class="v">' + esc(x[1]) + "</div>").join("");
        push();
      };
    }
  });

  /* 8) رابط أو رسالة */
  FULL.push({
    title: "رابط أو رسالة مشكوك فيها",
    route: "check",
    sub: "الصق واحدًا: نفكّك النطاق ونكشف العلامات.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><div class="opt-row" style="margin-bottom:8px">' +
        '<button class="ghost" id="tabUrl">رابط</button><button class="ghost" id="tabMail">رسالة</button></div>' +
        '<div id="boxUrl"><input id="urlInput" type="text" dir="ltr" placeholder="https://example.com/login" style="text-align:left"><button class="primary" id="btnUrl" style="margin-top:8px;width:100%">افحص الرابط</button></div>' +
        '<div id="boxMail" class="hidden"><textarea id="mailInput" placeholder="الصق نص الرسالة" style="min-height:80px"></textarea><button class="primary" id="btnMail" style="margin-top:8px;width:100%">افحص الرسالة</button></div>' +
        '<div id="chkOut" class="mini scroll-y" style="margin-top:10px"></div></div>';
      $("#tabUrl").onclick = () => { $("#boxUrl").classList.remove("hidden"); $("#boxMail").classList.add("hidden"); };
      $("#tabMail").onclick = () => { $("#boxMail").classList.remove("hidden"); $("#boxUrl").classList.add("hidden"); };
      $("#btnUrl").onclick = async () => {
        const out = $("#chkOut"); out.innerHTML = "جارٍ الفحص…";
        const r = await AW.checkUrl($("#urlInput").value);
        if (r.error) { out.innerHTML = esc(r.error); return; }
        const rows = [["النطاق", r.reg], ["عمر النطاق", r.rdap && r.rdap.days != null ? AW.fmt(r.rdap.days) + " يوم" : (r.rdap && r.rdap.err) || "—"],
          ["TLS", r.tls && r.tls.issuer ? r.tls.issuer.slice(0, 40) : (r.tls && r.tls.err) || "—"]];
        out.innerHTML = rows.map((x) => '<div class="k">' + esc(x[0]) + '</div><div class="v">' + esc(x[1]) + "</div>").join("") +
          (r.flags.length ? '<div class="k">علامات</div><div class="v">' + r.flags.map((f) => esc(f.t)).join(" · ") + "</div>" : '<div class="k">علامات</div><div class="v">لا شيء شكلي</div>');
      };
      $("#btnMail").onclick = () => {
        const r = AW.checkMail($("#mailInput").value);
        const out = $("#chkOut");
        if (r.error) { out.innerHTML = esc(r.error); return; }
        out.innerHTML = r.flags.map((f) => '<div class="k">' + (f.lvl === "bad" ? "✕" : f.lvl === "ok" ? "✓" : "!") + '</div><div class="v">' + esc(f.title) + "</div>").join("");
      };
    }
  });

  /* 9) حقيقي أم مزيّف — تفاعلي بدون نتيجة */
  FULL.push({
    title: "حقيقي أم مزيّف؟",
    route: "quiz",
    sub: "اضغط على أي حالة وشوف الجواب فورًا.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) + '<div class="step-card scroll-y">' +
        AW.QUIZ.map((q, i) =>
          '<div class="qitem" data-i="' + i + '"><div class="qt">' + (i + 1) + ") " + esc(q.t) + "</div>" +
          '<div class="opt-row"><button class="ghost" data-ans="real">حقيقي</button><button class="ghost" data-ans="fake">مزيّف</button></div>' +
          '<p class="step-s" data-why style="margin:6px 0 0"></p></div>').join("") + "</div>";
      host.querySelectorAll(".qitem").forEach((item) => {
        const i = +item.getAttribute("data-i"), q = AW.QUIZ[i];
        item.querySelectorAll("button[data-ans]").forEach((b) => {
          b.onclick = () => {
            const truth = q.fake ? "fake" : "real";
            const ok = b.getAttribute("data-ans") === truth;
            item.querySelector("[data-why]").innerHTML =
              '<span class="pill ' + (ok ? "ok" : "no") + '">' + (ok ? "صح" : "غلط") + "</span> " + esc(q.why);
            item.querySelectorAll("button[data-ans]").forEach((x) => { x.disabled = true; x.style.opacity = x === b ? 1 : .45; });
          };
        });
      });
    }
  });

  /* 10) محاكاة التصيّد — آخر خطوة */
  FULL.push({
    title: "لحظة تصيّد",
    route: "phish",
    sub: "هتفتح صفحة دخول. جرّبها زي الواقع — مفيش حاجة بتتخزن.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><button class="bad" id="btnPhish" style="width:100%">افتح صفحة الدخول</button>' +
        '<p class="step-s" id="phishNote" style="margin-top:8px"></p>' +
        '<div class="row" style="margin-top:10px"><button class="ghost small" id="btnDelete">حذف بياناتي</button></div></div>';
      $("#btnPhish").onclick = () => openPhish($("#phishNote"));
      $("#btnDelete").onclick = deleteMine;
      col.exposure = AW.exposure(col).score;
      push(true);
    },
    last: true
  });

  /* مسار «منع»: خطوتان */
  SHORT.push({
    title: "من غير إذن… وده اللي عرفه",
    route: "denied",
    sub: "رفضك يحمي الكاميرا والموقع فقط. الباقي كان معروفًا أصلًا.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) + '<div class="step-card"><div class="mini" id="knowMini">نقرأ…</div></div>';
      collectAll().then(({ fp, net }) => {
        const m = $("#knowMini");
        if (!m) return;
        m.innerHTML = [["IP", net.ip || "—"], ["المزوّد", (net.isp || "—") + (net.country ? " · " + net.country : "")],
          ["الجهاز", fp.platform + " · " + fp.screen], ["البصمة", fp.id]]
          .map((r) => '<div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div>").join("");
      });
    }
  });
  SHORT.push({
    title: "هذا هو الدرس",
    route: "lesson",
    sub: "الموافقة تتحكم في الكاميرا والموقع. أما البصمة والـIP فمعروفان قبل أي سؤال.",
    mount(host) {
      host.innerHTML = head(this.title, this.sub) +
        '<div class="step-card"><div class="row"><button class="primary" id="againBtn">أعد التجربة مع السماح</button>' +
        '<button class="ghost" id="closeBtn">اقفل</button></div></div>';
      $("#againBtn").onclick = () => location.reload();
      $("#closeBtn").onclick = () => { document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;color:#9fb0d6;font-family:inherit">تم إنهاء العرض.</div>'; };
    },
    last: true
  });

  /* ---------- محاكاة التصيّد ---------- */
  function openPhish(noteEl) {
    if (document.getElementById("phishOverlay")) return;
    const ov = el("div"); ov.id = "phishOverlay";
    ov.innerHTML = '<div class="fake-login"><div class="logo"></div>' +
      '<div style="font-weight:800;font-size:1.05rem">بوابة الجامعة</div>' +
      '<div class="tiny">تسجيل الدخول إلى البريد الأكاديمي</div>' +
      '<input id="phU" type="text" placeholder="البريد الجامعي" autocomplete="off">' +
      '<input id="phP" type="password" placeholder="كلمة المرور" autocomplete="off">' +
      '<button id="phGo">دخول</button><div class="tiny">اتصال آمن · SSL</div></div>';
    document.body.appendChild(ov);
    document.getElementById("phGo").onclick = () => {
      col.phishClicked = true;
      if (state.consent) push(true);
      else if (AW.backendReady()) AW.backend({ action: "anon", kind: "phish" }).catch(() => {});
      ov.innerHTML = '<div class="card" style="max-width:560px">' +
        "<h2>كان هذا اختبارًا.</h2>" +
        '<p class="note danger" style="margin-top:8px">ما كتبته لم يُرسل ولم يُخزَّن. لو كانت صفحة حقيقية لكانت كلمة مرورك عند من صنعها.</p>' +
        '<div class="mini" style="margin-top:10px"><div class="k">العنوان</div><div class="v">' + esc(location.hostname) + '/… ليس نطاق جامعتك</div>' +
        '<div class="k">المصدر</div><div class="v">رابط وصلك، مش عنوان كتبته بنفسك</div>' +
        '<div class="k">القاعدة</div><div class="v">لا كلمة مرور في صفحة وصلت من رسالة</div></div>' +
        '<div class="row" style="margin-top:12px"><button class="primary" id="phClose">فهمت</button></div></div>';
      if (noteEl) noteEl.textContent = "شفت اللحظة اللي كان ممكن تخسر فيها حسابك.";
      document.getElementById("phClose").onclick = () => ov.remove();
    };
  }

  /* ---------- حذف البيانات ---------- */
  async function deleteMine() {
    if (!confirm("سيُحذف كل ما أُرسل عنك، وكل شيء محفوظ في هذا الجهاز. متابعة؟")) return;
    try {
      if (AW.backendReady() && state.sid) await AW.backend({ action: "del", sid: state.sid, token: state.token });
    } catch (e) {}
    ["name", "consent", "sid", "token", "joined"].forEach((k) => AW.LS.del(k));
    AW.toast("تم الحذف.");
    setTimeout(() => location.reload(), 800);
  }

  /* ---------- المحرّك ---------- */
  function routeOf() {
    const h = (location.hash || "").replace(/^#\/?/, "");
    return h || "";
  }
  function indexForRoute(list, r) {
    for (let i = 0; i < list.length; i++) if (list[i].route === r) return i;
    return -1;
  }
  function steps() { return path === "short" ? SHORT : FULL; }

  function render(noHash) {
    const list = steps();
    const s = list[idx];
    if (!noHash && s.route) {
      try { history.replaceState(null, "", "#/" + s.route); } catch (e) {}
    }
    const host = $("#stepHost");
    host.innerHTML = "";
    s.mount(host);
    $("#wizCount").textContent = AW.fmt(idx + 1) + " / " + AW.fmt(list.length);
    $("#wizBar").style.width = Math.round(((idx + 1) / list.length) * 100) + "%";
    $("#wizBack").classList.toggle("hidden", idx === 0);
    $("#wizNext").textContent = s.last ? "إنهاء" : "التالي";
    $("#wizNext").disabled = false;
    $("#wizNext").onclick = () => {
      if (s.beforeNext && s.beforeNext() === false) return;
      if (s.last) { AW.toast("انتهى العرض."); return; }
      idx = Math.min(idx + 1, list.length - 1);
      render();
    };
    $("#wizBack").onclick = () => { if (idx > 0) { idx--; render(); } };
  }

  /* ---------- نافذة الإذن ---------- */
  const permModal = $("#permModal"), permNote = $("#permNote");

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
        const fin = (v) => { if (!done) { done = true; resolve(v); } };
        setTimeout(() => fin("timeout"), 11000);
        navigator.geolocation.getCurrentPosition(
          (p) => { col.geo = { lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy || 0) }; fin("granted"); },
          (e) => fin(e && e.code === 1 ? "blocked" : "unavailable"),
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
        );
      });
    } else { geo = "unavailable"; }
    col.geoPerm = geo;

    const say = { granted: "المتصفح وافق", blocked: "المتصفح رفض", unavailable: "غير متاح", timeout: "لم يصل رد", denied: "لم يُطلب" };
    if (permNote) {
      permNote.textContent = "الكاميرا: " + say[cam] + " · الموقع: " + say[geo] + ".";
      permNote.style.color = "#b3261e";
    }
  }

  window.addEventListener("hashchange", () => {
    if (permModal && !permModal.classList.contains("hidden")) return;
    const r = routeOf();
    const list = steps();
    const i = indexForRoute(list, r);
    if (i >= 0 && i !== idx) { idx = i; render(true); }
  });

  if (permModal) {
    $("#permAllow").onclick = async () => {
      $("#permAllow").disabled = true; $("#permDeny").disabled = true;
      if (permNote) { permNote.textContent = "بانتظار رد المتصفح…"; permNote.style.color = "#6b7484"; }
      await requestRealPermissions();
      closePerm();
      path = "full";
      const r = routeOf();
      const found = indexForRoute(FULL, r);
      idx = found >= 0 ? found : 0;
      render();
      if (col.cameraPerm !== "granted") AW.toast("المتصفح لم يسمح — كمّل وشوف اللي عرفه الموقع برضه.");
    };
    $("#permDeny").onclick = () => {
      closePerm();
      path = "short";
      const r = routeOf();
      const found = indexForRoute(SHORT, r);
      idx = found >= 0 ? found : 0;
      render();
    };
  }
})();
