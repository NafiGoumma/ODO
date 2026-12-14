// Üniversitenin yerel saati. "Bugün" ve "yaklaşan" sınırları sunucunun saat dilimine göre değil, buna göre hesaplanır.
// Türkiye 2016'dan beri yaz saati uygulamaz: fark yıl boyunca +03:00'tür.
const TIME_ZONE = 'Europe/Istanbul';
const OFFSET = '+03:00';
const DAY = 86400000;

// Verilen anın kampüs saatine göre ait olduğu günün başlangıcı (offsetDays: 1 = yarın)
function campusDayStart(now = new Date(), offsetDays = 0) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return new Date(new Date(`${ymd}T00:00:00${OFFSET}`).getTime() + offsetDays * DAY);
}

module.exports = { TIME_ZONE, campusDayStart };
