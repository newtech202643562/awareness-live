/* ============================================================
   learn.js — كلمة المرور، فحص الروابط والبريد، السيناريوهات،
   الاختبار القبلي/البعدي، ونتيجة التعرّض.
   ============================================================ */
(function () {
  const AW = window.AW;

  /* ================= كلمة المرور ================= */
  const COMMON = ["123456", "password", "123456789", "12345678", "12345", "qwerty", "1234567", "111111", "1234567890", "123123",
    "abc123", "1234", "password1", "iloveyou", "000000", "zaq12wsx", "admin", "welcome", "monkey", "dragon",
    "مصر", "الله", "احمد", "محمد", "باسورد", "كلمةالسر"];

  AW.passwordStrength = function (pw) {
    if (!pw) return { score: 0, label: "فارغة", bits: 0, crack: "—", warnings: ["لا شيء"], suggestions: [] };
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
    if (/[\u0600-\u06FF]/.test(pw)) pool += 40;
    let bits = Math.round(pw.length * Math.log2(pool || 1));
    const low = pw.toLowerCase();
    const warnings = [], suggestions = [];
    if (COMMON.some((c) => low === c || low.includes(c))) { bits = Math.min(bits, 18); warnings.push("كلمة مرور شائعة أو تحتوي كلمة شائعة."); suggestions.push("لا تستخدم كلمات من القوائم الشائعة."); }
    if (/^(.)\1+$/.test(pw)) { bits = Math.min(bits, 12); warnings.push("حرف واحد مكرر."); }
    if (/(012|123|234|345|456|567|678|789|987|876|765|654|543|432|321|210)/.test(pw)) { bits -= 8; warnings.push("تتابع أرقام."); }
    if (/^[a-zA-Z]+$/.test(pw) && pw.length < 12) { bits -= 4; warnings.push("حروف فقط."); }
    if (/\d{4}$/.test(pw)) { warnings.push("ينتهي بأربعة أرقام — نمط شائع جدًا."); bits -= 6; }
    bits = Math.max(0, bits);
    const guesses = Math.pow(2, Math.min(bits, 60));
    const perSec = 1e10; // تخمين سريع offline
    const secs = guesses / perSec;
    const crack = secs < 1 ? "أقل من ثانية" : secs < 60 ? Math.round(secs) + " ثانية" :
      secs < 3600 ? Math.round(secs / 60) + " دقيقة" : secs < 86400 ? Math.round(secs / 3600) + " ساعة" :
      secs < 31536000 ? Math.round(secs / 86400) + " يوم" :
      secs < 31536000 * 1000 ? Math.round(secs / 31536000) + " سنة" : "أكثر من ألف سنة";
    const score = bits >= 80 ? 4 : bits >= 60 ? 3 : bits >= 40 ? 2 : bits >= 25 ? 1 : 0;
    const label = ["ضعيفة جدًا", "ضعيفة", "متوسطة", "قوية", "قوية جدًا"][score];
    if (pw.length < 12) suggestions.push("الطول أهم من التعقيد: ١٦ حرفًا أو أكثر.");
    if (suggestions.length === 0) suggestions.push("استخدم عبارة مرور طويلة وغير متوقعة، وكلمة مختلفة لكل موقع.");
    return { score, label, bits, crack, warnings, suggestions };
  };

  AW.pwnedCount = async function (pw) {
    try {
      const hash = (await AW.sha256hex(pw)).toUpperCase();
      const prefix = hash.slice(0, 5), suffix = hash.slice(5);
      const res = await fetch(AW.cfg.PWNED_RANGE + prefix, { headers: { "Add-Padding": "true" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const txt = await res.text();
      const line = txt.split("\n").map((l) => l.trim().split(":")).find((p) => p[0] === suffix);
      return { ok: true, count: line ? parseInt(line[1], 10) : 0 };
    } catch (e) { return { ok: false, why: "تعذّر الوصول إلى خدمة Pwned Passwords (" + e.message + ")." }; }
  };

  /* ================= الروابط ================= */
  const MULTI = ["com.eg", "co.uk", "org.uk", "ac.uk", "com.sa", "com.au", "co.jp", "com.br", "co.in", "net.eg", "gov.eg", "edu.eg", "org.eg", "com.tr", "co.za"];
  const BRANDS = ["google", "facebook", "instagram", "microsoft", "apple", "whatsapp", "telegram", "paypal", "amazon", "netflix",
    "linkedin", "twitter", "x", "youtube", "gmail", "outlook", "yahoo", "binance", "vodafone", "etisalat", "orange", "instapay",
    "fawry", "nbe", "banquemisr", "cib", "stripe", "dhl", "aramex", "nile", "eduwave", "microsoftonline"];

  const CONFUS = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "$": "s", "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ѕ": "s", "ј": "j", "ԁ": "d", "ɡ": "g", "ο": "o", "α": "a", "ν": "v", "ρ": "p" };

  function registrable(host) {
    const parts = host.split(".");
    if (parts.length <= 2) return host;
    const last2 = parts.slice(-2).join(".");
    if (MULTI.includes(last2)) return parts.slice(-3).join(".");
    return last2;
  }
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i].concat(Array(n).fill(0)));
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }

  AW.checkUrl = async function (raw) {
    let u;
    const s = (raw || "").trim();
    if (!s) return { error: "اكتب رابطًا أولًا." };
    try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s); }
    catch (e) { return { error: "هذا ليس رابطًا صالحًا." }; }
    const host = u.hostname.toLowerCase();
    const reg = registrable(host);
    const base = reg.split(".")[0];
    const norm = base.replace(/[013457 8$аеорс ухіѕјԁɡοανρ]/g, (c) => CONFUS[c] || c).replace(/[^a-z0-9-]/g, "");
    const flags = [];
    if (host.startsWith("xn--") || reg.includes(".xn--")) flags.push({ t: "نطاق مشفّر (Punycode)", d: "قد يكون حروفًا مشابهة لنطاق معروف. اعرضه دائمًا بصورته الأصلية.", lvl: "bad" });
    const scripts = (host.match(/[\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF]/g) || []).length;
    if (scripts) flags.push({ t: "حروف من أبجدية مختلطة", d: "حروف كيريلية أو يونانية تشبه اللاتينية. هذا تمويه شائع.", lvl: "bad" });
    if (u.username || u.password) flags.push({ t: "بيانات دخول داخل الرابط", d: "الجزء قبل @ ليس النطاق. المتصفح يتجاهله ويذهب إلى ما بعده.", lvl: "bad" });
    if (u.port && u.port !== "80" && u.port !== "443") flags.push({ t: "منفذ غير معتاد: " + u.port, d: "المواقع العادية تستخدم 443 أو 80.", lvl: "warn" });
    if (host.split(".").length > 4) flags.push({ t: "نطاقات فرعية كثيرة", d: "أسماء طويلة تُستخدم لتضليل العين: بنك.تسجيل.دخول.نطاق-آخر.", lvl: "warn" });
    if (/^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|shorturl\.at)$/.test(reg)) flags.push({ t: "رابط مختصر", d: "الوجهة الحقيقية مخفية. افكّ الرابط قبل فتحه.", lvl: "warn" });
    if (u.protocol === "http:") flags.push({ t: "بدون تشفير (HTTP)", d: "أي شيء تكتبه هنا يُرسل مقروءًا على الشبكة.", lvl: "bad" });
    let lookalike = null;
    for (const b of BRANDS) {
      if (norm === b) { lookalike = { brand: b, exact: true }; break; }
      const d = lev(norm, b);
      if (d > 0 && d <= 2 && norm.length >= 4) { lookalike = { brand: b, dist: d }; break; }
    }
    if (lookalike && !lookalike.exact) flags.push({ t: "يشبه اسم «" + lookalike.brand + "»", d: "فرق " + lookalike.dist + " حرفًا فقط عن نطاق معروف. هذا هو التصيّد الكلاسيكي.", lvl: "bad" });
    if (/[0-9]/.test(base) && base.length > 5) flags.push({ t: "أرقام داخل اسم النطاق", d: "النطاقات الرسمية نادرًا ما تضيف أرقامًا.", lvl: "warn" });
    if (/-/.test(base)) flags.push({ t: "شرطة داخل الاسم", d: "شائعة في نطاقات التصيّد مثل secure-login-bank.", lvl: "warn" });

    const out = { url: u.href, host, reg, path: u.pathname + u.search, flags, rdap: null, tls: null };
    // عمر النطاق
    try {
      const r = await fetch(AW.cfg.RDAP + reg, { headers: { Accept: "application/rdap+json" } });
      if (r.ok) {
        const j = await r.json();
        const ev = (j.events || []).find((e) => /registration/i.test(e.eventAction));
        if (ev) {
          const days = Math.floor((Date.now() - new Date(ev.eventDate).getTime()) / 86400000);
          out.rdap = { date: ev.eventDate.slice(0, 10), days, registrar: (j.entities || []).map((e) => (e.vcardArray && e.vcardArray[1] ? (e.vcardArray[1].find((x) => x[0] === "fn") || [])[3] : "")).filter(Boolean)[0] || null };
        } else out.rdap = { none: true };
      } else out.rdap = { err: "RDAP " + r.status };
    } catch (e) { out.rdap = { err: "تعذّر الوصول إلى RDAP" }; }
    // شهادة TLS (سجل الشفافية)
    try {
      const r = await fetch(AW.cfg.CT_LOG + encodeURIComponent(reg) + "&output=json", { cache: "no-store" });
      if (r.ok) {
        const arr = await r.json();
        if (Array.isArray(arr) && arr.length) {
          const latest = arr.sort((a, b) => new Date(b.not_after) - new Date(a.not_after))[0];
          out.tls = { issuer: latest.issuer_name, notAfter: (latest.not_after || "").slice(0, 10), count: arr.length };
        } else out.tls = { none: true };
      } else out.tls = { err: "crt.sh " + r.status };
    } catch (e) { out.tls = { err: "تعذّر قراءة سجل الشهادات" }; }
    return out;
  };

  /* ================= البريد ================= */
  AW.checkMail = function (text) {
    const t = (text || "").trim();
    if (!t) return { error: "الصق نص الرسالة أولًا." };
    const flags = [];
    const add = (lvl, title, why) => flags.push({ lvl, title, why });
    const emails = t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
    const urls = t.match(/https?:\/\/[^\s"'<>)]+/g) || [];
    const fromM = t.match(/^\s*(?:from|من)\s*[:：]\s*(.+)$/im);
    const fromLine = fromM ? fromM[1] : "";
    const disp = (fromLine.match(/^([^<]+)</) || [])[1];
    const addr = (fromLine.match(/<([^>]+)>/) || [])[1] || (fromLine.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0];
    const replyM = t.match(/^\s*(?:reply-?to|الرد إلى)\s*[:：]\s*(.+)$/im);
    if (disp && addr) {
      const d = disp.trim().replace(/["']/g, "");
      if (/bank|paypal|microsoft|google|apple|vodafone|بنك|مصرف|الدعم|support|security|أمن/i.test(d) && !new RegExp(d.split(/\s+/)[0], "i").test(addr)) {
        add("warn", "الاسم المعروض لا يطابق العنوان", "الاسم يمكن كتابته كما يشاء المرسل. العنوان الحقيقي هو ما بين <>.");
      }
    }
    if (replyM && addr && replyM[1].indexOf(addr) === -1) add("bad", "عنوان الرد مختلف عن المرسل", "الرد سيذهب إلى شخص آخر — علامة تصيّد قوية.");
    if (/^(.*)@(gmail|hotmail|outlook|yahoo|proton)\./i.test(addr || "") && /bank|بنك|مصرف|gov|حكوم/i.test(t)) add("warn", "جهة رسمية ترسل من بريد مجاني", "البنوك والجهات الحكومية لا ترسل من Gmail أو Hotmail.");
    if (emails.some((e) => e.startsWith("xn--"))) add("bad", "عنوان بنطاق مشفّر", "Punycode داخل العنوان يعني حروفًا مشابهة.");
    if (/(urgent|immediately|within 24|suspended|verify your account|unusual activity|final notice|عاجل|فورًا|خلال ٢٤|تعليق|تحقق من حسابك|نشاط غير معتاد|إنذار أخير)/i.test(t)) add("warn", "ضغط بالوقت والتهديد", "الاستعجال يمنعك من التفكير. الجهات الرسمية لا تهدد بالإغلاق في رسالة.");
    if (/(password|كلمة المرور|رمز التحقق|otp|pin|بطاقة|رقم البطاقة|cvv|الرقم السري)/i.test(t)) add("bad", "يطلب سرًّا", "لا جهة رسمية تطلب كلمة المرور أو رمز التحقق في رسالة.");
    if (/(bit\.ly|tinyurl|t\.co|goo\.gl|cutt\.ly)/i.test(t)) add("warn", "روابط مختصرة", "الوجهة مخفية. مرّر المؤشر أو استخدم فاحص الروابط.");
    if (/(\.zip|\.rar|\.exe|\.scr|\.js|\.html)\b/i.test(t)) add("bad", "مرفق قابل للتنفيذ", "لا تفتح مرفقات بهذه الصيغ من مرسل غير متوقع.");
    if (/(عزيزي العميل|عزيزي المستخدم|dear customer|dear user)/i.test(t)) add("warn", "تحية عامة", "الجهة التي تتعامل معها تعرف اسمك.");
    if (urls.length) {
      const hosts = urls.map((u) => { try { return new URL(u).hostname; } catch (e) { return ""; } }).filter(Boolean);
      const bad = hosts.filter((h) => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(h) || /xn--/.test(h));
      if (bad.length) add("bad", "روابط إلى عنوان IP أو نطاق مشفّر", "الروابط في الرسائل الرسمية تستخدم أسماء نطاقات واضحة.");
      if (new Set(hosts).size > 3) add("warn", "الرسالة تشير إلى نطاقات كثيرة", "قد تكون صفحات متعددة لجمع بياناتك.");
    }
    if (!flags.length) add("ok", "لا تظهر علامات كلاسيكية", "لكن غياب العلامات لا يعني الأمان: تحقق من المرسل بقناة أخرى.");
    return { flags, addr: addr || null, urls: urls.length, emails: emails.length };
  };

  /* ================= السيناريوهات ================= */
  AW.QUIZ = [
    { t: "رسالة من «الدعم الفني» تطلب كلمة مرورك لتأكيد حسابك.", fake: true, why: "لا يوجد دعم فني يحتاج كلمة مرورك. أي طلب كهذا تصيّد." },
    { t: "البنك يرسل إشعارًا بعملية شراء دون أي رابط ولا يطلب شيئًا.", fake: false, why: "الإشعارات الحقيقية تُبلغ فقط، ولا تطلب بيانات." },
    { t: "موقعك التعليمي يطلب إعادة تسجيل الدخول بعد ٣٠ يومًا.", fake: false, why: "انتهاء الجلسة أمر طبيعي، لكن اذهب للموقع بكتابة العنوان بنفسك." },
    { t: "رابط «جامعتك» ينتهي بـ edu-secure-login.com.", fake: true, why: "النطاق الحقيقي هو آخر جزأين. edu-secure-login.com ليس جامعتك." },
    { t: "زميلك يرسل ملف PDF عبر البريد بلا رسالة، والملف باسم «كشف الدرجات».", fake: true, why: "مرفق غير متوقع باسم مغرٍ هو أسلوب شائع. تحقق شفهيًا أولًا." },
    { t: "موقع يطلب إذن الموقع الجغرافي لعرض حالة الطقس في مدينتك.", fake: false, why: "قد يكون منطقيًا، لكن اسأل: هل يحتاج موقعي الدقيق أم المدينة تكفي؟" },
    { t: "رسالة من «Microsoft» أن بريدك سُيغلق اليوم ما لم تضغط الرابط.", fake: true, why: "التهديد بوقت قصير + رابط = تصيّد." },
    { t: "إشعار من تطبيق البنك داخل التطبيق نفسه عن عملية جديدة.", fake: false, why: "داخل التطبيق الرسمي، القناة موثوقة أكثر من الرسائل." },
    { t: "صفحة دفع تطلب رمز OTP الذي وصلك للتو لإلغاء عملية لم تقم بها.", fake: true, why: "من يطلب رمزًا لإلغاء عملية يريد إتمام عملية. الرمز لا يُشارك أبدًا." },
    { t: "دعوة إلى مستند مشترك من زميل تعرفه، والرابط على docs.google.com.", fake: false, why: "النطاق صحيح والمرسل معروف — لكن تأكد أن الحساب لم يُخترق." }
  ];

  AW.PRE_POST = [
    { q: "ما الذي يعرف عنك أي موقع قبل أن تضغط «سماح»؟", o: ["لا شيء", "عنوان IP ونوع الجهاز واللغة تقريبًا", "كلمة مرورك", "ملفاتك"], a: 1 },
    { q: "هل يمنع VPN كل شيء؟", o: ["نعم", "لا: البصمة والمتصفح يبقيان", "يعطل الإنترنت", "لا علاقة له"], a: 1 },
    { q: "بيانات EXIF في الصورة قد تحتوي:", o: ["لا شيء", "الموقع والتاريخ والجهاز", "اسم الملف فقط", "كلمة المرور"], a: 1 },
    { q: "أفضل دفاع ضد تصيّد يعتمد على اسم مشابه:", o: ["قراءة النطاق الحقيقي في شريط العنوان", "سرعة الفتح", "الثقة في الشعار", "تعطيل الحماية"], a: 0 },
    { q: "رمز OTP الذي يصل برسالة:", o: ["يمكن مشاركته مع الدعم", "لا يُشارك مع أي شخص", "يُحفظ في الملاحظات", "يُرسل للمدير"], a: 1 }
  ];

  /* ================= نتيجة التعرّض ================= */
  AW.exposure = function (collected) {
    const c = collected || {};
    let score = 0;
    const items = [];
    const add = (pts, title, why) => { score += pts; items.push({ pts, title, why }); };
    if (c.fp) add(18, "بصمة متصفح فريدة", "تعرّفك في الزيارة القادمة بدون ملفات تعريف ارتباط.");
    if (c.net && c.net.ip) add(14, "عنوان IP ظاهر", "البلد والمزود وربما المدينة معروفة قبل أي إذن.");
    if (c.net && c.net.vpnHint) add(4, "إشارة VPN", "الـVPN يخفي المصدر لكنه لا يخفي البصمة.");
    if (c.rtc && c.rtc.some((ip) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip))) add(12, "عنوان محلي عبر WebRTC", "قد يكشف شبكتك الداخلية حتى مع VPN.");
    if (c.camera) add(20, "الكاميرا مفتوحة", "صورة أو فيديو كامل لك، مع الصوت.");
    else if (c.cameraPerm === "granted") add(12, "الكاميرا مسموح بها للموقع", "الموقع يقدر يفتحها في أي وقت بدون سؤالك تاني.");
    if (c.geoPerm === "granted") add(14, "الموقع الدقيق مسموح به", "إحداثيات دقيقة مربوطة بجهازك.");
    if (c.geo) add(16, "موقع دقيق", "إحداثيات دقيقة تربطك بمكان محدد.");
    if (c.photo && c.photo.gps) add(10, "صورة تحمل إحداثيات", "ملف صورة واحد يقول أين كنت ومتى.");
    if (c.pw && c.pw.bits != null && c.pw.bits < 45) add(8, "كلمة مرور ضعيفة", "تُكسر بسرعة، وتُستخدم في مواقع أخرى.");
    if (c.pwPwned && c.pwPwned > 0) add(10, "كلمة مرور مسرّبة", "ظهرت في تسريبات سابقة.");
    if (c.phishClicked) add(6, "ضغطت على صفحة تصيّد", "المحاكاة نجحت — وهذا هو الدرس.");
    score = Math.min(100, score);
    const rank = items.sort((a, b) => b.pts - a.pts);
    const recos = [
      { t: "استخدم كلمة مرور مختلفة لكل موقع، ومدير كلمات مرور.", w: 1 },
      { t: "فعّل التحقق بخطوتين (تطبيق مصادقة، لا رسالة نصية إن أمكن).", w: 2 },
      { t: "لا تشارك رمز OTP مع أي شخص، مهما كان.", w: 3 },
      { t: "اقرأ النطاق الحقيقي قبل إدخال أي بيانات.", w: 4 },
      { t: "أزل بيانات EXIF قبل مشاركة الصور.", w: 5 },
      { t: "راجع أذونات الكاميرا والموقع من أيقونة القفل.", w: 6 }
    ];
    return { score, items: rank, recos };
  };
})();
