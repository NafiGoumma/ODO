# ÖDO'yu çalıştırma ve deneme

ÖDO (Öğrenci Danışmanlık Otomasyonu) üniversite danışmanlık sürecini yürüten bir web uygulamasıdır. İçindeki bütün kişi ve sayılar **uydurmadır (demo)**.

**العربية في الأسفل** ↓

## Gerekenler

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS ya da Linux). Node.js ya da MongoDB kurmanız gerekmez.
- İlk çalıştırmada internet bağlantısı (parçalar indirilir) ve yaklaşık 2 GB boş alan.
- Boş bir **8080** portu.

## Çalıştırma

1. Zip dosyasını bir klasöre açın.
2. Docker Desktop'ı açın ve "Engine running" yazısını bekleyin.
3. **Windows:** `BASLAT-DOCKER.bat` dosyasına çift tıklayın.
   **macOS / Linux:** klasörde terminal açıp `docker compose up --build -d --wait` yazın.
4. Tarayıcıda **http://localhost:8080** adresini açın.

İlk açılış birkaç dakika sürebilir; sonrakiler çok daha hızlıdır.

## Giriş

Giriş sayfasında önce kullanıcı türünü seçin. Bütün demo hesapların şifresi **`Demo1234`**.

| Rol | E-posta |
|---|---|
| Öğrenci | `ogrenci@ods.edu.tr` (dolu), `ogrenci2@ods.edu.tr` (boş form) |
| Danışman | `danisman@ods.edu.tr` |
| Yönetici (bölüm başkanı) | `bolumbaskani@ods.edu.tr` — girişte "Yönetici" seçin (aynı hesapla "Danışman" olarak da girilir) |

## Neyi deneyebilirsiniz?

- **Öğrenci:** KVKK onaylarını verin; Bilgi Formu'nu doldurup gönderin; danışmandan yüz yüze ya da çevrim içi randevu isteyin; "Belgelerim"den belge gönderin.
- **Danışman:** "Görüşme Saatlerim"i girin; randevu talebini onaylayın; görüşmeyi "Görüşme Formu" ile kaydedip PDF alın; öğrencileri gelişmiş süzgeçle (ör. yaş > 20) süzün; formu eksik öğrencilere e-posta gönderin (deneme kurulumunda gerçek e-posta gitmez); belge isteyin ve inceleyin; burs sıralamasına bakın.
- **Yönetici:** kendi bölümünüzün öğrencilerini süzün; resmî Bilgi Formu'nu açıp yazdırın; danışmanların görüşme saatlerini PDF/Excel alın; e-posta ayarları ve şablonları; belge kategorileri; dönemler ve dönem geçişi; KVKK onay raporu; "Danışman Paneline Geç" düğmesi; "Üniversite Bağlantısı" ve "İşlem Geçmişi".
- Her şeyi telefonda da deneyebilirsiniz (tarayıcının geliştirici araçlarıyla dar ekran).

## Yorumlarınız

Şunları yazarsanız çok yardımcı olur: hangi hesapla, hangi sayfada, ne yaptınız, ne bekliyordunuz, ne oldu (varsa ekran görüntüsü). Beğendiğiniz ve zorlandığınız yerleri de yazın.

## Durdurma ve sıfırlama

| İş | Komut |
|---|---|
| Durdurmak (veriler kalır) | `DURDUR-DOCKER.bat` ya da `docker compose down` |
| Her şeyi silip baştan başlamak | `docker compose down -v`, sonra yeniden başlatın |
| Sorun olursa günlükler | `docker compose logs` |

## Bilinmesi gerekenler

- Üniversite bağlantı ayarları (Yönetici → Üniversite Bağlantısı → Bağlantı Ayarları) panelden değiştirilebilir. Gizli ayarların şifreleme anahtarı ilk açılışta üretilir ve `api-secrets` Docker biriminde saklanır; `docker compose down -v` bu anahtarı da siler (panelden girilmiş API anahtarının yeniden girilmesi gerekir).

## Selçuk test API'si ile (gerçek test verisi)

1. Docker Desktop açık olsun.
2. `BASLAT-SELCUK.bat` dosyasına çift tıklayın (ilk açılış birkaç dakika sürer).
3. Tarayıcı: **http://localhost:8081** (demo kurulum 8080'de; ikisi birbirini etkilemez).
4. Giriş: Selçuk test API'sinin hesapları (e-posta ve şifre üniversitenin test sayfasında). Şifreler ÖDO'ya kaydedilmez.
   Bölüm başkanı "Yönetici" seçerek girer. Demo hesaplar (`Demo1234`) burada **yoktur**.
5. Öğrenciler ve danışmanlar açılıştan yaklaşık 1 dakika sonra ve her gece 03:00'te üniversiteden gelir.
   Durum: Yönetici → Üniversite Bağlantısı.
6. Durdurmak için `DURDUR-SELCUK.bat`. Sıfırlamak için: `docker compose -f docker-compose.selcuk.yml down -v`.

- Kodu güncelledikten sonra Docker kullanmıyorsanız `backend` klasöründe bir kez `npm install` çalıştırın (yeni paket: `nodemailer`). Docker kendisi kurar.
- Bu sürüm **yalnızca deneme içindir**. Gerçek kişi bilgisi girmeyin ve internete açmayın (yalnızca kendi bilgisayarınızdan erişilir).
- Uygulama yeniden başlatılınca yeniden giriş yapmanız gerekir.
- Aydınlatma (KVKK) metni taslaktır.

---

<div dir="rtl">

# تشغيل ÖDO وتجربته

ÖDO تطبيق ويب لإدارة الإرشاد الأكاديمي في الجامعة. كل الأشخاص والأرقام فيه **وهمية (تجريبية)**. واجهته بالتركية.

## المطلوب

- برنامج [Docker Desktop](https://www.docker.com/products/docker-desktop/) فقط (ويندوز أو ماك أو لينكس). لا حاجة لتثبيت Node.js أو MongoDB.
- اتصال بالإنترنت في أول تشغيل، ونحو 2 غيغابايت مساحة فارغة.
- أن يكون المنفذ **8080** غير مستعمل.

## التشغيل

1. فك ضغط الملف في مجلد.
2. افتح Docker Desktop وانتظر ظهور "Engine running".
3. **ويندوز:** انقر مرتين على الملف `BASLAT-DOCKER.bat`.
   **ماك أو لينكس:** افتح الطرفية داخل المجلد واكتب `docker compose up --build -d --wait`.
4. افتح في المتصفح: **http://localhost:8080**

أول تشغيل قد يستغرق بضع دقائق.

## الدخول

اختر نوع المستخدم أولاً. كلمة سر كل الحسابات التجريبية: **`Demo1234`**

- طالب: `ogrenci@ods.edu.tr`
- مرشد: `danisman@ods.edu.tr`
- مدير (رئيس القسم): `bolumbaskani@ods.edu.tr` — اختر "Yönetici" عند الدخول (وبنفس الحساب تدخل كمرشد)

## ماذا تجرّب؟

- **الطالب:** وافق على نصوص KVKK، واملأ استمارة المعلومات وأرسلها، واطلب موعداً (حضورياً أو أونلاين)، وأرسل وثيقة من «Belgelerim».
- **المرشد:** أدخل ساعات الإرشاد، ووافق على طلب الموعد، وسجّل المقابلة بنموذج المقابلة واطبعه PDF، وصفِّ الطلاب بالفلتر المتقدم (مثل العمر > 20)، وأرسل بريداً لناقصي الاستمارة (لا يُرسل بريد حقيقي في نسخة التجربة)، واطلب الوثائق وراجعها.
- **المدير:** صفِّ طلاب قسمك، وافتح الاستمارة الرسمية واطبعها، ونزّل ساعات الإرشاد PDF/Excel، وإعدادات البريد والقوالب، وتصنيفات الوثائق، والفصول وانتقال الفصل، وتقرير موافقات KVKK، وزر «Danışman Paneline Geç»، وشاهد سجل العمليات.

## ملاحظاتك

اكتب: بأي حساب، في أي صفحة، ماذا فعلت، ماذا توقعت، وماذا حدث (مع صورة إن أمكن).

## الإيقاف والإعادة من الصفر

- للإيقاف مع بقاء البيانات: `DURDUR-DOCKER.bat` أو `docker compose down`
- لمسح كل شيء والبدء من جديد: `docker compose down -v` ثم شغّل مرة أخرى.
- عند وجود مشكلة: `docker compose logs`

- إعدادات الاتصال بنظام الجامعة تُغيَّر من اللوحة (Yönetici → Üniversite Bağlantısı → Bağlantı Ayarları). مفتاح تشفير الإعدادات السرية يُولَّد عند أول تشغيل ويُحفظ في وحدة Docker باسم `api-secrets`؛ الأمر `docker compose down -v` يمسحه أيضاً.

- بعد تحديث الكود، إن لم تستخدم Docker، نفّذ مرة واحدة `npm install` داخل مجلد `backend` (حزمة جديدة: `nodemailer`). Docker يثبّتها تلقائياً.

**تنبيه:** هذه النسخة للتجربة فقط. لا تُدخل معلومات أشخاص حقيقيين ولا تفتحها على الإنترنت.

</div>
