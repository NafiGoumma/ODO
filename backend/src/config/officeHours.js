// Öğrencinin randevu isteyebileceği saatler (kampüs saati).
// Genel görüşme saatleri: danışman "Görüşme Saatlerim" sayfasında kendi saatlerini belirlemediyse geçerlidir (Faz 6).
module.exports = {
  DAYS: [1, 2, 3, 4, 5], // Pazartesi – Cuma
  FROM: '09:00',
  TO: '17:00', // son randevu bu saatte biter
  STEP_MIN: 30,
  HORIZON_DAYS: 60, // en fazla kaç gün sonrası seçilebilir
};
