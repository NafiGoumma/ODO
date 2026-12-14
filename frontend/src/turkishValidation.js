// Tarayıcının form uyarıları cihazın dilinde çıkar ("Please fill out this field"). Hepsi Türkçeye çevrilir.
const message = (el) => {
  const v = el.validity;
  if (v.customError) return null; // alanın kendi Türkçe uyarısı
  if (v.valueMissing) {
    if (el.type === 'checkbox' || el.type === 'radio') return 'Devam etmek için bu seçeneği işaretleyin';
    return el.tagName === 'SELECT' ? 'Listeden bir seçenek seçin' : 'Bu alan zorunludur';
  }
  if (v.typeMismatch) return el.type === 'email' ? 'Geçerli bir e-posta adresi yazın' : el.type === 'url' ? 'Geçerli bir bağlantı yazın' : 'Geçerli bir değer yazın';
  if (v.tooShort) return `En az ${el.minLength} karakter yazın`;
  if (v.tooLong) return `En fazla ${el.maxLength} karakter yazın`;
  if (v.rangeUnderflow) return `En az ${el.min} olmalı`;
  if (v.rangeOverflow) return `En fazla ${el.max} olmalı`;
  if (v.patternMismatch) return 'İstenen biçimde yazın';
  if (v.badInput || v.stepMismatch) return 'Geçerli bir değer yazın';
  return null;
};

export function enableTurkishValidation(root = document) {
  root.addEventListener('invalid', (e) => {
    const text = message(e.target);
    if (!text) return;
    e.target.setCustomValidity(text);
    e.target.dataset.trMessage = 'true';
  }, true);
  const reset = (e) => {
    if (!e.target.dataset?.trMessage) return;
    delete e.target.dataset.trMessage;
    e.target.setCustomValidity('');
  };
  root.addEventListener('input', reset, true);
  root.addEventListener('change', reset, true);
}
