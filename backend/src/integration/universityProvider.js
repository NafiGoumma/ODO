// Hangi üniversite servisi kullanılıyor? 'selcuk' = Selçuk Üniversitesi API'si; boş = yerel deneme servisi sözleşmesi.
const isSelcuk = () => process.env.UNIVERSITY_PROVIDER === 'selcuk';

// Üniversitenin göndermediği hesap alanları: bunları öğrenci Bilgi Formu'nda kendisi doldurur.
// Selçuk test API v2.1 cinsiyet ve öğretim türünü gönderir: şu an hiçbir alan öğrenciye bırakılmaz (alanlar salt okunur).
// Öğrencinin daha önce formda girdiği değerler silinmez; geçerli olan üniversitenin değeridir.
const studentFills = () => [];

// Mezuniyet kararı ("Mezun olabilir mi?") yalnızca deneme servisinde vardır; Selçuk API'si göndermez, ekranda gösterilmez
const graduationAvailable = () => !isSelcuk();

module.exports = { isSelcuk, studentFills, graduationAvailable };
