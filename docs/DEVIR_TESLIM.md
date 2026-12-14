# ÖDO — Devir Teslim Notu (09.12.2026; Faz 1–11 ile güncellendi 11.12.2026)

Bu paket, projenin **tam ve çalışır** halidir. Önceki geliştirici işi bıraktı; buradan siz devam edeceksiniz.

## 1. Hızlı başlangıç (en kolay)

Gereken tek şey **Docker Desktop**.

1. Zip'i bir klasöre açın, Docker Desktop'ı çalıştırın ("Engine running" yazsın).
2. Windows: `BASLAT-DOCKER.bat` (macOS/Linux: `docker compose up --build -d --wait`).
3. Tarayıcı: **http://localhost:8080**

İlk açılışta `data/ods.archive.gz` otomatik yüklenir: demo kullanıcılar, öğrenci/danışman ilişkileri,
görüşmeler, burs/talep kayıtları **ve 57 portre fotoğrafı** (öğrenci + danışman). Veritabanı doluysa dokunulmaz.
Her şeyi silip baştan yüklemek için: `docker compose down -v` sonra tekrar başlatın.

Hesaplar: [`TEST_HESAPLARI.md`](../TEST_HESAPLARI.md). Hepsinin şifresi `Demo1234`.
Hızlı hesaplar: öğrenci `ogrenci@ods.edu.tr`, danışman `danisman@ods.edu.tr`,
yönetici (bölüm başkanı) `bolumbaskani@ods.edu.tr` (girişte "Yönetici" seçin).

> Fotoğraflar gerçek kişi değildir (ücretsiz stok portreler). Gerçek öğrenci/personel verisi yoktur.

## 2. Geliştirme ortamı (elle)

Node 22+, Docker (yalnız MongoDB için). Ayrıntı: [`README.tr.md`](../README.tr.md).

- `start.bat` / `stop.bat` — API (5000) + arayüz (5173).
- `backend/.env.example` → `backend/.env` olarak kopyalayın. `JWT_SECRET` için kendi rastgele anahtarınızı yazın.
- Boş veritabanı için: `cd backend && npm run seed` (demo veri). Fotoğrafları da içeren hazır veri:
  `docker exec -i ods-mongo mongorestore --archive --gzip --nsInclude="ods.*" < data/ods.archive.gz`
  (veya `--drop` ekleyerek üzerine yazın; **dikkat: mevcut veriyi siler**).
- Portre dosyaları ayrıca `backend/data/portraits/` ve `ODO-ogrenci-fotograflari/` klasörlerindedir (referans).

## 3. Testler

| Ne | Komut | Sonuç (09.12.2026) |
|---|---|---|
| Sunucu testleri (40 grup) | `cd backend && npm run test:all` | 40 grup, 1425 denetim, 0 hata (11.12.2026, Faz 11 son regresyon) |
| Tarayıcı testleri | `cd e2e && node run-smoke.mjs` | 225 adım, 0 hata (11.12.2026, Faz 11 son regresyon). 12-login'deki imleç/bekleme adımı makine yüklüyken zaman zaman takılır; tek başına çalıştırınca geçer |

Testler **izole** çalışır: veritabanı `ods_test`, port 5055/5175. Çalışan uygulamanıza ve `ods` veritabanına dokunmaz.
Yeni özellik eklerken `backend/tests/` ve `e2e/scenarios/` altına test ekleyin ve ikisini de çalıştırın.

## 4. Üniversite verisi (iki mod)

- **Demo (varsayılan, Docker):** `UNIVERSITY_MOCK=1` — uydurma üniversite servisi.
- **Selçuk test API'si:** `backend/.env` içinde `UNIVERSITY_PROVIDER=selcuk`,
  `UNIVERSITY_API_URL=https://tf.selcuk.edu.tr/testapi`, `UNIVERSITY_MOCK=0` ve **ayrı bir veritabanı** (`.../ods_selcuk`).
  Adaptör: `backend/src/integration/universitySelcuk.js`. Kimlik doğrulama gerçek servise gider;
  şifreleri kodda/dosyada saklamayın.
- Selçuk test API'si **v2.1** (10.12.2026) ile çalışır: bölümler ve bölüm başkanları `/ayarlar`'dan, danışmanlar
  `/birim/{kod}/danismanlar`'dan, öğrenciler `/danisman/{eposta}`'dan gelir. Eski `selcuk-ek.json` kaldırıldı.
  Ayrıntılar ve OBS durum eşlemesi: `UNIVERSITE_API.md` → "Selçuk Üniversitesi test API'si v2.1".
- Giriş `/hesap/dogrula` ile yapılır; bu uç **yalnızca test API'sinde** var. Canlı API için giriş yöntemi hocaya sorulmalı.
- API'de mezuniyet bilgisi yok (sütun gizli); Erasmus yalnızca `ERASMUS(GİDEN)` durumundan, ülke/üniversite olmadan.
- **Bağlantı ayarları panelden** (Faz 2): adres, anahtar, zaman aşımı, gece saati. `.env` yedektir. Adres yalnızca
  `UNIVERSITY_ALLOWED_HOSTS` listesindeki sunuculara verilebilir (şifreler bu adrese gider). Gizli değerler için `SETTINGS_SECRET`
  gerekir (Docker'da kendiliğinden üretilir). Ayrıntı: `UNIVERSITE_API.md` → "Bağlantı ayarları panelden".

- **KVKK (Faz 4):** girişte KVKK kapısı vardır. Faz 4'ten önce oluşturulmuş bir demo veritabanını (ör. kendi `ods`'unuz)
  kullanıyorsanız bir kez `cd backend && npm run demo:consents -- --apply` çalıştırın; yoksa herkes kapıyı görür.
- **Görüşme şekli (Faz 7):** eski görüşme kayıtları için bir kez `cd backend && npm run migrate:meeting-channel -- --apply`
  (önce yedek alın; tekrar çalıştırmak güvenlidir, yalnızca şekli olmayan kayıtlara "yüz yüze" yazar).
- **Dönemler (Faz 10):** eski görüşmelere dönem yazmak için bir kez `cd backend && npm run migrate:terms -- --apply`
  (önce yedek alın; tekrar çalıştırmak güvenlidir).

## 5. Kurallar (önemli)

- Kapsamı **yalnızca hocanın istedikleri** belirler: [`HOCANIN_ISTEDIKLERI.md`](HOCANIN_ISTEDIKLERI.md) (Adım 1–43; her adım test edildikten sonra ✅).
- Hesap açma ve şifre değiştirme uygulamada **yoktur** (bilerek): hesaplar üniversiteden gelir.
- Kalıcı silme yok (`DELETE` → 405). Yönetici = yalnızca bölüm başkanı.
- Gerçek veritabanını sıfırlamayın, gerçek verilerle yıkıcı test yapmayın.
- Tasarım kararlarını önce tartışın, sonra değiştirin.

## 6. Faz 1–11 (10–11.12.2026) — dallar ve durum

Her faz önceki fazın dalından açıldı ve **yalnızca kendi dalında** commit edildi; hiçbir dal `dev`'e birleştirilmedi ve
uzak depoya gönderilmedi (plan kuralı). Son dal `faz-11-kapanis` bütün fazları içerir; birleştirme kararı sizindir.

| Faz | Dal | Adım | Konu |
|---|---|---|---|
| 1 | `faz-1-testapi-v21` | 34 | Selçuk test API v2.1 uyumu |
| 2 | `faz-2-api-ayarlari` | 35 | Üniversite API ayarları panelden (şifreli gizli ayarlar) |
| 3 | `faz-3-panel-gecisi` | 36 | Bölüm başkanı Yönetici ↔ Danışman paneli düğmesi |
| 4 | `faz-4-kvkk` | 37 | KVKK aydınlatma, açık rızalar, onay kaydı, giriş kapısı |
| 5 | `faz-5-gelismis-suzgec` | 38 | Gelişmiş süzgeç (yaş > 20 gibi) |
| 6 | `faz-6-gorusme-saatleri` | 39 | Danışman görüşme saatleri + başkan çıktısı |
| 7 | `faz-7-online-gorusme` | 40 | Çevrim içi görüşme + Görüşme Formu |
| 8 | `faz-8-eposta` | 41 | E-posta (Zimbra/SMTP), şablonlar, hatırlatma |
| 9 | `faz-9-belgeler` | 42 | Belge sistemi (kategoriler, dönemler, talepler) |
| 10 | `faz-10-donem-arsiv` | 43 | Dönem yönetimi ve arşiv |
| 11 | `faz-11-kapanis` | — | Tam regresyon, belgeler |
| — | `selcuk-docker` | 44 | Selçuk test API'si ile Docker; GANO ve AKTS listelerde |
| — | `yeni-istekler` | 45–47 | Tek KVKK onayı, "Tümünü Seç", Mezun Arşivi |

Güncelledikten sonra (Docker kullanmıyorsanız): `cd backend && npm install` (yeni paket `nodemailer` 10.x).
Eski veritabanı için tek seferlik komutlar yukarıda (§4): `demo:consents`, `migrate:meeting-channel`, `migrate:terms` — canlıda önce yedek.

## 7. Açık işler ve hocanın kararı beklenenler

- **Canlı API'de giriş yöntemi** (LDAP / Zimbra / SSO): `/hesap/dogrula` yalnızca test API'sinde var. Cevap gelmeden canlıya geçilemez.
- **Tek KVKK onayı (Adım 45)**: açık rızaların tek onayda birleşmesi ve "Açık rıza vermeden devam et" seçeneği hukuk birimine sorulmalı.
- **Toplu e-postada alıcılar Kime alanında (Adım 61)**: öğrenciler birbirinin adresini (öğrenci numarasını) görür; hukuk birimine sorulmalı. Zimbra adres satırında Gizli (BCC) desteklenirse ileride BCC'ye dönülebilir.
- **Mezun Arşivi'nin saklama süresi**: mezun bilgilerinin ne kadar tutulacağı (aydınlatma metnindeki saklama süresiyle birlikte) belirlenmeli.
- **KVKK metinleri taslak**: hukuk birimi / KVKK irtibat kişisi onayı ve saklama süresi (S4). Anonimleştirme kapalı bekliyor.
- **Zimbra SMTP bilgileri** (S2) ve bölüm başına mı tek hesap mı.
- **Akademik takvim tarihleri** (S5): dönemler şimdilik kuralla oluşuyor; başkan panelden düzeltebilir.
- **Bölüm başkanı öğrenci belgelerini görsün mü** (S7) — şu an görmüyor.
- **Görüşme platformu** (S6): yalnızca Teams ise liste daraltılabilir.
- Genel görüşme saatleri (09:00–17:00) ve 30 dk randevu (S3); arşiv için 3 eşitleme uygun mu.
- Bilinçli olarak yapılmayanlar: kayıtlı süzgeçler (Faz 5), başkan çizelgesinde tarih aralığı randevu listesi (Faz 6), e-posta ekleri ve Mailpit (Faz 8), belge bildirimlerinin e-postası (Faz 9).
- **Docker kurulumu bu ortamda sınanamadı** (Docker servisi yok). Sizin bilgisayarınızda: `docker compose -p odotest up --build -d --wait`, üç rolle giriş, sonra `docker compose -p odotest down -v` (yalnızca deneme projesi).
- **Bağımlılık uyarıları (önceden vardı, bu fazlarda değiştirilmedi):** `npm audit` mongodb sürücüsü (mongoose üzerinden), body-parser ve follow-redirects için uyarı veriyor; mongoose/mongodb sürümünün yükseltilmesi ayrı bir iş olarak planlanmalı. Yeni eklenen `nodemailer` 10.6.6'da bilinen açık yok.
- Demo'da "Engelli" filtresi için engelli öğrenci kaydı az; ilk sınıf GANO sorusu.

## 8. Önemli dosyalar

| Konu | Yer |
|---|---|
| API | `backend/src/` (routes, services, models, integration) |
| Üniversite bağlantısı | `backend/src/integration/` ve `UNIVERSITE_API.md` |
| Arayüz | `frontend/src/pages/{student,advisor,admin}` |
| Etiketler/sözlük | `backend/src/dictionary/` |
| Testler | `backend/tests/`, `e2e/scenarios/` |
| Yapılanlar | `HOCANIN_ISTEDIKLERI.md` |
