// Öğrencilerim sayfasının kod → etiket sözlüğü. "unknown": kaynakta bilgi yok.
module.exports = {
  educationType: { normal: 'Normal Öğretim', second: 'İkinci Öğretim' },
  // Ortaöğretim kökeni (Selçuk API: okul_turu)
  schoolType: { GOK: 'Genel Ortaöğretim (GOK)', MTOK: 'Mesleki ve Teknik Ortaöğretim (MTOK)' },
  formStatus: { complete: 'Tamamlandı', incomplete: 'Eksik' },
  // "Mezun Olabilir mi?": yalnızca resmî akademik veride karar varsa Evet/Hayır; ortalamadan çıkarım yapılmaz
  graduation: { yes: 'Evet', no: 'Hayır', unknown: 'Belirsiz' },
  graduationSource: { eligible: 'yes', not_eligible: 'no' },
};
