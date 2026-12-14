# حسابات الاختبار — ÖDO

كلمة السر لجميع الحسابات: **`Demo1234`**

كل البيانات **تجريبية (Demo)** ولا تمثل أشخاصاً حقيقيين. يُولَّد هذا الملف بالأمر `npm run accounts`.
لإعادة البيانات الوهمية إلى حالتها الأصلية: داخل `backend` نفّذ `npm run seed -- --reset-demo` (**يمسح القاعدة**؛ بدون هذا الخيار يرفض الأمر العمل على قاعدة فيها بيانات).

## حسابات سيناريو العرض
| الغرض | الحساب |
|---|---|
| رئيس القسم (اختر «Yönetici»): قسمه فقط — Ana Sayfa، Tüm Öğrenciler، Danışmanlar، Görüşme Saatleri، E-posta، Belge Kategorileri، Raporlar، Dönemler، Üniversite Bağlantısı، İşlem Geçmişi؛ زر «Danışman Paneline Geç» | `bolumbaskani@ods.edu.tr` |
| رئيس القسم نفسه كمرشد (اختر «Danışman») | `bolumbaskani@ods.edu.tr` |
| المرشد: Anasayfa، Öğrencilerim، Görüşmelerim، Görüşme Saatlerim، E-posta، Belgeler، Burs Talebi، Raporlarım | `danisman@ods.edu.tr` |
| الطالب: ملف كامل، Randevularım، Görüşmelerim، Belgelerim، KVKK ve Onaylarım | `ogrenci@ods.edu.tr` |
| طالبة بملف فارغ | `ogrenci2@ods.edu.tr` |
| طالب لم يتخذ قرارات KVKK: تظهر بوابة KVKK عند الدخول | `ogrenci3@ods.edu.tr` |

## رؤساء الأقسام (Yönetici)
لا يوجد حساب إدارة مستقل: رئيس القسم يدخل بحساب المرشد نفسه ويختار «Yönetici». لا يمكن تغيير كلمة السر من التطبيق.

| الاسم | البريد | القسم |
|---|---|---|
| Prof. Dr. Leyla Tan | `bolumbaskani@ods.edu.tr` | Bilgisayar Mühendisliği |

## المرشدون (Danışman)
| الاسم | البريد | القسم | عدد الطلاب |
|---|---|---|---|
| Doç. Dr. Murat Çelik | `m.celik@ods.edu.tr` | İşletme | 5 |
| Doç. Dr. Zeynep Kaya | `danisman2@ods.edu.tr` | Bilgisayar Mühendisliği | 4 |
| Dr. Öğr. Üyesi Deniz Yıldız | `fizik.danisman@ods.edu.tr` | Fizik | 1 |
| Dr. Öğr. Üyesi Derya Polat | `d.polat@ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | 5 |
| Dr. Öğr. Üyesi Gülşen Koç | `g.koc@ods.edu.tr` | İktisat | 4 |
| Dr. Öğr. Üyesi Mehmet Yılmaz | `danisman@ods.edu.tr` | Bilgisayar Mühendisliği | 6 |
| Dr. Öğr. Üyesi Selin Aydın | `s.aydin@ods.edu.tr` | Makine Mühendisliği | 7 |
| Prof. Dr. Ahmet Şimşek | `a.simsek@ods.edu.tr` | Matematik | 6 |
| Prof. Dr. Hüseyin Arslan | `h.arslan@ods.edu.tr` | Elektrik-Elektronik Mühendisliği | 7 |
| Prof. Dr. Leyla Tan | `bolumbaskani@ods.edu.tr` | Bilgisayar Mühendisliği | 0 |

## الطلاب (Öğrenci)
| الاسم | البريد | القسم | المرشد | الملف الشخصي | دخل العائلة | KVKK |
|---|---|---|---|---|---|---|
| Ali Aksoy | `ali.aksoy@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 32.000 ₺ | ✅ |
| Ali Demir | `ogrenci@ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ⚠️ ناقص | — | ✅ |
| Barış Kurt | `baris.kurt@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ❌ فارغ | — | ✅ |
| Barış Polat | `baris.polat@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 52.000 ₺ | ✅ |
| Berk Koç | `berk.koc@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ⚠️ ناقص | — | ✅ |
| Burak Arslan | `burak.arslan@ogr.ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | Dr. Öğr. Üyesi Derya Polat | ✅ كامل | 62.000 ₺ | ✅ |
| Burak Aslan | `burak.aslan@ogr.ods.edu.tr` | Fizik | Dr. Öğr. Üyesi Deniz Yıldız | ✅ كامل | 18.000 ₺ | ✅ |
| Burak Kurt | `burak.kurt@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ⚠️ ناقص | — | ✅ |
| Burak Polat | `burak.polat@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 85.000 ₺ | ✅ |
| Büşra Demir | `busra.demir@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ✅ كامل | 34.000 ₺ | ✅ |
| Can Aksoy | `can.aksoy@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 28.000 ₺ | ✅ |
| Can Öztürk | `ogrenci3@ods.edu.tr` | Bilgisayar Mühendisliği | Doç. Dr. Zeynep Kaya | ✅ كامل | 36.000 ₺ | — |
| Dilara Doğan | `dilara.dogan@ogr.ods.edu.tr` | İşletme | Doç. Dr. Murat Çelik | ✅ كامل | 16.000 ₺ | ✅ |
| Dilara Öztürk | `dilara.ozturk@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ✅ كامل | 26.000 ₺ | ✅ |
| Elif Kara | `elif.kara@ogr.ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | Dr. Öğr. Üyesi Derya Polat | ✅ كامل | 87.000 ₺ | ✅ |
| Elif Şahin | `ogrenci2@ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ❌ فارغ | — | ✅ |
| Emre Şahin | `emre.sahin@ogr.ods.edu.tr` | İşletme | Doç. Dr. Murat Çelik | ✅ كامل | 10.000 ₺ | ✅ |
| Furkan Doğan | `furkan.dogan@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Dr. Öğr. Üyesi Mehmet Yılmaz | ✅ كامل | 52.000 ₺ | ✅ |
| Furkan Kara | `furkan.kara@ogr.ods.edu.tr` | İktisat | Dr. Öğr. Üyesi Gülşen Koç | ✅ كامل | 49.000 ₺ | ✅ |
| Gizem Aslan | `gizem.aslan@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 83.000 ₺ | ✅ |
| Gizem Demir | `gizem.demir@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Doç. Dr. Zeynep Kaya | ✅ كامل | 67.000 ₺ | ✅ |
| Gizem Erdoğan | `gizem.erdogan@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 87.000 ₺ | ✅ |
| Hakan Özkan | `hakan.ozkan@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ✅ كامل | 89.000 ₺ | ✅ |
| Kaan Güneş | `kaan.gunes@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ❌ فارغ | — | ✅ |
| Kaan Kılıç | `kaan.kilic@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Doç. Dr. Zeynep Kaya | ✅ كامل | 62.000 ₺ | ✅ |
| Mert Şimşek | `mert.simsek@ogr.ods.edu.tr` | Bilgisayar Mühendisliği | Doç. Dr. Zeynep Kaya | ✅ كامل | 78.000 ₺ | ✅ |
| Merve Arslan | `merve.arslan@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 22.000 ₺ | ✅ |
| Nisa Demir | `nisa.demir@ogr.ods.edu.tr` | İktisat | Dr. Öğr. Üyesi Gülşen Koç | ✅ كامل | 29.000 ₺ | ✅ |
| Nisa Kara | `nisa.kara@ogr.ods.edu.tr` | İşletme | Doç. Dr. Murat Çelik | ❌ فارغ | — | ✅ |
| Nisa Özdemir | `nisa.ozdemir@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ✅ كامل | 41.000 ₺ | ✅ |
| Oğuz Doğan | `oguz.dogan@ogr.ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | Dr. Öğr. Üyesi Derya Polat | ✅ كامل | 32.000 ₺ | ✅ |
| Oğuz Özdemir | `oguz.ozdemir@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ✅ كامل | 25.000 ₺ | ✅ |
| Selin Aslan | `selin.aslan@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 32.000 ₺ | ✅ |
| Tolga Doğan | `tolga.dogan@ogr.ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | Dr. Öğr. Üyesi Derya Polat | ✅ كامل | 54.000 ₺ | ✅ |
| Tolga Erdoğan | `tolga.erdogan@ogr.ods.edu.tr` | İktisat | Dr. Öğr. Üyesi Gülşen Koç | ✅ كامل | 70.000 ₺ | ✅ |
| Yusuf Aksoy | `yusuf.aksoy@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 8.000 ₺ | ✅ |
| Yusuf Kara | `yusuf.kara@ogr.ods.edu.tr` | İşletme | Doç. Dr. Murat Çelik | ✅ كامل | 52.000 ₺ | ✅ |
| Yusuf Yıldız | `yusuf.yildiz@ogr.ods.edu.tr` | Makine Mühendisliği | Dr. Öğr. Üyesi Selin Aydın | ✅ كامل | 25.000 ₺ | ✅ |
| Zeynep Demir | `zeynep.demir@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ⚠️ ناقص | — | ✅ |
| Özge Arslan | `ozge.arslan@ogr.ods.edu.tr` | Elektrik-Elektronik Mühendisliği | Prof. Dr. Hüseyin Arslan | ✅ كامل | 20.000 ₺ | ✅ |
| Özge Koç | `ozge.koc@ogr.ods.edu.tr` | Rehberlik ve Psikolojik Danışmanlık | Dr. Öğr. Üyesi Derya Polat | ✅ كامل | 37.000 ₺ | ✅ |
| Özge Yıldız | `ozge.yildiz@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 53.000 ₺ | ✅ |
| İrem Yıldız | `irem.yildiz@ogr.ods.edu.tr` | Matematik | Prof. Dr. Ahmet Şimşek | ✅ كامل | 19.000 ₺ | ✅ |
| Şeyma Demir | `seyma.demir@ogr.ods.edu.tr` | İktisat | Dr. Öğr. Üyesi Gülşen Koç | ✅ كامل | 88.000 ₺ | ✅ |
| Şeyma Yıldız | `seyma.yildiz@ogr.ods.edu.tr` | İşletme | Doç. Dr. Murat Çelik | ✅ كامل | 25.000 ₺ | ✅ |
