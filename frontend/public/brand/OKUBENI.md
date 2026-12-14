# Giriş sayfası görselleri

Bu klasöre iki dosya koyun. Adlar birebir aynı olmalı:

| Dosya | İçerik | Öneri |
|---|---|---|
| `selcuk-logo.svg` | Üniversitenin **resmî** logosu, değiştirilmeden | Üniversitenin kurumsal kimlik sayfası veya Kurumsal İletişim Koordinatörlüğü |
| `kampus.jpg` | Selçuk Üniversitesi yerleşkesinin fotoğrafı (tercihen Alaeddin Keykubat) | En az 1600 px genişlik, 1 MB civarı veya altı |

- Farklı ad veya uzantı kullanacaksanız `frontend/src/pages/login/brand.js` dosyasını güncelleyin.
- Fotoğrafın lisansı atıf istiyorsa (ör. CC BY-SA) aynı dosyada `photoCredit` alanını doldurun.
- Kırpmada önemli kısım dışarıda kalırsa `photoPosition` alanını ayarlayın (ör. `'70% 50%'`).
- Dosyalar yoksa giriş sayfası görselsiz çalışır; yerine temsilî logo veya fotoğraf konmaz.
- Üniversite logosu tescilli markadır; sistem herkese açılmadan önce kullanım izni alınmalıdır.

Dosyaları koyduktan sonra sayfayı yenilemek yeterlidir.
