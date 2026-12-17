/* ============================================================
   cert.js — شهادة على Canvas ثم PDF بدون مكتبات خارجية.
   (الرسم على Canvas حتى تظهر الحروف العربية بشكل صحيح،
   ثم تُضمَّن الصورة داخل PDF بسيط.)
   ============================================================ */
(function () {
  const AW = window.AW;

  AW.makeCertificate = function (opt) {
    const W = 1754, H = 1240;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const c = cv.getContext("2d");

    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#0b1020"); g.addColorStop(1, "#152246");
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    c.strokeStyle = "#4da3ff"; c.lineWidth = 6;
    c.strokeRect(46, 46, W - 92, H - 92);
    c.strokeStyle = "rgba(34,211,165,.55)"; c.lineWidth = 2;
    c.strokeRect(66, 66, W - 132, H - 132);

    c.textAlign = "center";
    c.fillStyle = "#9fb0d6";
    c.font = "600 34px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("شهادة إتمام", W / 2, 210);

    c.fillStyle = "#eaf0ff";
    c.font = "800 64px 'Segoe UI', Tahoma, sans-serif";
    c.fillText(opt.session || "تدريب الوعي الأمني", W / 2, 300);

    c.fillStyle = "#9fb0d6";
    c.font = "500 30px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("تشهد هذه الوثيقة أن", W / 2, 400);

    c.fillStyle = "#22d3a5";
    c.font = "800 92px 'Segoe UI', Tahoma, sans-serif";
    c.fillText(opt.name || "—", W / 2, 530);

    c.fillStyle = "#eaf0ff";
    c.font = "500 34px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("أتمّ جلسة تدريب الوعي الأمني العملي", W / 2, 620);
    c.fillText("«ماذا يعرف عنك الموقع قبل أن تضغط سماح»", W / 2, 672);

    c.fillStyle = "#9fb0d6";
    c.font = "500 30px 'Segoe UI', Tahoma, sans-serif";
    const line = [];
    if (opt.quiz != null) line.push("نتيجة السيناريوهات: " + opt.quiz + " / 10");
    if (opt.post != null) line.push("الاختبار البعدي: " + opt.post + " / 5");
    if (line.length) c.fillText(line.join("   ·   "), W / 2, 770);

    c.strokeStyle = "rgba(159,176,214,.4)"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(W / 2 - 420, 930); c.lineTo(W / 2 + 420, 930); c.stroke();

    c.fillStyle = "#eaf0ff";
    c.font = "700 34px 'Segoe UI', Tahoma, sans-serif";
    c.fillText(opt.trainer || "", W / 2, 1000);
    c.fillStyle = "#9fb0d6";
    c.font = "500 26px 'Segoe UI', Tahoma, sans-serif";
    c.fillText(opt.trainerTitle || "", W / 2, 1042);

    c.fillStyle = "#9fb0d6";
    c.font = "500 26px 'Segoe UI', Tahoma, sans-serif";
    c.fillText(opt.date || "", 320, 1120);
    c.fillText("وثيقة تدريبية — ليست شهادة معتمدة", W - 420, 1120);

    // علامة مائية خفيفة
    c.save();
    c.globalAlpha = 0.06; c.fillStyle = "#ffffff";
    c.font = "800 190px 'Segoe UI', sans-serif";
    c.translate(W / 2, H / 2); c.rotate(-Math.PI / 7);
    c.fillText("TRAINING", 0, 0);
    c.restore();

    return cv;
  };

  /* ---------- PDF بسيط يحتوي الصورة ---------- */
  AW.canvasToPdf = function (canvas) {
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const b64 = dataUrl.split(",")[1];
    const bin = atob(b64);
    const img = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) img[i] = bin.charCodeAt(i);

    const W = canvas.width, H = canvas.height;
    const enc = (s) => new TextEncoder().encode(s);
    const parts = [];
    let len = 0;
    const push = (u8) => { parts.push(u8); len += u8.length; };
    const pushStr = (s) => push(enc(s));

    const offsets = [0];
    const obj = (s) => { offsets.push(len); pushStr(s); };

    pushStr("%PDF-1.4\n");
    obj("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    obj("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    obj("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n");
    offsets.push(len);
    pushStr("4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + W + " /Height " + H + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + img.length + " >>\nstream\n");
    push(img);
    pushStr("\nendstream\nendobj\n");
    const content = "q\n" + W + " 0 0 " + H + " 0 0 cm\n/Im0 Do\nQ\n";
    obj("5 0 obj\n<< /Length " + content.length + " >>\nstream\n" + content + "endstream\nendobj\n");

    const xrefPos = len;
    let xref = "xref\n0 " + (offsets.length) + "\n0000000000 65535 f \n";
    for (let i = 1; i < offsets.length; i++) xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    pushStr(xref);
    pushStr("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");

    return new Blob(parts, { type: "application/pdf" });
  };
})();
