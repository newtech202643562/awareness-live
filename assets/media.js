/* ============================================================
   media.js — تسجيل ٥ ثوانٍ، قراءة EXIF، النسخة المنظّفة،
   وأدوات التعتيم (تلقائي/يدوي) والقص التي تستخدمها لوحة المدرب.
   ============================================================ */
(function () {
  const AW = window.AW;

  /* ================= تسجيل ٥ ثوانٍ ================= */
  AW.record5s = async function (onState) {
    const say = (t) => { if (onState) onState(t); };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      throw new Error("هذا المتصفح لا يسمح بالوصول إلى الكاميرا من الصفحة (أو أن الصفحة مفتوحة داخل إطار مدمج). افتح الصفحة في تبويب مستقل.");
    if (!window.MediaRecorder)
      throw new Error("هذا المتصفح لا يدعم التسجيل (MediaRecorder). جرّب Chrome أو Safari حديثًا.");

    let a = null, b = null, mode = "single", switched = false;
    say("نطلب إذن الكاميرا…");
    try {
      a = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "user" }, width: { ideal: 960 } }, audio: true });
    } catch (e) {
      try {
        a = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } }, audio: true });
      } catch (e2) {
        throw new Error("الكاميرا غير متاحة أو تم رفض الإذن: " + (e2 && e2.name ? e2.name : "خطأ"));
      }
    }
    say("نحاول فتح الكاميرتين معًا…");
    try {
      b = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: "environment" }, width: { ideal: 960 } }, audio: false });
      mode = "dual";
    } catch (e) { b = null; }

    const vA = document.createElement("video"); vA.srcObject = a; vA.muted = true; vA.playsInline = true;
    await vA.play().catch(() => {});
    let vB = null;
    if (b) { vB = document.createElement("video"); vB.srcObject = b; vB.muted = true; vB.playsInline = true; await vB.play().catch(() => {}); }

    const W = mode === "dual" ? 1280 : 960, H = mode === "dual" ? 480 : 720;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const cx = cv.getContext("2d");

    const draw = () => {
      cx.fillStyle = "#000"; cx.fillRect(0, 0, W, H);
      const fit = (v, x, w) => {
        if (!v || !v.videoWidth) return;
        const s = Math.max(w / v.videoWidth, H / v.videoHeight);
        const dw = v.videoWidth * s, dh = v.videoHeight * s;
        cx.drawImage(v, x + (w - dw) / 2, (H - dh) / 2, dw, dh);
      };
      if (mode === "dual") { fit(vA, 0, W / 2); fit(vB, W / 2, W / 2); }
      else { fit(vA, 0, W); }
      AW.watermark(cx, W, H);
    };
    const timer = setInterval(draw, 40);
    draw();

    const stream = cv.captureStream(25);
    const aud = a.getAudioTracks();
    if (aud.length) stream.addTrack(aud[0]);

    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) => window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 1200000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    const done = new Promise((resolve) => { rec.onstop = () => resolve(new Blob(chunks, { type: mime || "video/webm" })); });

    // في وضع الكاميرا الواحدة: نحاول تبديل الاتجاه في منتصف الخمس ثوانٍ
    if (mode === "single") {
      setTimeout(async () => {
        try {
          const other = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
          const vC = document.createElement("video"); vC.srcObject = other; vC.muted = true; vC.playsInline = true;
          await vC.play().catch(() => {});
          if (vC.videoWidth) { a.getVideoTracks().forEach((t) => t.stop()); a = other; vA.srcObject = other; switched = true; say("تم تبديل الكاميرا في منتصف التسجيل."); }
          else other.getTracks().forEach((t) => t.stop());
        } catch (e) {}
      }, 2500);
    }

    say(mode === "dual" ? "نسجّل بالكاميرتين معًا (أمامية + خلفية)…" : "نسجّل بالكاميرا المتاحة…");
    rec.start();
    await new Promise((r) => setTimeout(r, 5000));
    try { rec.stop(); } catch (e) {}
    const blob = await done;
    clearInterval(timer);
    [a, b].forEach((s) => { if (s) s.getTracks().forEach((t) => t.stop()); });
    if (!blob || !blob.size) throw new Error("لم يُسجَّل أي فيديو (قد يكون الجهاز مشغولًا بالكاميرا).");
    return { blob: blob, mode: mode, switched: switched };
  };

  /* ================= EXIF ================= */
  function readTiff(dv, base) {
    const le = dv.getUint16(base) === 0x4949;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const out = { make: null, model: null, date: null, gps: null };
    const str = (off, len) => { let s = ""; for (let i = 0; i < len - 1; i++) { const c = dv.getUint8(off + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); };
    const rat = (off) => { const n = u32(off), d = u32(off + 4); return d ? n / d : 0; };
    function ifd(off, wantGps, wantExif) {
      const n = u16(off);
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12;
        const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
        const valOff = type === 3 ? e + 8 : u32(e + 8);
        if (!wantGps && !wantExif) {
          if (tag === 0x010F) out.make = str(valOff, cnt);
          if (tag === 0x0110) out.model = str(valOff, cnt);
          if (tag === 0x0132) out.date = str(valOff, cnt);
          if (tag === 0x8769) out._exifPtr = u32(e + 8);
          if (tag === 0x8825) out._gpsPtr = u32(e + 8);
        }
      }
    }
    try {
      const ifd0 = base + u32(base + 4);
      ifd(ifd0, false, false);
      if (out._exifPtr) {
        const ex = base + out._exifPtr, n = u16(ex);
        for (let i = 0; i < n; i++) {
          const e = ex + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), valOff = u32(e + 8);
          if (tag === 0x9003 || tag === 0x9004) out.date = out.date || str(valOff, cnt);
        }
      }
      if (out._gpsPtr) {
        const g = base + out._gpsPtr, n = u16(g);
        let latRef = "N", lonRef = "E", lat = null, lon = null;
        for (let i = 0; i < n; i++) {
          const e = g + 2 + i * 12, tag = u16(e), valOff = u32(e + 8);
          if (tag === 1) latRef = String.fromCharCode(dv.getUint8(e + 8));
          if (tag === 2) lat = [rat(valOff), rat(valOff + 8), rat(valOff + 16)];
          if (tag === 3) lonRef = String.fromCharCode(dv.getUint8(e + 8));
          if (tag === 4) lon = [rat(valOff), rat(valOff + 8), rat(valOff + 16)];
        }
        if (lat && lon) {
          const dms = (a) => a[0] + a[1] / 60 + a[2] / 3600;
          let la = dms(lat), lo = dms(lon);
          if (latRef === "S") la = -la;
          if (lonRef === "W") lo = -lo;
          if (la || lo) out.gps = { lat: la, lon: lo };
        }
      }
    } catch (e) {}
    return out;
  }

  AW.readExif = async function (file) {
    try {
      const buf = await file.arrayBuffer();
      const dv = new DataView(buf);
      if (dv.byteLength < 4 || dv.getUint16(0) !== 0xFFD8) return { ok: false, why: "الملف ليس JPEG، أو أن بيانات EXIF أُزيلت أصلًا (بعض الهواتف تحذفها عند المشاركة)." };
      let off = 2;
      while (off < dv.byteLength - 4) {
        if (dv.getUint8(off) !== 0xFF) break;
        const marker = dv.getUint8(off + 1);
        if (marker === 0xDA) break;
        const size = dv.getUint16(off + 2);
        if (marker === 0xE1 && dv.getUint32(off + 4) === 0x45786966) {
          const t = readTiff(dv, off + 10);
          return { ok: true, make: t.make, model: t.model, date: t.date, gps: t.gps };
        }
        off += 2 + size;
      }
      return { ok: false, why: "لا توجد بيانات EXIF في هذا الملف (ربما أزالتها خدمة مشاركة أو تطبيق)." };
    } catch (e) { return { ok: false, why: "تعذّرت قراءة الملف." }; }
  };

  AW.cleanImage = function (img) {
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth || img.width;
    cv.height = img.naturalHeight || img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return new Promise((res) => cv.toBlob((b) => res(b), "image/jpeg", 0.92));
  };

  AW.thumb = function (img, maxW) {
    const w = Math.min(maxW || 420, img.naturalWidth || img.width);
    const s = w / (img.naturalWidth || img.width);
    const cv = document.createElement("canvas");
    cv.width = Math.round(w); cv.height = Math.round((img.naturalHeight || img.height) * s);
    const cx = cv.getContext("2d");
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    AW.watermark(cx, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.75);
  };

  /* ================= أدوات التعتيم للمدرب ================= */
  AW.faceBoxes = async function (canvas) {
    try {
      if (!("FaceDetector" in window)) return { ok: false, why: "كشف الوجوه غير متاح في هذا المتصفح." };
      const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 12 });
      const faces = await fd.detect(canvas);
      return { ok: true, boxes: faces.map((f) => ({ x: f.boundingBox.x, y: f.boundingBox.y, w: f.boundingBox.width, h: f.boundingBox.height })) };
    } catch (e) { return { ok: false, why: "فشل كشف الوجوه: " + (e && e.message ? e.message : "خطأ") }; }
  };

  AW.blurRect = function (canvas, x, y, w, h, strength) {
    const cx = canvas.getContext("2d");
    const tmp = document.createElement("canvas");
    tmp.width = Math.max(1, Math.round(w)); tmp.height = Math.max(1, Math.round(h));
    tmp.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, tmp.width, tmp.height);
    const small = document.createElement("canvas");
    const k = Math.max(2, Math.round((strength || 12) / 2));
    small.width = Math.max(1, Math.round(tmp.width / k)); small.height = Math.max(1, Math.round(tmp.height / k));
    small.getContext("2d").drawImage(tmp, 0, 0, small.width, small.height);
    cx.save();
    cx.imageSmoothingEnabled = true;
    cx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    cx.restore();
  };

  AW.cropCanvas = function (canvas, rect) {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(rect.w)); cv.height = Math.max(1, Math.round(rect.h));
    cv.getContext("2d").drawImage(canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, cv.width, cv.height);
    return cv;
  };
})();
