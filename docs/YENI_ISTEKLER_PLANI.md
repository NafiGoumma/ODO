# Yeni İstekler — Denetim ve Uygulama Planı (02.12.2026)

Kaynak: hocanın derste gösterdiği "Öğrenci Danışmanlık Sistemi" notu (fotoğraf) ve 16 maddelik kontrol listesi.
Bu dosya önce **bugünkü durumu** (kod ve testlerle denetlendi), sonra **eksikleri kapatma planını** verir.
Hiçbir değişiklik yapılmadı; plan onay bekliyor. Onaydan sonra her aşama `HOCANIN_ISTEDIKLERI.md` içinde Adım 22'den itibaren işlenir.

İşaretler: ✅ var · 🟡 kısmen var · ❌ yok

---

## 1. Denetim sonucu

### 1.1 Fotoğraftaki istekler

| No | İstek | Durum | Bugün sistemde olan |
|---|---|---|---|
| F1 | Burs değerlendirme kriterleri ve puanlama sistemi **değiştirilebilmeli** | ❌ | Puanlama kuralları kodun içinde sabit (`scholarshipService.js`). Yalnızca net asgari ücret sunucu ayarıyla değişebiliyor; ekrandan değiştirilecek bir yer yok |
| F2 | Danışman değişince öğrenci hakkındaki notlar **yeni danışmana aktarılmalı**; yeni danışman eski danışmanın notlarını görmeli; not, **yazan danışmanın adıyla** kaydedilmeli | 🟡 | Görüşme ve not, yazan danışmanla (`advisorId`) kaydediliyor. Ama danışman yalnızca **kendi** görüşmelerini görüyor (`advising.routes.js` → `{ advisorId: req.user._id }`): yeni danışman eski notları göremiyor |
| F3 | **Çok kolay özellik filtrelemesi** (şehit/gazi yakını, GANO > 3,5, doğum yeri Ankara, ailesinin yaşadığı il Ankara, resmî engelli, gayrı resmî engelli, burs alan/almayan, kan grubu AB Rh+, burs puanı > 70 …) ve **Excel'e aktarım** | ❌ | Danışmanda 3 sabit süzgeç (öğretim türü, kayıt durumu, form durumu); yönetici listesinde 5 sabit süzgeç (bölüm, sınıf, danışman, form, kayıt durumu). Yönetici Excel'i var. **Kan grubu** ve **ailenin yaşadığı il** hiç toplanmıyor |
| F4 | Burslar **kurum kurum ve tutarıyla** tutulmalı; standart burslar (KYK Bursu, Öğrenim Kredisi…) hazır gelmeli, diğerlerini öğrenci eklemeli | 🟡 | Bilgi Formu'nda **tek bir** burs var (kurum, tür, tutar); hazır kurum listesi ve "Diğer" var. Birden çok burs girilemiyor |

### 1.2 Kontrol listesi

| No | İstek | Durum | Bugün sistemde olan |
|---|---|---|---|
| K1 | Danışman ataması üniversitenin otomasyonundan **web servisiyle** çekilip güncellenmeli | ❌ | Atama yalnızca elle (Yönetici → Danışman Atama). Dış sistemle bağlantı yok |
| K2 | Danışman **sicil numarası** sorgulanınca: öğrenci no, ad soyad, fakülte, bölüm, sınıf, GANO, mezun olabilir mi, öğrenci durumu, uyruk | ❌ | Personelde **sicil no alanı yok**; **uyruk** tutulmuyor. GANO ve mezuniyet bilgisi alanı var ama yalnızca örnek veri; böyle bir sorgu servisi yok |
| K3 | Danışman öğrencinin **adını soyadını değiştirememeli** | ✅ | Danışmanın ad soyad değiştirebileceği hiçbir uç yok (kodla denetlendi). Bunu kanıtlayan ayrı bir test yok → eklenecek |
| K4 | **Birim kodu** ile: birimdeki personelin sicil no ve ad soyadı | ❌ | Birimlerin kodu var (`OrganizationUnit.code`), personel sicil no yok, servis yok |
| K5 | **Doğrulama**: e-posta ve şifre verilince True / False dönmeli (giriş için) | 🟡 | Giriş ucu var (`/api/auth/login`), ama oturum anahtarı döner; dış sistem için True/False doğrulama servisi yok |
| K6 | **Erasmus'a giden öğrenciler** API ile çekilmeli | ❌ | Erasmus bilgisi hiç yok |
| K7 | **Web servisleri** oluşturarak yapalım | ❌ | Yalnızca kendi arayüzümüzün kullandığı iç API var; dış sistemler için servis, servis anahtarı ve belge (OpenAPI) yok |
| K8 | **Kimin bursa ihtiyacı var** | ✅ | Danışman → Burs Talebi: öğrenciler ihtiyaç puanına göre sıralanır, ilk N kişi Excel'e alınır (puanlama tablosu hâlâ hocanın onayını bekliyor) |
| K9 | **Bölüm başkanı genel ayarları** değiştirebilmeli | ❌ | "Bölüm" düzeyinde yönetici rolü var, ama değiştirilebilir ayar sayfası yok |
| K10 | Öğrenci **aldığı burs miktarını** girmeli | ✅ | Bilgi Formu → Maddi Durum (tek burs; F4 ile birden çoğa çıkacak) |
| K11 | **Dinamik filtreleme**; filtrelenen sonuç **Excel** olarak alınabilmeli | 🟡 | Excel var; süzgeçler sabit (F3 ile aynı iş) |
| K12 | Danışmanın **görüşme listesi** ve **rapor** | ✅ | Görüşmelerim (liste, arama, Excel) ve Raporlarım (PDF, Excel) |
| K13 | **API sistemi** (veriyi bir yer versin, bir yer alsın) | ❌ | K7 ile aynı iş |
| K14 | **Mezun olabilir mi?** True / False | 🟡 | Alan var (`AcademicSnapshot.graduationEligibility`) ve Öğrencilerim'de görünüyor; ama bilgi gerçek kaynaktan gelmiyor, servis yok |
| K15 | Öğrenciye **fotoğraf** eklenebilmeli | ✅ | Öğrenci Bilgi Formu'nda fotoğraf yükleme / kaldırma |
| K16 | Öğrenci bilgi formunu doldurmalı, **belge olarak çıktı** alınabilmeli; danışman yapabilmeli | ✅ | Öğrenci formu doldurur; danışman resmî TF-ÖİŞL-13 düzeninde PDF görüntüler, yazdırır, toplu indirir. (Öğrencinin kendi formunun PDF'ini indirmesi yok; istenirse eklenir) |

**Özet:** 20 maddeden **6'sı tam**, **5'i kısmen** var, **9'u hiç** yok. Eksiklerin çoğu tek bir büyük işte toplanıyor: **üniversite sistemleriyle web servisi bağlantısı** (K1, K2, K4, K5, K6, K7, K13, K14).

---

## 2. Plan

Kurallar (önceki adımlardaki gibi):
- Yeni alanlar **ekleme** olarak yapılır; eski kayıtlar bozulmaz, gerekirse geri alınabilir ve tekrar çalıştırılabilir bir taşıma (migration) yazılır, önce test veritabanında, sonra yedek alınarak canlıda.
- Her aşama: kod → sunucu testi (`npm run test:all`) → tarayıcı testi → `HOCANIN_ISTEDIKLERI.md` kaydı. Testler yalnızca yalıtılmış `ods_test` üzerinde.
- Güvenlik gevşetilmez; özel nitelikli veriler (sağlık, engel, şehit/gazi) yalnızca yetkili kişiye, denetim kaydıyla.

### Aşama 1 — Veri alanları (temel)
| İş | Ayrıntı |
|---|---|
| 1.1 | Personele **sicil no** (`staffNo`, benzersiz) |
| 1.2 | Öğrenciye **uyruk**; akademik kayda **GANO**, **mezun olabilir mi**, **öğrenci durumu**, **Erasmus** (dönem, ülke, üniversite) — kaynağı "üniversite sistemi" olarak işaretlenir, elle değiştirilemez |
| 1.3 | Bilgi Formu'na **ailenin yaşadığı il** (81 il listesi) ve **kan grubu** (8 seçenek + "bilmiyorum"; 02.12.2026 kararı) |
| 1.4 | **Birden çok burs**: her satır kurum, tür (karşılıksız / geri ödemeli), aylık tutar. Standart kurumlar hazır gelir (KYK Bursu, KYK Öğrenim Kredisi, vakıf, belediye…), öğrenci "Diğer" ile kendi kurumunu ekler. Eski tek burs kaydı ilk satıra taşınır. Burs puanı ve basılı form (Burs / Öğrenim Kredisi satırları) yeni listeden hesaplanır |
| Test | Taşıma iki kez çalışınca aynı sonuç; eski formlar bozulmadan açılır; puanlar değişmez (tek bursluda) |

### Aşama 2 — Web servisleri (entegrasyon katmanı)
Üniversitenin gerçek servis adresleri ve biçimi henüz bilinmiyor. Bu yüzden iki parça yapılır; gerçek bilgiler gelince yalnızca bağlayıcı değişir.

**2A. Dışarıya açılan servisler** (`/api/v1/servis/...`, belgesi OpenAPI/Swagger ile):
| Servis | İstek | Cevap | Madde |
|---|---|---|---|
| Kimlik doğrulama | e-posta + şifre | `{ "dogrulandi": true/false }` | K5 |
| Danışmanın öğrencileri | danışman sicil no | öğrenci no, ad soyad, fakülte, bölüm, sınıf, GANO, mezun olabilir mi, öğrenci durumu, uyruk | K2 |
| Birim personeli | birim kodu | sicil no, ad soyad | K4 |
| Mezuniyet durumu | öğrenci no | `{ "mezunOlabilir": true/false }` | K14 |
| Erasmus öğrencileri | dönem (isteğe bağlı) | Erasmus'taki öğrenciler | K6 |

Güvenlik: her dış sistem için ayrı **servis anahtarı** (yalnızca karması saklanır), anahtara göre izinli servisler, istek sınırı, her çağrı denetim kaydına; doğrulama servisi kaba kuvvet denemesine karşı kilitlenir ve şifrenin neden yanlış olduğunu söylemez.

**2B. Üniversite sisteminden veri çekme** (K1, K7, K13):
| İş | Ayrıntı |
|---|---|
| Bağlayıcı | Danışman atamaları, akademik bilgiler (GANO, durum, mezuniyet, uyruk), personel ve Erasmus listesi çekilir |
| Eşitleme | Gece otomatik + yöneticide "Şimdi eşitle" düğmesi; her eşitleme İşlem Geçmişi'ne yazılır, değişen atamalar mevcut atama sistemiyle (tarihçe ve geri alma korunarak) uygulanır |
| Deneme servisi | Gerçek adres gelene kadar Docker içinde **sahte üniversite servisi** (yalnızca örnek veri) — sunum ve testler bununla yapılır |
| Elle atama | Entegrasyon açıkken elle atama kapatılır mı, yoksa ikisi birlikte mi çalışır → soru 2 |

### Aşama 3 — Danışman notlarının devri (F2)
| İş | Ayrıntı |
|---|---|
| 3.1 | Öğrenci dosyasında yeni danışman, **önceki danışmanların görüşme ve notlarını** salt okunur görür: tarih, konu, özet, not ve **yazan danışmanın adı** |
| 3.2 | Eski danışman, öğrenci kendisinden alındıktan sonra yeni notları görmez (bugünkü gibi) |
| 3.3 | Notlar silinmez ve sonradan yazarı değiştirilemez; görüntüleme denetim kaydına yazılır |
| Test | Danışman değiştir → yeni danışman eski notu yazarıyla görür; değiştiremez; başka danışman göremez |

### Aşama 4 — Genel ayarlar ve değiştirilebilir puanlama (F1, K9)
| İş | Ayrıntı |
|---|---|
| 4.1 | Yeni sayfa **Genel Ayarlar** (Bölüm Başkanı ve üniversite yönetimi) |
| 4.2 | Burs puanlaması ayardan okunur: ölçütler, puanlar, eşikler, net asgari ücret; ölçüt eklenip kapatılabilir; toplam 100 denetlenir |
| 4.3 | Standart burs kurumları listesi ayardan yönetilir (F4) |
| 4.4 | Her değişiklik sürüm olarak saklanır (kim, ne zaman, eski → yeni), önceki sürüme dönülebilir; Burs Talebi sayfası hangi sürümle hesaplandığını gösterir |
| Test | Ayar değişince sıralama değişir; yetkisiz rol 403; geçersiz ayar (toplam ≠ 100, negatif) reddedilir |

### Aşama 5 — Dinamik süzgeç ve Excel (F3, K11)
| İş | Ayrıntı |
|---|---|
| 5.1 | "Süzgeç ekle" düğmesi: **alan + koşul + değer** (ör. GANO ≥ 3,5; doğum yeri = Ankara; burs puanı > 70; resmî engelli = evet). Birden çok süzgeç birlikte; sayfa yenilenmeden sonuç |
| 5.2 | Alanlar: şehit/gazi yakını, GANO, doğum yeri, ailenin yaşadığı il, resmî / gayrı resmî engelli, burs alan / almayan, burs kurumu, kan grubu, burs puanı, sınıf, bölüm, cinsiyet, öğretim türü, uyruk, Erasmus, mezun olabilir mi, form durumu |
| 5.3 | Danışman kendi öğrencilerinde, yönetici kendi kapsamında kullanır; sık kullanılan süzgeç kaydedilebilir |
| 5.4 | Süzülen liste **Excel'e** aktarılır; sütunlar seçilebilir. Özel nitelikli alanlar (engel, şehit/gazi, kan grubu) yalnızca yetkili rolde görünür ve her aktarım denetim kaydına yazılır |
| Test | Her alan ve koşul için doğru sonuç; kapsam dışı öğrenci asla gelmez; Excel satırları ekranla aynı |

### Aşama 6 — Kalan küçük işler
| İş | Ayrıntı |
|---|---|
| 6.1 | K3 için test: danışman ve öğrenci ad soyadı hiçbir yoldan değiştiremez (ad soyad yalnızca üniversite sisteminden gelir) |
| 6.2 | İstenirse öğrenci kendi Bilgi Formu'nun PDF'ini indirir (K16) |

### Aşama 7 — Kapanış
Bütün testler, tarayıcı senaryoları, servis belgesi (OpenAPI), README, Docker paketi (sahte üniversite servisi dâhil) ve `HOCANIN_ISTEDIKLERI.md` güncellenir.

**Önerilen sıra:** 1 → 3 → 4 → 5 → 2 → 6 → 7. Aşama 2, hocanın vereceği servis bilgilerine bağlı olduğu için cevap beklenirken diğerleri ilerler; cevap gelmezse sahte servisle yapılır.

---

## 3. Verilen kararlar (02.12.2026)

| Soru | Karar |
|---|---|
| 3 — Kan grubu | **Toplanacak** (öğrenciye bir kaza olursa gerekli). Öğrenci Bilgi Formu'nda girilir; açık rıza metni eklenir. "Sağlık verisi toplanmaz" kararı kan grubu için değişti |
| 4 — Özel durumlar süzgeçte | **Evet**: danışman, ör. yalnızca şehit yakınları ya da şehit yakınları ve engelliler için görüşme düzenleyebilmeli. Süzgeçte ve Excel'de kullanılabilir; her kullanım denetim kaydına yazılır |
| 5 — Bölüm başkanının ayarları | **Yalnızca kendi bölümü** için |
| 6 — Not devri | **Bütün notlar** (özel not dâhil) yeni danışmana görünür, **yazanın adıyla**; yeni danışman **değiştiremez**, yalnızca görür |
| 1 — Üniversite servisleri | **Var.** Üniversitenin tam bir sistemi ve API'si var. Öğrencinin temel bilgileri (ad soyad, öğrenci no, sınıf, bölüm, danışmanı vb.) **bu API'den gelir**. ÖDO yalnızca kendine ait bilgileri saklar: burslar, görüşmeler, randevular, burs için ek bilgiler (Bilgi Formu) ve notlar |
| 2 — Danışman atama | **Yönetici danışman değiştiremez.** Öğrenci–danışman eşleşmesi API'den hazır gelir; danışman üniversitenin kendi sisteminde değiştirilir ve ÖDO'ya API ile yansır. Yöneticideki "Danışman Atama" sayfası ve "Danışman değiştir" işlemi (geri alma dâhil) kaldırılacak |

### Bu kararla değişen mimari

| Bilgi | Kaynak | ÖDO'da |
|---|---|---|
| Ad soyad, öğrenci no, fakülte, bölüm, sınıf, öğretim türü, öğrenci durumu, GANO, mezun olabilir mi, uyruk, Erasmus | Üniversite API | Yalnızca okunur kopya; ekranda kimse değiştiremez; eşitleme ile güncellenir |
| Öğrenci–danışman eşleşmesi, personel ve sicil no, birimler | Üniversite API | Yalnızca okunur; değişiklik geldiğinde atama tarihçesine yazılır ve notlar yeni danışmana devredilir (Aşama 3) |
| Bilgi Formu (aile, barınma, maddi durum, burslar, kan grubu, ailenin ili, özel durumlar), fotoğraf | Öğrenci | ÖDO saklar |
| Görüşmeler, notlar, randevular, burs değerlendirmesi, ayarlar | Danışman / bölüm başkanı | ÖDO saklar |

**Yeni Aşama 0 — Üniversite API bağlantısı ve elle atamanın kaldırılması** (diğer aşamalardan önce):
| İş | Ayrıntı |
|---|---|
| 0.1 | Bağlayıcı: üniversite API'sinden öğrenci, personel, birim ve danışman eşleşmesi okunur; ilk yüklemede ve sonra düzenli olarak (ve "Şimdi eşitle" ile) güncellenir. Her eşitleme kaydedilir: kaç kayıt geldi, ne değişti, hata var mı |
| 0.2 | API'nin gerçek adresi ve biçimi gelene kadar Docker içinde aynı biçimde çalışan **deneme üniversite servisi** (yalnızca uydurma veri); gerçek bilgiler gelince yalnızca bağlayıcı ayarı değişir |
| 0.3 | Kaldırılacaklar: Yönetici → **Danışman Atama** sayfası; Tüm Öğrenciler'deki **danışman değiştir**; İşlem Geçmişi'ndeki **danışman değişikliği ve geri alma** (dışa aktarma kayıtları kalır). Eski atama kayıtları **silinmez**, tarihçe olarak okunur |
| 0.4 | API'den gelen alanlar ekranda ve sunucuda kilitlenir (ad soyad dâhil; K3 bununla kesinleşir) |
| Test | Eşitleme iki kez çalışınca aynı sonuç; API'de danışman değişince ÖDO'da değişir ve tarihçeye yazılır; API kapalıyken sistem son bilinen bilgiyle çalışır ve uyarı verir; yönetici danışman değiştiremez (uç yok) |

Yeni sıra: **0 → 1 → 3 → 4 → 5 → 2 (dışarıya açılan servisler) → 6 → 7.**

## 4. Hocaya sorulacaklar (başlamadan önce)

1. **Üniversite servisleri:** Otomasyonun (öğrenci işleri, personel, Erasmus) gerçek web servisleri var mı? Adres, biçim (REST / SOAP), kimlik doğrulama yöntemi ve örnek cevap verilebilir mi? Yoksa sahte servisle mi gösterelim?
2. **Atama yönü:** Atamaları biz mi çekelim, üniversite mi bize göndersin? Entegrasyon açıkken elle atama kapansın mı?
3. **Kan grubu, uyruk, ailenin yaşadığı il:** Kim girecek (öğrenci mi, üniversite sistemi mi)? Kan grubu KVKK'ya göre **sağlık verisidir** ve açık rıza ister; bugüne kadarki karar "sağlık verisi toplanmaz" idi. Bu karar değişiyor mu?
4. **Özel durumlar süzgeçte:** Engel ve şehit/gazi cevapları bugün yalnızca ekranda gösteriliyor, basılmıyor. Süzgeçte ve Excel'de kullanılabilsin mi, hangi roller için?
5. **Bölüm başkanının ayarları** yalnızca kendi bölümü için mi, üniversite geneli için mi? Hangi ayarlar (puanlama, burs kurumları, başka)?
6. **Not devri:** Eski danışmanın yalnızca kendine özel notu da yeni danışmana görünsün mü?
7. **Doğrulama servisi:** Şifreyi dışarıdan doğrulatmak risklidir; yalnızca servis anahtarı olan üniversite sistemlerine mi açık olsun?
8. **Puanlama tablosu** (Adım 5) hâlâ onay bekliyor; ayarlanabilir olunca başlangıç değerleri bu tablo mu olsun?
