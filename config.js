/* ============================================================
   إعدادات الصفحة — هذا هو الملف الوحيد الذي تحتاج تعديله.
   لا تضع كلمة سر المدرب هنا: كلمة السر تُعيَّن من صفحة المدرب
   وتُخزَّن مشفّرة (SHA-256 + ملح) داخل Apps Script فقط.
   ============================================================ */
window.AW_CONFIG = {
  /* رابط تطبيق Apps Script المنشور (ينتهي بـ /exec).
     اتركه فارغًا لتشغيل الصفحة محليًا بدون لوحة مدرب. */
  BACKEND_URL: "https://script.google.com/macros/s/AKfycbwXkhvqdAmxVod4dPYnd-HtY0DTQ5KzAjSgkRGEAqPj9GtYKWSNEyp1CB8mU6Qebjul/exec",

  SESSION_NAME: "جلسة تدريب الوعي الأمني",

  /* اسم المدرب كما يظهر في الشهادة وتذييل الصفحة */
  TRAINER_NAME: "د. محمد محسن رمضان",
  TRAINER_TITLE: "مستشار الأمن السيبراني ومكافحة الجرائم الإلكترونية",
  TRAINER_LINK: "https://drmohamed-mohseen.my.canva.site/",

  /* خدمات خارجية يستدعيها المتصفح مباشرة. ما يُرسل إليها مذكور في صفحة الخصوصية. */
  IP_API: "https://ipwho.is/",
  PWNED_RANGE: "https://api.pwnedpasswords.com/range/",
  RDAP: "https://rdap.org/domain/",
  CT_LOG: "https://crt.sh/?q=",

  /* بعد كم ساعة تُمسح بيانات الجلسة تلقائيًا على السيرفر */
  SESSION_HOURS: 12
};
