# ونيس

تطبيق PWA عربي باتجاه RTL لإدارة المهام والمواعيد والدردشة الصوتية. لا تُنشأ مهام أو رسائل تجريبية تلقائيًا. بيانات الحساب محفوظة في D1، ومفاتيح الخدمات لا تصل إلى المتصفح.

## تشغيل محلي

1. شغّل `npm.cmd install`.
2. شغّل `npx wrangler login` لتسجيل Wrangler في حساب Cloudflare.
3. طبّق قاعدة البيانات محليًا: `npx wrangler d1 migrations apply wanees-pwa --local`.
4. شغّل `npm.cmd run dev` وافتح العنوان الذي يعرضه Wrangler.

## ربط الخدمات

ملف `wrangler.toml` مربوط بقاعدة D1 `wanees-pwa` وKV `wanees-config`. تستخدم مفاتيح KV البادئة `rate:`. لا تغيّر قاعدة D1 الحالية المسماة `wanees`؛ قاعدة التطبيق منفصلة عنها.

أضف أسرار Worker من الطرفية، ولا تضعها في ملفات `public/`:

```sh
npx wrangler secret put SESSION_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put AUTH_FROM
npx wrangler secret put PRIMARY_LLM_URL
npx wrangler secret put PRIMARY_LLM_KEY
npx wrangler secret put PRIMARY_LLM_MODEL
npx wrangler secret put FALLBACK_LLM_URL
npx wrangler secret put FALLBACK_LLM_KEY
npx wrangler secret put FALLBACK_LLM_MODEL
```

`AUTH_FROM` يجب أن يكون عنوان إرسال موثّق لدى Resend. يقبل مزوّدا الذكاء الاصطناعي واجهة OpenAI Chat Completions. يدعم التطبيق المزود الاحتياطي عند فشل الأساسي. لا تضع المفتاح في المتصفح أو المستودع.

## النشر

1. خذ نسخة احتياطية من قاعدة `wanees-pwa` قبل التعديل أو النشر.
2. طبّق migrations على قاعدة التطبيق: `npx wrangler d1 migrations apply wanees-pwa --remote`.
3. نفّذ `npm.cmd run deploy`.
4. افحص `/api/status` ثم سجّل الدخول ببريد تجريبي قبل مشاركة الرابط.

## الحدود الحالية

- تسجيل الدخول بالبريد ورمز OTP يحتاج أسرار Resend و`SESSION_SECRET`.
- الدردشة وإدارة المهام بالصوت تحتاج مزود LLM مضبوطًا؛ مفاتيح المزود تبقى في Worker.
- STT وTTS يستخدمان Web Speech في Chrome وEdge، وجودة العربية تختلف حسب الجهاز.
- خدمة الإشعارات المجدولة تحفظ سجل منع التكرار، لكن إرسال Web Push وملخص الصباح يحتاجان إعداد VAPID وتوصيل التسليم.
- استخراج المهام من الصور، اختيار الدولة المحفوظ، ولعبة X وO ما زالت تحتاج استكمالًا قبل اعتبارها جاهزة للإطلاق.

## الخصوصية والسلامة

المستخدم يرفع الصورة بنفسه؛ لا يقرأ التطبيق رسائل التطبيقات الأخرى. الاستعلامات الخاصة مقيدة بمالك الحساب، والواجهة لا تحتوي بيانات شخصية تجريبية. ونيس مساعد آلي وليس شخصًا، ولا ينبغي أن يحل محل علاقات المستخدم الواقعية.
