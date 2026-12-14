// Görüşme tarih ve saatleri her cihazda üniversitenin yerel saatiyle gösterilir (sunucudaki "bugün" kuralıyla aynı)
const format = (options) => {
  const f = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', ...options });
  return (value) => (value ? f.format(new Date(value)) : '—');
};

export const campusTime = format({ hour: '2-digit', minute: '2-digit' });
export const campusDate = format({ day: '2-digit', month: '2-digit', year: 'numeric' });
// "1 Aralık 2026 Salı"
export const campusLongDate = format({ day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
export const campusDateTime = (value) => (value ? `${campusDate(value)} · ${campusTime(value)}` : '—');

// Tarih-saat alanları kampüs saatiyle doldurulur ve okunur (cihazın saat diliminden bağımsız). Türkiye +03:00.
export const campusToday = (value = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(value));
// "YYYY-AA-GGTSS:DD"
export const toCampusInput = (value) => `${campusToday(value)}T${campusTime(value)}`;
export const fromCampusInput = (text) => new Date(`${text}:00+03:00`);

// Durum simgeleri (görüşme, kayıt ve talep durumları). Renk yalnızca "no_show" için kullanılır.
export const STATE_ICON = {
  scheduled: 'calendarCheck', upcoming: 'calendar', done: 'checkCircle', cancelled: 'xCircle', no_show: 'alert',
  pending: 'pending', approved: 'checkCircle', rejected: 'xCircle',
};

// Görüşmenin konusu: serbest metin; boşsa hazır konu adı
export const subjectOf = (meeting, advising) => meeting.title || advising?.meetingTopic?.[meeting.topic] || '—';
// Sayfa numaraları: 1 … 4 5 6 … 12
export const pageList = (page, pages) => [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  .flatMap((n, i, all) => (i && n - all[i - 1] > 1 ? [`bosluk${n}`, n] : [n]));
