# Üniversite API Sözleşmesi (taslak, 02.12.2026)

ÖDO, öğrencinin temel bilgilerini ve öğrenci–danışman eşleşmesini **üniversitenin sisteminden** alır. Üniversitenin gerçek API belgesi henüz gelmediği için ÖDO'nun beklediği biçim aşağıdadır. Gerçek belge gelince yalnızca iki dosya uyarlanır:

- `backend/src/integration/universityClient.js` — adresler ve alan adları
- `backend/src/services/universitySync.js` — alanların ÖDO'ya eşlenmesi

Gerçek adres gelene kadar aynı biçimde cevap veren **deneme üniversite servisi** kullanılır (`backend/src/integration/universityMock.js`, yalnızca uydurma veri).

## Hangi bilgi nereden gelir

| Bilgi | Kaynak | ÖDO'da |
|---|---|---|
| Ad soyad, öğrenci no, e-posta, cinsiyet, fakülte, bölüm, sınıf, öğretim türü, öğrenci durumu, GANO, mezun olabilir mi, uyruk, Erasmus | Üniversite | Salt okunur; ekranda değiştirilemez |
| Öğrenci–danışman eşleşmesi | Üniversite | Salt okunur; danışman üniversitede değiştirilir, eşitlemeyle gelir |
| Personel (sicil no, ad soyad, e-posta, birim) ve birimler | Üniversite | Salt okunur |
| Bilgi Formu, burslar, görüşmeler, notlar, randevular, fotoğraf, ayarlar | ÖDO | ÖDO saklar |

## Genel kurallar

- Temel adres: `UNIVERSITY_API_URL` (ör. `https://.../api/v1`)
- Kimlik doğrulama: her istekte `X-Api-Key: <anahtar>` başlığı (`UNIVERSITY_API_KEY`)
- Biçim: JSON, UTF-8. Bulunamayan kayıt: `404`. Geçersiz anahtar: `401`. Geçici sorun: `503`.
- Zaman aşımı: 10 sn (`UNIVERSITY_API_TIMEOUT_MS`)

## Uçlar

### 1. Birimler
`GET /birimler`
```json
{ "birimler": [
  { "birimKod": "F01", "birimAdi": "Teknoloji Fakültesi", "tur": "fakulte", "ustBirimKod": null },
  { "birimKod": "B012", "birimAdi": "Bilgisayar Mühendisliği", "tur": "bolum", "ustBirimKod": "F01" }
] }
```

### 2. Birim personeli (birim kodu → sicil no, ad soyad)
`GET /birimler/{birimKod}/personel`
```json
{ "personel": [ { "sicilNo": "100001", "adSoyad": "Ahmet Yılmaz", "eposta": "ahmet.yilmaz@...", "unvan": "Öğretim Üyesi", "bolumBaskani": false } ] }
```
`eposta` ÖDO'da hesap açmak ve giriş için gereklidir.
`bolumBaskani`: `true` olan personel ÖDO'da aynı hesapla o bölümün **yöneticisi** olarak da giriş yapabilir (ÖDO'da başka yönetici yoktur). Alan hiç gönderilmezse mevcut başkanlıklar değiştirilmez.

### 3. Danışmanın öğrencileri (sicil no ile sorgu)
`GET /danismanlar/{sicilNo}/ogrenciler`
```json
{ "ogrenciler": [ {
  "ogrenciNo": "233010001", "adSoyad": "Ali Yılmaz", "eposta": "ali@ogr...",
  "fakulteAdi": "Teknoloji Fakültesi", "bolumKod": "B012", "bolumAdi": "Bilgisayar Mühendisliği",
  "sinif": 3, "cinsiyet": "K", "ogretimTuru": "NÖ", "gano": 3.12, "mezunOlabilir": false, "akts": 150, "aktsDonem": 30,
  "ogrenciDurumu": "Aktif", "uyruk": "T.C."
} ] }
```
- `cinsiyet`: `K` (kadın) / `E` (erkek). Gelmezse öğrenci formunda boş kalır ve form tamamlanamaz
- `ogretimTuru`: `NÖ` (normal) / `İÖ` (ikinci öğretim)
- `ogrenciDurumu`: `Aktif`, `İzinli`, `Mezun`, `Ayrıldı`, `Uzaklaştırma`
- `mezunOlabilir`: `true` / `false` / `null` (bilinmiyor)
- `akts` / `aktsDonem`: tamamlanan toplam ve dönemlik AKTS (üniversite ile teyit edilecek)

### 4. Mezun olabilir mi
`GET /ogrenciler/{ogrenciNo}/mezuniyet` → `{ "ogrenciNo": "233010001", "mezunOlabilir": true }`

### 5. Erasmus'taki öğrenciler
`GET /erasmus/ogrenciler`
```json
{ "ogrenciler": [ { "ogrenciNo": "233010001", "adSoyad": "Ali Yılmaz", "donem": "2026-2027 Bahar", "ulke": "Almanya", "universite": "TU Dresden" } ] }
```

### 6. Doğrulama (giriş)
`POST /dogrulama` gövde `{ "eposta": "...", "sifre": "..." }` → `{ "sonuc": true }` ya da `{ "sonuc": false }`

## Eşitleme

- Akış: birimler → her bölümün personeli → her personelin öğrencileri → Erasmus listesi.
- Kendiliğinden: sunucu açılışından kısa süre sonra ve her gece `UNIVERSITY_SYNC_HOUR` saatinde (varsayılan 3; `off` = kapalı). Uygulamada düğme yoktur; gerekirse sunucuda `npm run university:sync`.
- Üniversite bağlantısı açıkken **bütün girişler** `/dogrulama` ile yapılır; şifre ÖDO'da değiştirilemez.
- Danışmanı değişen öğrenci: eski atama tarihle kapanır, yenisi açılır (neden: "Üniversite sisteminden eşitlendi"); eski danışmana gönderilmiş bekleyen görüşme talepleri iptal edilir; görüşmeler ve notlar silinmez.
- Üniversite listesinde görünmeyen ÖDO öğrencisi **değiştirilmez**, yalnızca sayılır.
- Servise ulaşılamazsa eşitleme "Başarısız" olarak kaydedilir; ÖDO son bilinen bilgiyle çalışmaya devam eder.

## Selçuk Üniversitesi test API'si v2.1 (10.12.2026)

`UNIVERSITY_PROVIDER=selcuk` iken ÖDO yukarıdaki taslak sözleşme yerine Selçuk'un yayımladığı API'yi kullanır
(`backend/src/integration/universitySelcuk.js`). Belge: https://tf.selcuk.edu.tr/testapi/docs (openapi.json, sürüm 2.1.0).
Servis anahtarı istemez (`api_anahtari_gerekli=false`).

| Uç | ÖDO'da kullanımı |
|---|---|
| `GET /ayarlar` | Bölümler (`birimkod`, `bolum`, `fakulte`) ve bölüm başkanı (`bolum_baskani_eposta`). Fakülteler bölümlerin `fakulte` alanından çıkar |
| `GET /birim/{birimkod}/danismanlar` | Bölümün danışmanları (`unvan_ad_soyad`, `eposta`, `ogrenci_sayisi`) |
| `GET /danisman/{eposta}` | Danışmanın öğrencileri |
| `GET /ogrenci/{ogrenci_no}` | Eşitlemede kullanılmaz |
| `POST /hesap/dogrula` | Giriş (`{eposta, sifre}` → `{dogrulandi}`). **Yalnızca test API'sinde vardır** |
| `GET /health` | Eşitlemede kullanılmaz |

Eşleme kuralları:

- **Sicil numarası yoktur:** danışman e-postasıyla tanınır (`staffNo` boş kalır). Aynı danışman birden çok bölümün listesinde görünürse tek hesabı olur; hesabın bölümü, öğrencilerinin çoğunun bulunduğu bölümdür.
- **E-postası olmayan danışman** (`eposta: null`): hesap açılmaz; "Üniversite Bağlantısı" sayfasında o bölüm için uyarı yazılır (eşitlenemeyen öğrenci sayısıyla).
- **Bölüm başkanı** `/ayarlar`'dan gelir. Başkan danışman listesinde yoksa öğrencisiz bir danışman hesabı açılır (Yönetici olarak girebilsin diye). `bolum_baskani_eposta` boşsa o bölümün mevcut başkanlığı değiştirilmez. Eski geçici dosya `config/selcuk-ek.json` kaldırıldı.
- **Öğrenci:** e-posta `{ogrenci_no}@ogr.selcuk.edu.tr`; ad soyad `ad + soyad`; cinsiyet `E/K`; öğretim türü `NO → Normal`, `İÖ → İkinci`; `okul_turu` (`GOK` / `MTOK`) saklanır, öğrenci penceresinde görünür ve "Öğrencilerim"de süzgeçtir. Öğrenci kendi `birimkod`'una göre bölümüne bağlanır. Altı haneden kısa birim kodları altı haneye tamamlanır.
- **Cinsiyet ve öğretim türü** artık API'den gelir: Bilgi Formu'nda salt okunurdur. Öğrencinin daha önce girdiği değer silinmez, geçerli olan üniversitenin değeridir.
- **Mezun olabilir mi:** API göndermez. "Öğrencilerim" tablosunda ve Excel'de sütun gösterilmez (değer uydurulmaz).
- **AKTS:** `akts` toplam AKTS olarak kaydedilir; öğrenci penceresinde sütun kendiliğinden görünür. Dönemlik AKTS gelmez.
- **Öğrenim durumu (OBS yazısı, liste açıktır).** Asıl yazı her zaman `obsStatus` alanında saklanır:

| OBS | ÖDO |
|---|---|
| `OKUYOR` | Aktif |
| `AKTİF-BEKLEMELİ` | Aktif (ekranda "Aktif · Beklemeli") |
| `KAYIT DONDURMA` | Kayıt Dondurmuş |
| `ERASMUS(GİDEN)` | Aktif + Erasmus işareti (yalnızca dönem; ülke ve üniversite API'de yok) |
| `ÖĞRENCİLİK HAKKI YOK` | Pasif |
| Başka bir değer | **Bilinmiyor** (ekranda "Bilinmiyor (OBS: …)"); eşitleme durmaz, uyarı yazılır |

- **Hatalar:** `/ayarlar` alınamazsa eşitleme "Başarısız" olur ve hiçbir kayıt değişmez. Bir bölümün danışman listesi ya da bir danışmanın öğrenci listesi alınamazsa (404, 422, 5xx, zaman aşımı) yalnızca o kayıtlara dokunulmaz; eşitleme diğerleriyle sürer ve "Kısmen" biter.
- **Hız:** Her gece tam eşitleme yapılır. Değişmeyen bölümleri `/ayarlar.son_guncelleme` ile atlama seçeneği henüz yapılmadı (gerek görülürse eklenir).

### ⚠️ Canlı API'de giriş

`POST /hesap/dogrula` yalnızca test API'sinde vardır. Canlı API'ye (`https://tf.selcuk.edu.tr/api`) geçildiğinde kullanıcıların nasıl doğrulanacağı (LDAP, Zimbra, CAS / üniversite SSO…) **üniversiteye sorulmalıdır**. Bu cevap gelmeden canlı API'de giriş çalışmaz; ÖDO'da yerel şifreye geri dönülmez.

### Elle deneme (yalnızca okuma)

`backend/.env`: `UNIVERSITY_PROVIDER=selcuk`, `UNIVERSITY_MOCK=0`, `UNIVERSITY_API_URL=https://tf.selcuk.edu.tr/testapi` ve **ayrı veritabanı** `MONGO_URI=.../ods_selcuk?replicaSet=rs0`. Sonra `cd backend && npm run university:sync`. Otomatik testler gerçek servise asla istek göndermez (p36, p37 yerel sahte sunucu kullanır).

## Bağlantı ayarları panelden (11.12.2026, Faz 2)

Hocanın isteği: "API adresi kodun içinde gömülü olmasın, panelden değiştirilebilir olsun." Yönetici → **Üniversite Bağlantısı → Bağlantı Ayarları**.

| Ayar | Panelden | Yedek (.env) |
|---|---|---|
| API adresi | ✅ | `UNIVERSITY_API_URL` |
| API anahtarı (şifreli saklanır, hiçbir zaman gösterilmez) | ✅ | `UNIVERSITY_API_KEY` |
| Zaman aşımı (1–30 sn) | ✅ | `UNIVERSITY_API_TIMEOUT_MS` |
| Gece eşitleme saati (0–23 ya da kapalı) | ✅ | `UNIVERSITY_SYNC_HOUR` |
| Sağlayıcı (selcuk / deneme) | ❌ yalnızca gösterilir | `UNIVERSITY_PROVIDER` |

- Panel değeri `.env` değerinin önüne geçer; **Varsayılana dön** panel değerlerini kaldırır. Değişiklik yeniden başlatmadan bir sonraki istekte geçerlidir; gece eşitlemesi yeni saate göre yeniden kurulur.
- **Kaydet** önce aday değerlerle bağlantıyı dener (Selçuk: `GET /health`, deneme sözleşmesi: `GET /birimler`); deneme başarısızsa hiçbir şey kaydedilmez. **Bağlantıyı test et** yalnızca dener. İkisi birlikte kullanıcı başına dakikada en çok 10 istek.
- Ayar üniversite geneldir (bütün bölümleri etkiler); her bölüm başkanı değiştirebilir (❓ hocaya: tek kişi mi olmalı?). Her değişiklik denetim kaydına ve ayarın geçmişine eski → yeni değerle yazılır (anahtar yalnızca "ayarlı / değişti / kaldırıldı").
- **Güvenlik:** Bağlantı açıkken bütün girişler bu adrese şifre gönderilerek doğrulanır. Bu yüzden adres yalnızca **izin verilen sunuculara** verilebilir: `UNIVERSITY_ALLOWED_HOSTS` (virgülle) ve `.env`'deki `UNIVERSITY_API_URL`'nin sunucusu; geliştirmede ayrıca bu bilgisayar. Adreste kullanıcı:şifre, `?` ve `#` olamaz; yönlendirme izlenmez. Üretimde yalnızca https ve özel / iç ağ adresleri (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1, fc00::/7…) reddedilir.
- **Şifreleme:** gizli değerler AES-256-GCM ile, `SETTINGS_SECRET` (32 baytlık base64) anahtarıyla şifrelenir. Anahtar yoksa gizli değer kaydedilemez (diğer ayarlar kaydedilir). Anahtar değişirse eski gizli değerler açılamaz, yeniden girilmelidir. Docker'da anahtar ilk açılışta üretilip `api-secrets` biriminde saklanır.
- Uçlar: `GET /api/admin/university/settings`, `POST /api/admin/university/settings/test`, `PUT /api/admin/university/settings`, `POST /api/admin/university/settings/reset`.

## Deneme servisi (yalnızca geliştirme ve sunum)

`backend/.env` içinde:
```
UNIVERSITY_MOCK=1
UNIVERSITY_MOCK_PORT=5100
UNIVERSITY_API_KEY=deneme-anahtari
UNIVERSITY_SYNC_HOUR=3
```
Veri ilk açılışta ÖDO'nun örnek veritabanından üretilir ve `backend/data/universite-deneme/` altında saklanır; sonra ÖDO'dan bağımsızdır. Üniversite tarafındaki bir değişikliği taklit etmek için (gerçek API'de yoktur):

- `PUT /deneme/ogrenciler/{ogrenciNo}/danisman` `{ "sicilNo": "100002" }` — danışmanı değiştir
- `PUT /deneme/ogrenciler/{ogrenciNo}` `{ "adSoyad", "cinsiyet", "ogretimTuru", "sinif", "gano", "mezunOlabilir", "ogrenciDurumu", "uyruk", "erasmus" }`
- `PUT /deneme/personel/{sicilNo}/baskan` `{ "bolumBaskani": true }` — bölüm başkanlığını değiştir
- `PUT /deneme/durum` `{ "kapali": true }` — servis kesintisi
- `POST /deneme/sifirla` — veriyi ÖDO'nun o anki veritabanından yeniden üret

Deneme servisi üretim ortamında (`NODE_ENV=production`) açılmaz.

## Üniversiteden istenecekler

1. API adresi ve test ortamı adresi
2. Kimlik doğrulama yöntemi (anahtar, OAuth, IP izni…) ve bir test anahtarı
3. Yukarıdaki bilgilerin gerçek uç adları ve alan adları, örnek cevaplar
4. Personelin e-postası ve birim kodu
5. Toplu sorgu imkânı (tüm öğrencileri sayfalı tek uçtan almak, binlerce öğrencide daha hızlıdır)
