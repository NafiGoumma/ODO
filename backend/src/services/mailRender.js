// E-posta şablonu işleme (Faz 8): yalnızca beyaz listedeki değişkenler {{ad}} biçiminde; bilinmeyen değişken doğrulama
// hatasıdır. Çıktı düz metindir (HTML sürümünde her karakter kaçışlanır); konu tek satırdır. Adım 58: iletinin sonuna
// alt bilgi eklenmez (ileti gönderenin imzasıyla biter).
const AppError = require('../utils/AppError');

const VARIABLES = {
  ogrenciAdi: { label: 'Öğrencinin adı soyadı', audience: 'students' },
  ogrenciNo: { label: 'Öğrenci numarası', audience: 'students' },
  danismanAdi: { label: 'Danışmanın adı', audience: 'all' },
  bolum: { label: 'Bölüm adı', audience: 'all' },
  donem: { label: 'Akademik dönem', audience: 'all' },
  formBaglantisi: { label: 'Bilgi Formu bağlantısı', audience: 'students' },
};
const TOKEN = /\{\{\s*([^{}]*?)\s*\}\}/g;

const KVKK_FOOTER = ''; // Adım 58: kaldırıldı

// Metindeki değişkenler: bilinmeyen ya da kitleye uymayan değişken 400
function check(text, audience = 'students', where = 'Metin') {
  const used = new Set();
  for (const [, name] of String(text).matchAll(TOKEN)) {
    const v = VARIABLES[name];
    if (!v) throw new AppError(`${where}: bilinmeyen değişken {{${name}}}. Kullanılabilenler: ${Object.keys(VARIABLES).map((k) => `{{${k}}}`).join(', ')}`, 400);
    if (audience === 'advisors' && v.audience === 'students') throw new AppError(`${where}: {{${name}}} danışmanlara giden iletide kullanılamaz`, 400);
    used.add(name);
  }
  return [...used];
}

const oneLine = (s) => String(s).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 200);
const fill = (text, values) => String(text).replace(TOKEN, (_m, name) => String(values[name] ?? ''));

// values: değişken değerleri; note: o alıcıya özel not (ör. "Form için yanıma gel")
function render({ subject, body }, values, note = '') {
  const parts = [fill(body, values).trim()];
  if (note && note.trim()) parts.push(`Not: ${note.trim()}`);
  return { subject: oneLine(fill(subject, values)), text: parts.join('\n\n') };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toHtml = (text) => `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap">${escapeHtml(text)}</div>`;

// Adım 59: birden çok alıcıya tek iletide (Zimbra, Gizli alıcı) kişiye özel değişkenler herkese aynı olamaz
const PERSONAL = ['ogrenciAdi', 'ogrenciNo'];

// Adım 60: çok alıcıda kişiye özel değişkenler genel ifadeye çevrilir (engellenmez):
// {{ogrenciAdi}} → "öğrencimiz", {{ogrenciNo}} (ve çevresindeki parantez) → çıkarılır; danışmanlara giden iletide
// {{danismanAdi}} → "hocam". Gönderenin adı (danismanAdi, öğrencilere) çağıran tarafından değer olarak verilir.
function generic(text, audience = 'students') {
  let t = String(text)
    .replace(/\s*\(\s*\{\{\s*ogrenciNo\s*\}\}\s*\)/g, '')
    .replace(/\{\{\s*ogrenciNo\s*\}\}/g, '')
    .replace(/\{\{\s*ogrenciAdi\s*\}\}/g, 'öğrencimiz');
  if (audience === 'advisors') t = t.replace(/\{\{\s*danismanAdi\s*\}\}/g, 'hocam');
  return t;
}

// Hazır şablonlar (Q8.5)
const DEFAULTS = [
  { key: 'bilgi_formu_hatirlatma', name: 'Bilgi Formu Hatırlatma', audience: 'students', subject: 'Öğrenci Bilgi Formunuz eksik',
    body: 'Sayın {{ogrenciAdi}},\n\nÖDO\'daki Öğrenci Bilgi Formunuz henüz tamamlanmamış görünüyor. Danışmanlık hizmetinin sağlıklı yürütülebilmesi için formu en kısa sürede tamamlamanızı rica ederim.\n\nForm: {{formBaglantisi}}\n\nSaygılarımla,\n{{danismanAdi}}\n{{bolum}}' },
  { key: 'genel_duyuru', name: 'Genel Duyuru', audience: 'students', subject: '{{bolum}} – Duyuru',
    body: 'Sayın {{ogrenciAdi}},\n\n[Duyuru metni]\n\nSaygılarımla,\n{{danismanAdi}}\n{{bolum}}' },
  { key: 'gorusme_daveti', name: 'Görüşme Daveti', audience: 'students', subject: 'Danışmanlık görüşmesi daveti',
    body: 'Sayın {{ogrenciAdi}},\n\n{{donem}} dönemi danışmanlık görüşmesi için sizi davet ediyorum. ÖDO üzerinden uygun bir saat seçerek randevu talep edebilirsiniz.\n\nSaygılarımla,\n{{danismanAdi}}' },
  { key: 'belge_talebi', name: 'Belge Talebi', audience: 'students', subject: 'Belge talebi',
    body: 'Sayın {{ogrenciAdi}} ({{ogrenciNo}}),\n\nDanışmanlık işlemleriniz için [belge adı] belgesini ÖDO üzerinden iletmenizi rica ederim.\n\nSaygılarımla,\n{{danismanAdi}}' },
  { key: 'danisman_duyurusu', name: 'Danışmanlara Duyuru', audience: 'advisors', subject: '{{bolum}} – Danışmanlara duyuru',
    body: 'Sayın {{danismanAdi}},\n\n[Duyuru metni]\n\n{{bolum}} Bölüm Başkanlığı' },
];

module.exports = { VARIABLES, DEFAULTS, KVKK_FOOTER, PERSONAL, generic, check, render, fill, toHtml, oneLine };
