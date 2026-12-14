// Danışmanlık sözlüğü (görüşmeler ve görüşme talepleri)
module.exports = {
  meetingTopic: {
    academic: 'Akademik Başarı', course_selection: 'Ders seçimi', career: 'Kariyer', personal: 'Kişisel',
    financial: 'Maddi durum', attendance: 'Devamsızlık', other: 'Diğer',
  },
  meetingChannel: { in_person: 'Yüz yüze', online: 'Çevrim içi', phone: 'Telefon' },
  // Çevrim içi görüşme platformu (Faz 7): yalnızca bağlantı saklanır, platformla yazılım bağlantısı yoktur
  meetingPlatform: { teams: 'Microsoft Teams', zoom: 'Zoom', meet: 'Google Meet', other: 'Diğer' },
  // Görüşme Formu → Yapılacaklar: sorumlu
  actionOwner: { student: 'Öğrenci', advisor: 'Danışman', both: 'Birlikte' },
  meetingStatus: { scheduled: 'Planlandı', done: 'Yapıldı', cancelled: 'İptal edildi', no_show: 'Öğrenci gelmedi' },
  // Görüşmelerim sayfası
  requestedBy: { advisor: 'Danışman', student: 'Öğrenci' },
  recordState: { upcoming: 'Yaklaşan', done: 'Gerçekleşti', cancelled: 'İptal Edildi', pending: 'Sonuç Bekliyor', no_show: 'Öğrenci Gelmedi' },
  shareState: { shared: 'Paylaşıldı', not_shared: 'Paylaşılmadı', none: '—' },
  meetingRequestStatus: { pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', cancelled: 'İptal Edildi' },
};
