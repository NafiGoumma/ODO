// KVKK metinleri (Faz 4). HEPSİ TASLAKTIR: hukuk birimi / KVKK irtibat kişisi onayından önce gerçek veriyle kullanılmamalıdır.
// Kurum rehberine uygun olarak aydınlatma (bilgilendirme, KVKK m.10) ile açık rıza (m.5, özel nitelikli veri için m.6)
// AYRI metinlerdir; her açık rıza belirli bir konuya ilişkindir, bilgilendirmeye dayanır, özgür iradeyle verilir ve
// istenildiği zaman geri alınabilir. Bir metnin "version" değeri değişirse ilgili kişiler bir sonraki girişte yeniden karar verir.
//
// audience: student | staff. required: true ise kabul edilmeden uygulama kullanılamaz (yalnızca bilgilendirmenin okunduğu
// ve personelin gizlilik taahhüdü). Açık rızalar isteğe bağlıdır: verilmezse ilgili veri paylaşılmaz / toplanmaz.
const DRAFT = 'TASLAK — hukuk birimi onayı gerekir';

const CONSENTS = {
  aydinlatma: {
    audience: 'student',
    required: true,
    version: '2026-12-taslak-2', // Adım 57: görüşme kayıtlarını bölüm başkanı da görür
    title: 'Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni',
    short: 'Aydınlatma metnini okudum.',
    action: 'Okudum, anladım',
    sections: [
      ['Veri sorumlusu', 'Selçuk Üniversitesi (veri sorumlusu ve irtibat bilgileri hukuk birimi tarafından eklenecektir).'],
      ['İşlenen veriler', 'Üniversite sisteminden gelen kimlik ve öğrenim bilgileriniz (ad soyad, öğrenci numarası, bölüm, sınıf, genel ortalama, öğrenim durumu); Öğrenci Bilgi Formu\'nda verdiğiniz aile, barınma, maddi ve sosyal durum bilgileri; danışmanlık görüşmelerinin kayıtları; isterseniz yüklediğiniz fotoğraf ve belgeler. Sağlık, engel, kan grubu ve özel durum bilgileri ancak ayrıca açık rıza verirseniz işlenir.'],
      ['Amaç', 'Akademik danışmanlığın yürütülmesi, size uygun destek ve burs değerlendirmesi, bölüm düzeyinde istatistik.'],
      ['Hukuki sebep', 'Yükseköğretim mevzuatından doğan danışmanlık yükümlülüğü (KVKK m.5/2-ç); Bilgi Formu cevaplarının danışmanlarla paylaşılması ve özel nitelikli veriler için ayrıca açık rızanız (m.5/1, m.6).'],
      ['Kimler görebilir', 'Danışmanınız ve bölüm başkanınız, yalnızca açık rıza verdiğiniz bilgileri ve yalnızca kendi yetki alanlarında görür. Danışmanlık görüşmelerinin kayıtlarını (konuşulanlar, kararlar, danışmanın notları) danışmanınız ve bölüm başkanınız görebilir. Belgelerinizi yalnızca danışmanınız görür. Bütün görüntüleme ve dışa aktarmalar denetim kaydına yazılır. Veriler üçüncü kişilere aktarılmaz.'],
      ['Saklama süresi', 'Öğrencilik süresi ve mevzuatta öngörülen süre (hukuk birimi tarafından belirlenecektir). Süre sonunda veriler anonim hâle getirilir.'],
      ['Haklarınız (KVKK m.11)', 'Verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltilmesini veya silinmesini isteme, itiraz etme ve zararın giderilmesini isteme haklarınızı üniversiteye başvurarak kullanabilirsiniz. Açık rızalarınızı "KVKK ve Onaylarım" sayfasından istediğiniz zaman geri alabilirsiniz.'],
    ],
  },
  acik_riza_danismanlik: {
    audience: 'student',
    required: false,
    version: '2026-12-taslak-1',
    title: 'Açık Rıza: Bilgi Formu\'nun Danışmanlıkta Kullanılması',
    short: 'Öğrenci Bilgi Formu cevaplarımın danışmanım ve bölüm başkanım tarafından görülmesine ve danışmanlık ile burs değerlendirmesinde kullanılmasına açık rıza veriyorum.',
    action: 'Rıza veriyorum',
    sections: [
      ['Konu', 'Öğrenci Bilgi Formu\'ndaki aile, barınma, maddi ve sosyal durum cevaplarınız ile iletişim bilgileriniz.'],
      ['Kimler', 'Danışmanınız ve bölümünüzün başkanı.'],
      ['Ne için', 'Danışmanlık görüşmeleri, size uygun destek ve burs ihtiyaç sıralaması.'],
      ['Vermezseniz', 'Formu doldurabilirsiniz, ancak cevaplarınız danışmanınıza ve bölüm başkanınıza gösterilmez; burs ihtiyaç sıralamasında yer almazsınız. Danışmanınız yalnızca üniversite sisteminden gelen bilgileri (ad soyad, numara, sınıf, ortalama) görür.'],
      ['Geri alma', 'Rızanızı istediğiniz zaman geri alabilirsiniz; geri aldığınız andan itibaren cevaplarınız gösterilmez.'],
    ],
  },
  acik_riza_ozel_nitelikli: {
    audience: 'student',
    required: false,
    version: '2026-12-taslak-1',
    title: 'Açık Rıza: Sağlık ve Özel Durum Bilgileri',
    short: 'Sağlık, engel durumu, kan grubu ve özel durum (şehit/gazi yakınlığı, devlet koruması vb.) bilgilerimin işlenmesine açık rıza veriyorum.',
    action: 'Rıza veriyorum',
    sections: [
      ['Konu', 'Kronik hastalık, engel durumu ve oranı, kan grubu; ailenizdeki engelli, bakıma muhtaç veya kronik hastalığı olan birey; şehit/gazi yakınlığı, devlet koruması, afet ve millî sporculuk bilgileri (KVKK m.6: özel nitelikli kişisel veri).'],
      ['Kimler ve ne için', 'Danışmanınız ve bölüm başkanınız; acil durumlarda (kan grubu), size uygun destek ve öncelikli burs değerlendirmesi için.'],
      ['Vermezseniz', 'Bu sorular size sorulmaz ve formunuz bu bilgiler olmadan tamamlanır; burs puanında bu ölçütler sayılmaz.'],
      ['Geri alma', 'Rızanızı geri alırsanız bu bilgiler kayıtlarınızdan silinir ve süzgeçlerde görünmezsiniz.'],
    ],
  },
  iletisim: {
    audience: 'student',
    required: false,
    version: '2026-12-taslak-1',
    title: 'Açık Rıza: Kişisel İletişim Bilgilerinin Kullanılması',
    short: 'Bilgi Formu\'nda verdiğim kişisel telefon ve e-posta adresimin danışmanlık iletişiminde kullanılmasına açık rıza veriyorum.',
    action: 'Rıza veriyorum',
    sections: [
      ['Konu', 'Bilgi Formu\'nda verdiğiniz kişisel telefon ve e-posta adresi.'],
      ['Ne için', 'Danışmanınızın görüşme ve duyurularla ilgili size ulaşması. Resmî yazışmalar her zaman üniversite e-posta adresinize yapılır.'],
      ['Vermezseniz', 'Size yalnızca üniversite e-posta adresinizden ulaşılır.'],
    ],
  },
  personel_gizlilik_taahhudu: {
    audience: 'staff',
    required: true,
    version: '2026-12-taslak-1',
    title: 'Personel Gizlilik Taahhüdü',
    short: 'Öğrenci verilerini yalnızca danışmanlık görevim için kullanacağımı, üçüncü kişilerle paylaşmayacağımı ve gizliliğini koruyacağımı taahhüt ederim.',
    action: 'Taahhüt ediyorum',
    sections: [
      ['Kapsam', 'ÖDO\'da göreceğiniz öğrenci bilgileri (Bilgi Formu cevapları, sağlık ve özel durum bilgileri, belgeler, görüşme notları) kişisel ve özel nitelikli veridir (KVKK m.6).'],
      ['Yükümlülükler', 'Verileri yalnızca danışmanlık ve burs değerlendirmesi görevi için kullanmak; ekran görüntüsü, dışa aktarılan Excel/PDF dosyalarını yetkisiz kişilerle paylaşmamak ve görev bitince silmek; şüpheli bir erişimi bildirmek.'],
      ['Denetim', 'Bütün görüntüleme ve dışa aktarmalar adınızla denetim kaydına yazılır.'],
    ],
  },
};

// Adım 45 (11.12.2026 isteği): öğrenci ekranda TEK onay verir. Bu onay aydınlatmanın okunduğunu ve üç açık rızayı
// birlikte kapsar; kayıtta yine her metin ayrı satırdır (hangi metnin hangi sürümüne karar verildiği bellidir, geri alma
// etkileri ayrı ayrı uygulanır). Açık rıza zorunlu tutulmaz: öğrenci "Açık rıza vermeden devam et" diyebilir (KVKK m.3,
// özgür irade); o zaman yalnızca aydınlatma kabul edilir, rızalar "verilmedi" olarak kaydedilir.
const BUNDLE = {
  student: {
    title: 'KVKK Aydınlatma ve Açık Rıza Onayı',
    // Adım 50: metinler ekranda tek metin olarak (alt başlıklarla) gösterilir
    textTitle: 'KVKK Aydınlatma ve Açık Rıza Metni',
    short: 'Aydınlatma metnini okudum, anladım. Bilgi Formu cevaplarımın danışmanlıkta kullanılmasına, sağlık ve özel durum bilgilerimin işlenmesine ve kişisel iletişim bilgilerimin danışmanlık iletişiminde kullanılmasına açık rıza veriyorum.',
    action: 'Okudum, anladım ve onaylıyorum',
    decline: 'Açık rıza vermeden devam et',
    types: ['aydinlatma', 'acik_riza_danismanlik', 'acik_riza_ozel_nitelikli', 'iletisim'],
  },
};

const TYPES = Object.keys(CONSENTS);
const forAudience = (audience) => TYPES.filter((t) => CONSENTS[t].audience === audience);
const audienceOf = (role) => (role === 'ogrenci' ? 'student' : 'staff');

module.exports = { CONSENTS, TYPES, DRAFT, BUNDLE, forAudience, audienceOf };
