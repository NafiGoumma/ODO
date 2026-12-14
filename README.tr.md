# ÖDO — Öğrenci Danışmanlık Otomasyonu

[English](README.md) · **Türkçe**

Üniversitelerdeki kâğıt tabanlı danışmanlık ve burs değerlendirme süreçlerini dijitalleştiren web uygulaması.

**Veri:** Bu projedeki bütün kişi ve sayılar **sentetiktir**; gerçek öğrenci kaydı yoktur. Kalıcı silme yoktur: API'de hiçbir `DELETE` çalışmaz (405).

Uygulamanın kapsamını **yalnızca hocanın istedikleri** belirler: [`docs/HOCANIN_ISTEDIKLERI.md`](docs/HOCANIN_ISTEDIKLERI.md).

| Rol | Menü |
|---|---|
| Öğrenci | Ana Sayfa, Randevularım, Görüşmelerim, Bilgi Formu |
| Danışman | Anasayfa, Öğrencilerim, Görüşmelerim, Burs Talebi, Raporlarım |
| Yönetici | Ana Sayfa, Tüm Öğrenciler, Danışmanlar, Raporlar, Üniversite Bağlantısı, İşlem Geçmişi (yalnızca kendi bölümü) |

**Uygulamadan hesap açılamaz ve şifre değiştirilemez.** Hesaplar ve şifreler üniversitenin ana sisteminden gelir. **Yönetici yalnızca bölüm başkanıdır:** üniversitenin başkan olarak bildirdiği personel, aynı hesapla giriş sayfasında "Yönetici" ya da "Danışman" seçer ve oturum açıkken üst çubuktaki düğmeyle iki panel arasında geçer; yönetici olarak yalnızca kendi bölümünü görür.

- **Sunucu:** Node.js, Express 5, MongoDB 7 (Mongoose), JWT, bcrypt — `backend/`
- **Arayüz:** React 18, Vite, Tailwind CSS v4, React Router — `frontend/`

## 1. Docker ile çalıştırma (en kolay yol)

Yalnızca Docker gerekir. Ayrıntılı anlatım (Türkçe ve Arapça): [`BASLAT.md`](BASLAT.md).

```bash
docker compose up --build
```

Hazır olunca: **http://localhost:8080**

## 2. Geliştirme için elle kurulum

Gerekenler: Node.js 22 veya üzeri, Docker (yalnızca veritabanı için).

### MongoDB
```bash
docker run -d --name ods-mongo -p 127.0.0.1:27017:27017 -v ods-mongo-data:/data/db --restart unless-stopped mongo:7 --replSet rs0 --bind_ip_all
docker exec ods-mongo mongosh --quiet --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"   # yalnızca ilk kez
```
Danışman değişiklikleri veritabanı işlemi (transaction) olarak kaydedildiği için MongoDB **replica set** olarak çalışmalıdır. Kapsayıcı zaten varsa `docker start ods-mongo` yeterlidir.

### Sunucu
```bash
cd backend
npm install
cp .env.example .env        # MONGO_URI ve JWT_SECRET (en az 32 karakter) girin
npm start                   # http://localhost:5000  (kod değiştirirken: npm run dev)
```
Boş veritabanında sunucu ilk açılışta demo veriyi kendisi yükler. `MONGO_URI` boş bırakılırsa bellek içi MongoDB kullanılır (veriler kalıcı değildir; Windows'ta Visual C++ Redistributable gerekir).

### Arayüz
```bash
cd frontend
npm install
npm run dev                 # http://localhost:5173  (/api → 5000'e yönlendirilir)
```

Windows'ta ikisini birden başlatmak için `start.bat`, kapatmak için `stop.bat`.

### Sunucu betikleri (`backend/`)

| Komut | İş |
|---|---|
| `npm run seed` | BOŞ veritabanına demo veri (dolu veritabanını silmek için bilerek: `npm run seed -- --reset-demo`) |
| `npm run demo:home -- --apply` | Danışman ana sayfası için bugünkü / yaklaşan görüşme ve talep örnekleri |
| `npm run demo:consents -- --apply` | Faz 4'ten önce üretilmiş demo veritabanına örnek KVKK kararları (Docker'da kendiliğinden) |
| `npm run accounts` | `TEST_HESAPLARI.md` dosyasını üretir |
| `npm run university:sync` | Üniversite eşitlemesini elle çalıştırır (normalde sunucu açılışında ve her gece kendiliğinden) |
| `npm run search:rebuild` | Öğrenci arama özetini yeniden üretir |
| `npm run fetch:org` · `import:official` · `report:org` | Resmî akademik yapıyı web sayfalarından alma, veritabanına aktarma, [`docs/RESMI_BIRIMLER.md`](docs/RESMI_BIRIMLER.md) raporu |
| `npm run migrate:profiles` | Eski profil değerlerini sözlük kodlarına çevirir (yalnızca eski bir yedek geri yüklenirse) |

## Demo hesaplar (şifre: `Demo1234`)

| Rol | E-posta |
|---|---|
| Yönetici (bölüm başkanı) | bolumbaskani@ods.edu.tr |
| Danışman | danisman@ods.edu.tr, danisman2@ods.edu.tr |
| Öğrenci | ogrenci@ods.edu.tr (tam profil), ogrenci2@ods.edu.tr (boş profil), ogrenci3@ods.edu.tr (aydınlatma onayı yok) |

Bütün hesaplar: [`TEST_HESAPLARI.md`](TEST_HESAPLARI.md).

## Testler

```bash
cd backend && npm run test:all      # API testleri; yalıtılmış ods_test veritabanı, 5055 portu
cd e2e && npm install && npm run smoke   # tarayıcı testleri (Google Chrome gerekir); 5055 ve 5175 portları
```
Testler demo veritabanına (`ods`) dokunmaz. Test dosyalarını `node` ile doğrudan çalıştırmayın; yalnızca bu komutları kullanın.

## Klasör yapısı

```
backend/src
├── app.js, server.js, seed.js
├── config/         veritabanı, kampüs saati, aydınlatma metni, dönemler, burs puanı
├── controllers/    giriş, öğrenci, danışman, yönetici, bildirim
├── dictionary/     kodlu alanların Türkçe etiketleri
├── middlewares/    kimlik doğrulama, güvenlik, hata yönetimi
├── models/         Mongoose modelleri
├── policies/       bölüm başkanının yetki kapsamı
├── routes/         API yolları
├── services/       iş kuralları
├── utils/          PDF, Excel, görsel denetimi ve yardımcılar
└── validation/     zod şemaları
backend/scripts, backend/tests, backend/data (resmî akademik yapı)
frontend/src
├── api/, context/
├── components/     menü ve üst çubuk, pencereler, simgeler, tasarım parçaları
└── pages/          giriş, student/, advisor/, admin/, shared/
e2e/                tarayıcı testleri
```

## API

Korumalı uçlar `Authorization: Bearer <token>` ister. Yönetici uçları, bölüm başkanının kendi bölümüyle sınırlıdır.

| Grup | Uçlar |
|---|---|
| Genel | `GET /api/health` · `/api/meta` · `/api/meta/privacy-notice` · `/api/meta/dictionary` · `/api/meta/consents` |
| KVKK | `GET/POST /api/consents/me` · `GET /api/admin/consents` (bölüm başkanı) |
| Gelişmiş süzgeç | `GET /api/danisman/my-students/filter-fields` · `GET /api/admin/directory/filter-fields`; liste, seçim ve Excel uçlarında `adv` (JSON koşul listesi) |
| Görüşme saatleri | `GET/PUT /api/danisman/office-hours` · `GET /api/admin/office-hours` (+ `export.pdf`, `export.xlsx`) |
| Görüşme Formu | `GET /api/advising/meetings/:id/form.pdf` (danışman) |
| E-posta | `/api/danisman/mail/*` · `/api/admin/mail/*` (ayarlar, şablonlar, önizleme, gönderim, geçmiş) |
| Giriş | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/switch-role` (bölüm başkanı) |
| Öğrenci | `/api/students/me/home` · `form` (taslak, `submit`) · `documents` · `privacy-notice` |
| Danışman | `/api/danisman/my-students` (liste, seçim, form PDF, Excel) · `students/:id` · `students/:id/notes` (bütün danışmanların notları, salt okunur) · `scholarship` · `reports` |
| Görüşmeler | `/api/advising/home` · `meetings` · `records` · `meeting-requests` (onay, ret, iptal) · `appointments` · `slots` · `my-meetings` |
| Yönetici | `/api/admin/home` · `directory` · `advisor-directory` · `reports` · `operations` · `university` (hepsi bölümle sınırlı, salt okunur) |
| Belgeler | `/api/students/me/submissions` · `/api/danisman/documents` · `/api/admin/document-categories` |
| Dönemler | `GET /api/admin/terms` · `PUT /api/admin/terms/:id` · `POST /api/admin/terms/transition` |
| Diğer | `/api/photos` · `/api/notifications` |

Şu uçlar eski profil ekranından kalmıştır; arayüz çağırmaz, sunucu testleri kullanır: `/api/students/me/profile`, `identity`, `review`, `history` ve `/api/advising/stats`.

## KVKK (Faz 4)

Girişte KVKK kapısı: öğrenci aydınlatma metnini okur ve üç açık rıza için karar verir (Bilgi Formu'nun danışmanlıkta kullanılması, sağlık ve özel durum bilgileri, kişisel iletişim); personel gizlilik taahhüdü verir. Rıza verilmeyen bilgi personele gösterilmez; özel nitelikli rıza geri alınınca o cevaplar silinir. Kararlar değiştirilemez bir kayıtta (`ConsentRecord`) sürüm ve tarihle saklanır. Metinler `backend/src/config/consents.js`'tedir ve **taslaktır**. Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 37.


## Gelişmiş süzgeç (Faz 5)

Öğrencilerim ve Tüm Öğrenciler sayfalarında "Gelişmiş Süzgeç": ör. "Yaş büyük (>) 20", "GANO en az 3,5", "Doğum yeri = Konya". En çok 10 koşul, hepsi birlikte uygulanır; alanlar sunucudaki beyaz listeden gelir, KVKK rızalarına uyulur. Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 38.

## Görüşme saatleri (Faz 6)

Danışman "Görüşme Saatlerim" sayfasında dönemlik haftalık saatlerini belirler; öğrencinin randevu saatleri bunlardan üretilir (belirlenmemişse genel saatler: Pzt–Cum 09:00–17:00). Bölüm başkanı "Görüşme Saatleri" sayfasında bölümün çizelgesini görür, PDF ve Excel alır. Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 39.

## Çevrim içi görüşme ve Görüşme Formu (Faz 7)

Görüşmeler yüz yüze, çevrim içi (Teams/Zoom/Meet bağlantısı, yalnızca https) ya da telefonla yapılır; bağlantıyı yalnızca danışman ve katılan öğrenciler görür. Görüşme Formu: görüşülen konular, kararlar, yapılacaklar, sonraki görüşme; PDF çıktısı alınır. Eski kayıtlar için: `npm run migrate:meeting-channel -- --apply` (önce yedek). Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 40.

## E-posta (Faz 8)

Danışman kendi öğrencilerine, bölüm başkanı bölümün öğrencilerine ve danışmanlarına şablonlu e-posta gönderir (Zimbra/SMTP). Ayarlar "E-posta → Ayarlar"da (bölüm başkanı); parola şifreli saklanır (`SETTINGS_SECRET` gerekir). Geliştirmede `MAIL_TRANSPORT=json`: hiçbir şey gerçekten gönderilmez. Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 41.

## Belge sistemi (Faz 9)

Öğrenci "Belgelerim"den kategoriye göre (Ders Kayıt Formu, İş Başvuru Formu, Dilekçe, Diğer…) danışmanına belge gönderir; her tür yalnızca kendi yükleme döneminde ya da danışmanın talebi süresince açılır. Danışman "Belgeler"de inceler ve belge talep eder; bölüm başkanı "Belge Kategorileri"ni yönetir. Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 42.

## Dönem ve arşiv (Faz 10)

Adım 51–53: Dönemler sayfasında etkin dönemin ilerlemesi ve dönem özetleri; bitmemiş dönemi kapatmak için dönem adı yazılır,
böyle bir geçiş 7 gün içinde geri alınabilir; her dönemin salt okunur "Dönem Arşivi" (görüşmeler, belge sayıları, mezunlar, Excel).

Akademik dönemler kendiliğinden oluşur; bölüm başkanı "Dönemler"den tarihleri düzeltir ve dönem geçişini yapar (bitmiş dönem kendiliğinden de kapanır). Kapanmış dönemin görüşme kayıtları değiştirilemez. Üniversite listesinden art arda 3 eşitlemede düşen öğrenci arşive alınır (silinmez). Eski görüşmelere dönem yazmak için: `npm run migrate:terms -- --apply` (önce yedek). Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 43.

## Selçuk test API'si ile çalıştırma (Adım 44)

`BASLAT-SELCUK.bat` → http://localhost:8081. Ayrı proje ve veritabanı (`ods_selcuk`), demo veri yok; veriler https://tf.selcuk.edu.tr/testapi adresinden eşitlenir, giriş test API'sinin hesap doğrulamasıyla. Ayrıntı: `BASLAT.md` ve `UNIVERSITE_API.md`.

## Tek KVKK onayı, "Tümünü Seç", Mezun Arşivi (Adım 45–47)

- Girişteki KVKK kapısı ve "KVKK ve Onaylarım" tek onaydır (kayıtta metinler yine ayrı; açık rıza isteğe bağlı kalır).
- Öğrenci seçilen her yerde "Tümünü Seç" vardır (Tüm Öğrenciler, Öğrencilerim, Yeni Görüşme, Belge Talep Et).
- Yönetici → **Mezun Arşivi**: mezunların mezuniyet anındaki bilgileri (API'den artık gelmez). Eşitlemede "mezun" görünen ya da
  mezuniyet aşamasında listeden çıkan öğrenci kendiliğinden, diğerleri "Tüm Öğrenciler → İşlemler → Mezun Arşivi'ne Al" ile.
  Ayrıntı: `docs/HOCANIN_ISTEDIKLERI.md` → Adım 45–47.

## E-posta: Zimbra ile (Adım 58–59)

ÖDO e-posta göndermez. Danışman/bölüm başkanı alıcıları seçip iletiyi yazar; "Zimbra'da aç" iletiyi kendi Zimbra'sında
hazır açar (öğrenciler Gizli/BCC), gönderim Zimbra'da yapılır. Zimbra adresi: E-posta → Ayarlar (bölüm başkanı).

## Güvenlik

Saldırı testleri: `npm run test:security` (yalıtılmış test veritabanında).

| Önlem | Ayrıntı |
|---|---|
| Ağ | MongoDB ve API varsayılan olarak yalnızca `127.0.0.1` üzerinde dinler |
| Kaba kuvvet | Aynı IP + e-posta için 15 dk'da 10, aynı IP için 50 hatalı giriş → 429 |
| Kullanıcı keşfi | Aynı hata mesajı + kayıtlı olmayan e-postada da bcrypt karşılaştırması |
| Şifreler | ÖDO'da değiştirilmez; üniversite bağlantısı açıkken bütün girişler üniversitenin doğrulama servisiyle yapılır |
| Oturumlar | JWT (HS256), 8 saat; rol ve bölüm başkanlığı her istekte veritabanından okunur |
| Enjeksiyon | `$` / `.` içeren anahtarlar reddedilir, `sanitizeFilter`, zod doğrulaması |
| Hız sınırı | Doğrulanmış kullanıcı başına dakikada 300 istek; bildirim üreten işlemler saatte 20 |
| Gizlilik | Bölüm başkanı yalnızca kendi bölümünün Bilgi Formlarını görür; belgeler yalnızca danışmana açıktır; görüntüleme ve değişiklikler denetim kaydına yazılır |
| Başlıklar | helmet: CSP, `frame-ancestors 'none'`, nosniff, X-Powered-By kapalı |
| Üretim (`NODE_ENV=production`) | Demo veri yüklenmez; bilinen şifreli örnek hesap bulunan veritabanıyla sunucu açılmaz |

## Gerçek kullanıma açmadan önce

Bu sürüm **deneme ve değerlendirme** içindir. Gerçek öğrenci verisiyle kullanılmadan önce en azından: HTTPS, veritabanı kullanıcı/şifresi, arayüzü sunan gerçek bir web sunucusu (güvenlik başlıklarıyla), düzenli yedekleme, aydınlatma metninin hukuk onayı ve üniversite logosu / fotoğraf kullanım izni gerekir.
