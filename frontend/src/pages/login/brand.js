// Giriş sayfasının kurumsal görselleri. Dosyalar frontend/public/brand/ klasörüne konur (bkz. oradaki OKUBENI.md).
// Dosya yoksa veya açılamıyorsa sayfa görselsiz çalışır; yerine temsilî logo veya fotoğraf üretilmez.
export const BRAND = {
  logo: '/brand/selcuk-logo.svg', // üniversitenin resmî logosu, değiştirilmeden
  photo: '/brand/kampus.jpg', // yerleşke fotoğrafı
  photoAlt: 'Selçuk Üniversitesi Rektörlük binası',
  photoPosition: '85% 30%', // kırpma odağı (CSS object-position), örn. '70% 50%'
  photoCredit: '', // lisans atıf istiyorsa buraya yazın, örn. 'Fotoğraf: Ad Soyad · CC BY-SA 4.0'
};
