// KVKK saklama süresi (Faz 10, Q10.5): süresi dolan arşiv kayıtlarının anonimleştirilmesi TASARLANDI ama KAPALI.
// Hukuk birimi saklama süresini belirleyene kadar hiçbir kayıt değiştirilmez. Açmak için iki koşul birlikte gerekir:
//   RETENTION_ENABLED=1 ve RETENTION_YEARS=<yıl>. Anonimleştirme silme değildir: ad, e-posta, telefon ve form cevapları
//   "Anonim" değerlerle değiştirilir; görüşme ve rapor sayıları korunur. (Uygulama adımları devir belgesinde.)
function enabled() {
  return process.env.RETENTION_ENABLED === '1' && Number(process.env.RETENTION_YEARS) > 0;
}

async function anonymizeExpired() {
  if (!enabled()) return { enabled: false, changed: 0, reason: 'Saklama süresi hukuk birimince belirlenmedi; anonimleştirme kapalı' };
  throw new Error('Anonimleştirme henüz etkinleştirilmedi: saklama süresi onaylandıktan sonra uygulanacak');
}

module.exports = { enabled, anonymizeExpired };
