/* ============================================================
   core.js — الحالة، التخزين، الاتصال بالسيرفر، العلامة المائية،
   جمع بيانات المتصفح والشبكة.
   ============================================================ */
(function () {
  const cfg = window.AW_CONFIG || {};
  const AW = (window.AW = window.AW || {});
  AW.cfg = cfg;

  /* ---------- حالة الجلسة على جهاز المتصفح ---------- */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("aw_" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("aw_" + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem("aw_" + k); } catch (e) {} }
  };
  AW.LS = LS;

  AW.state = {
    name: LS.get("name", ""),
    consent: LS.get("consent", null),      // true / false / null
    sid: LS.get("sid", ""),                // معرّف الجلسة على الجهاز
    token: LS.get("token", ""),            // سرّ خاص بالمتبرع لحذف بياناته
    joined: LS.get("joined", false)
  };

  AW.rand = function (n) {
    const a = new Uint8Array(n); crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  };

  AW.toast = function (msg, ms) {
    let t = document.getElementById("awToast");
    if (!t) { t = document.createElement("div"); t.id = "awToast"; t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    clearTimeout(t._h);
    t._h = setTimeout(() => t.remove(), ms || 3200);
  };

  AW.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  };

  AW.fmt = function (n) { return new Intl.NumberFormat("ar-EG").format(n); };

  /* ---------- الاتصال بالسيرفر (Apps Script) ---------- */
  AW.backendReady = function () { return !!(cfg.BACKEND_URL && cfg.BACKEND_URL.indexOf("/exec") > 0); };

  AW.backend = async function (payload) {
    if (!AW.backendReady()) throw new Error("لم يتم ربط لوحة المدرب بعد (BACKEND_URL فارغ في config.js).");
    const res = await fetch(cfg.BACKEND_URL, {
      method: "POST",
      // text/plain حتى لا يطلب المتصفح موافقة CORS مسبقة
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });
    const txt = await res.text();
    let data;
    try { data = JSON.parse(txt); } catch (e) { throw new Error("رد غير مفهوم من السيرفر: " + txt.slice(0, 120)); }
    if (data && data.error) throw new Error(data.error);
    return data;
  };

  /* ---------- العلامة المائية TRAINING ---------- */
  AW.watermark = function (ctx, w, h) {
    ctx.save();
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const size = Math.max(18, Math.round(Math.min(w, h) * 0.11));
    ctx.font = "800 " + size + "px system-ui, sans-serif";
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 9);
    ctx.fillText("TRAINING", 0, 0);
    ctx.restore();
  };

  /* ---------- تجزئة ---------- */
  AW.sha256hex = async function (str) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  };

  /* ---------- بصمة المتصفح ---------- */
  function canvasHash() {
    try {
      const c = document.createElement("canvas");
      c.width = 300; c.height = 70;
      const x = c.getContext("2d");
      x.fillStyle = "#f60"; x.fillRect(0, 0, 300, 70);
      x.fillStyle = "#069"; x.font = "17px Arial, sans-serif";
      x.fillText("تدريب الوعي الأمني · fingerprint", 6, 24);
      x.fillStyle = "rgba(102,204,0,0.65)"; x.font = "15px Times New Roman";
      x.fillText("Cairo 30.04 · 31.23 😀", 8, 52);
      const g = x.createLinearGradient(0, 0, 300, 0);
      g.addColorStop(0, "rgba(255,0,0,.35)"); g.addColorStop(1, "rgba(0,0,255,.35)");
      x.fillStyle = g; x.fillRect(0, 56, 300, 14);
      return c.toDataURL();
    } catch (e) { return ""; }
  }

  function hashStr(s) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = (Math.imul(h2 ^ s.charCodeAt(i), 2654435761)) >>> 0;
    }
    return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
  }

  function webglInfo() {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) return { vendor: "غير متاح", renderer: "غير متاح", hash: "no-webgl" };
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return { vendor: String(vendor), renderer: String(renderer), hash: hashStr(String(vendor) + "|" + String(renderer)) };
    } catch (e) { return { vendor: "غير متاح", renderer: "غير متاح", hash: "err" }; }
  }

  function fontList() {
    const base = ["monospace", "sans-serif", "serif"];
    const test = ["Arial", "Calibri", "Times New Roman", "Courier New", "Tahoma", "Segoe UI", "Verdana", "Georgia", "Impact", "Comic Sans MS", "Consolas", "Cambria", "Cairo", "Noto Kufi Arabic", "Traditional Arabic", "Simplified Arabic", "Arabic Typesetting", "Andalus", "Dubai", "Helvetica Neue", "Roboto", "DejaVu Sans"];
    const span = document.createElement("span");
    span.style.cssText = "position:absolute;left:-9999px;font-size:72px;white-space:nowrap";
    span.textContent = "mmmmmmmmmmlliأبجد";
    document.body.appendChild(span);
    const baseW = {};
    base.forEach((f) => { span.style.fontFamily = f; baseW[f] = span.offsetWidth; });
    const found = [];
    test.forEach((f) => {
      const hit = base.some((b) => { span.style.fontFamily = "'" + f + "'," + b; return span.offsetWidth !== baseW[b]; });
      if (hit) found.push(f);
    });
    span.remove();
    return found;
  }

  AW.fp = function () {
    const cv = canvasHash();
    const gl = webglInfo();
    const fonts = fontList();
    const nav = navigator;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "غير معروف";
    const off = -new Date().getTimezoneOffset();
    const sig = [cv.length, hashStr(cv), gl.hash, fonts.join(","), screen.width + "x" + screen.height + "x" + screen.colorDepth,
      tz, (nav.language || "") + "|" + (nav.languages || []).join(","), nav.hardwareConcurrency || "", nav.platform || "",
      nav.maxTouchPoints || 0].join("§");
    return {
      id: hashStr(sig),
      canvas: hashStr(cv),
      webglVendor: gl.vendor,
      webglRenderer: gl.renderer,
      fonts: fonts,
      screen: screen.width + " × " + screen.height + " (" + screen.colorDepth + "-bit)",
      avail: screen.availWidth + " × " + screen.availHeight,
      dpr: window.devicePixelRatio || 1,
      tz: tz,
      tzOffset: "UTC" + (off >= 0 ? "+" : "") + (off / 60),
      langs: (nav.languages && nav.languages.length ? nav.languages : [nav.language]).join(", "),
      cores: nav.hardwareConcurrency || "غير معلن",
      mem: nav.deviceMemory ? nav.deviceMemory + " GB" : "غير معلن",
      platform: nav.platform || "غير معلن",
      touch: nav.maxTouchPoints || 0,
      ua: nav.userAgent
    };
  };

  AW.battery = async function () {
    try {
      if (!navigator.getBattery) return null;
      const b = await navigator.getBattery();
      return { level: Math.round(b.level * 100), charging: b.charging };
    } catch (e) { return null; }
  };

  /* ---------- الشبكة: IP + WebRTC ---------- */
  AW.network = async function () {
    const out = { ip: null, isp: null, country: null, city: null, org: null, vpnHint: null, err: null };
    try {
      const r = await fetch(cfg.IP_API, { cache: "no-store" });
      const j = await r.json();
      if (j && (j.success !== false)) {
        out.ip = j.ip || null;
        out.country = [j.country, j.region, j.city].filter(Boolean).join(" · ") || null;
        out.city = j.city || null;
        out.isp = (j.connection && (j.connection.isp || j.connection.org)) || j.org || null;
        out.org = j.connection ? j.connection.org : null;
        const asnType = (j.connection && j.connection.type) || "";
        const flags = [];
        if (j.security && j.security.vpn) flags.push("VPN");
        if (j.security && j.security.proxy) flags.push("بروكسي");
        if (j.security && j.security.tor) flags.push("Tor");
        if (/hosting|datacenter|colo/i.test(asnType)) flags.push("شبكة استضافة");
        out.vpnHint = flags.length ? flags.join(" + ") : null;
        out.asn = j.connection && j.connection.asn ? "AS" + j.connection.asn : null;
        out.lat = j.latitude; out.lon = j.longitude;
      } else { out.err = "تعذّر قراءة بيانات الـIP"; }
    } catch (e) { out.err = "تعذّر الوصول لخدمة الـIP"; }
    return out;
  };

  AW.rtcIps = async function () {
    const found = new Set();
    try {
      if (!window.RTCPeerConnection) return [];
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel("x");
      pc.onicecandidate = (e) => {
        if (!e.candidate || !e.candidate.candidate) return;
        const m = e.candidate.candidate.match(/(\d{1,3}(?:\.\d{1,3}){3}|[a-f0-9]{1,4}(?::[a-f0-9]{0,4}){2,7}|[a-z0-9-]+\.local)/i);
        if (m) found.add(m[1]);
      };
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise((r) => setTimeout(r, 1600));
      pc.close();
    } catch (e) {}
    return Array.from(found);
  };

  /* ---------- الشهادة: تحميل PDF ---------- */
  AW.downloadBlob = function (blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  AW.today = function () {
    try { return new Date().toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  };
})();
