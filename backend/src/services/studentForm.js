// Öğrenci Bilgi Formu (PDF): Teknoloji Fakültesi'nin resmî "TF-ÖİŞL-13 Öğrenci Bilgi Formu" ile aynı düzen.
// Tek öğrenci ya da birden çok öğrenci; her öğrencinin formu yeni sayfada başlar.
// 03.12.2026 kararı: formun BÜTÜN kutuları doldurulur. Cevaplar öğrencinin Bilgi Formu'ndan, uyruk ve GANO üniversite
// sisteminden, fotoğraf öğrencinin profilinden gelir; sağlık, engel, şehit/gazi ve yetiştirme yurdu cevapları da basılır
// (dosyayı yalnızca öğrencinin danışmanı alabilir; her görüntüleme ve yazdırma denetim kaydındadır). Yalnızca İMZA elle atılır.
const { PdfDocument, A4 } = require('../utils/pdf');
const LOGO = require('../assets/selcuk-logo.json');
const F = require('../dictionary/infoForm');
const { ALL_INCOME_BANDS, incomeBandLabel } = require('../config/scholarship');

const X0 = 42;
const X1 = A4.width - 42;
const W = X1 - X0;
const LCW = 220; // sol sütun (etiket) genişliği
const RH = 17.5; // standart satır yüksekliği
const BOTTOM = A4.height - 46;
const INK = [0, 0, 0];
const GRAY = [110, 110, 110];
const LINE = 0.9;
const FORM_NO = { code: 'TF-ÖİŞL-13', revised: '03.08.2026' };

const opt = (key, code) => (code ? F.OPTIONS[key]?.[code] || '' : '');
const join = (list, sep = ' · ') => list.filter(Boolean).join(sep);
const date = (d) => (d ? new Date(d).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const tl = (n) => (n === undefined || n === null || n === '' ? '' : Number(n).toLocaleString('tr-TR'));

function layout(doc, s, createdAt, total) {
  const complete = s.form === 'complete';
  const f = s.profile?.form || {};
  const p = f.personal || {};
  const fam = f.family || {};
  const h = f.housing || {};
  const m = f.financial || {};
  const sib = fam.siblings || {};
  const band = ALL_INCOME_BANDS.find((b) => b.code === m.incomeBand);
  let page = 0;
  let y = 0;

  /* ── çizim araçları ── */
  const T = (x, base, str, o = {}) => doc.text(x, base, str, { size: 9.5, color: INK, ...o });
  const cell = (x, top, w, hgt) => doc.rect(x, top, w, hgt, { stroke: INK, lineWidth: LINE });
  // Sığmayan yazı önce küçültülür, sonra kısaltılır
  const fit = (str, maxW, size, bold = false) => {
    let z = size;
    while (z > 6.5 && doc.width(str, z, bold) > maxW) z -= 0.25;
    let t = String(str);
    if (doc.width(t, z, bold) > maxW) {
      while (t.length > 1 && doc.width(`${t}.`, z, bold) > maxW) t = t.slice(0, -1);
      t = `${t}.`;
    }
    return [t, z];
  };
  const centered = (top, hgt, size) => top + hgt / 2 + size * 0.33;
  const text = (x, top, hgt, str, maxW, o = {}) => {
    if (!str) return;
    const [t, z] = fit(str, maxW, o.size || 9.5, o.bold);
    T(x, centered(top, hgt, z), t, { ...o, size: z });
  };
  const dots = (width, size = 9.5) => '.'.repeat(Math.max(3, Math.floor(width / doc.width('.', size))));
  const box = (x, base, on, size = 9.5) => {
    const d = size * 0.78;
    const top = base - d + 0.6;
    doc.rect(x, top, d, d, { stroke: INK, lineWidth: 0.8 });
    if (on) {
      doc.line(x + 1.2, top + 1.2, x + d - 1.2, top + d - 1.2, { color: INK, lineWidth: 1.1 });
      doc.line(x + d - 1.2, top + 1.2, x + 1.2, top + d - 1.2, { color: INK, lineWidth: 1.1 });
    }
    return d;
  };
  // İşaret kutusu + yazı; yazının bittiği x konumunu döner
  const choice = (x, base, str, on, size = 9.5) => {
    const d = box(x, base, on, size);
    T(x + d + 4, base, str, { size });
    return x + d + 4 + doc.width(str, size);
  };
  const labelBox = (top, hgt, str, w = LCW) => {
    const lines = doc.wrap(str, w - 8, 9.5);
    const first = top + (hgt - lines.length * 11.5) / 2 + 9;
    lines.forEach((line, i) => T(X0 + 4, first + i * 11.5, line));
  };

  /* ── sayfa başlığı: logo, kurum adı, doküman bilgileri ── */
  const startPage = () => {
    doc.addPage();
    page++;
    if (!complete) doc.watermark('EKSİK FORM');
    const top = 34;
    const hgt = 64;
    cell(X0, top, 62, hgt);
    doc.image(X0 + 4, top + 5, 54, 54, LOGO);
    cell(X0 + 62, top, 248, hgt);
    ['T.C.', 'SELÇUK ÜNİVERSİTESİ', 'TEKNOLOJİ FAKÜLTESİ DEKANLIĞI'].forEach((line, i) => {
      T(X0 + 62 + (248 - doc.width(line, 11, true)) / 2, top + 19 + i * 14.5, line, { size: 11, bold: true });
    });
    cell(X0 + 310, top, W - 310, hgt);
    [['Doküman No', FORM_NO.code], ['Revizyon Tarihi', FORM_NO.revised], ['Sayfa No', `${page} / ${total}`]].forEach(([k, v], i) => {
      const ry = top + 5 + i * 16;
      cell(X0 + 314, ry, 88, 16);
      cell(X0 + 402, ry, W - 316 - 88 + 0, 16);
      text(X0 + 317, ry, 16, k, 82, { size: 9 });
      text(X0 + 405, ry, 16, v, W - 316 - 88 - 6, { size: 9 });
    });
    y = top + hgt + 20;
    T(X0 + 2, y, 'ÖĞRENCİ BİLGİ FORMU', { size: 11.5, bold: true });
    T(X0 + 4 + doc.width('ÖĞRENCİ BİLGİ FORMU', 11.5, true), y, `   TARİH: ${date(f.submittedAt) || createdAt}`, { size: 11 });
    y += 10;
    // Her sayfada öğrenci adı ve numarası: toplu baskıda sayfalar karışsa da kime ait olduğu bellidir
    doc.text(X0, A4.height - 24, `${s.name} · ${s.studentNo || '—'}`, { size: 7.5, color: GRAY });
    const stamp = `ÖDO · Oluşturulma: ${createdAt}`;
    doc.text(X1 - doc.width(stamp, 7.5), A4.height - 24, stamp, { size: 7.5, color: GRAY });
    // KVKK (Faz 4): her sayfada kişisel veri uyarısı
    const kvkk = 'Kişisel veri içerir (KVKK). Yalnızca danışmanlık görevi için kullanın; paylaşmayın, işiniz bitince imha edin.';
    doc.text(X0 + (W - doc.width(kvkk, 7)) / 2, A4.height - 14, kvkk, { size: 7, color: GRAY });
    if (s.shared === false && page === 1) {
      doc.rect(X0, y, W, 20, { fill: [254, 242, 242], stroke: [252, 165, 165] });
      T(X0 + 8, y + 13.5, 'Öğrenci, Bilgi Formu cevaplarının paylaşılmasına açık rıza vermedi: form cevapları gösterilmez.', { size: 8.5, bold: true, color: [153, 27, 27] });
      y += 28;
    } else if (!complete && page === 1) {
      doc.rect(X0, y, W, 20, { fill: [254, 242, 242], stroke: [252, 165, 165] });
      T(X0 + 8, y + 13.5, 'Bu form eksiktir: yalnızca öğrencinin şimdiye kadar girdiği bilgileri gösterir.', { size: 8.5, bold: true, color: [153, 27, 27] });
      y += 28;
    }
  };
  const need = (hgt) => { if (y + hgt > BOTTOM) startPage(); };

  startPage();

  /* ── 1. tablo: kimlik ve öğrenim, sağda fotoğraf kutusu ── */
  need(RH * 5 + 4);
  const educationType = p.educationType || (/İkinci/.test(s.educationTypeLabel || '') ? 'second' : s.educationTypeLabel ? 'normal' : '');
  const top = y;
  const RL = LCW; // sağ etiket başlangıcı
  const rightLabel = 96;
  const rightValue = 125;
  [
    ['ADI SOYADI', s.name, 'T.C. KİMLİK NO', p.tcNo],
    ['ÖĞRENCİ NO', s.studentNo, 'KAN GRUBU', opt('bloodType', p.bloodType)],
    ['BÖLÜMÜ', s.department, 'ÖĞRETİM TÜRÜ', 'type'],
    ['CEP TEL NO', p.phone, 'E-POSTA', p.email || s.email],
    ['DOĞUM YERİ/ TARİHİ', join([p.birthPlace, date(p.birthDate)], ' / '), 'UYRUĞU', s.nationality],
  ].forEach(([l1, v1, l2, v2], i) => {
    const ry = top + i * RH;
    cell(X0, ry, LCW, RH);
    text(X0 + 4, ry, RH, l1, 98);
    text(X0 + 106, ry, RH, v1, LCW - 110);
    cell(X0 + RL, ry, rightLabel, RH);
    text(X0 + RL + 4, ry, RH, l2, rightLabel - 6);
    cell(X0 + RL + rightLabel, ry, rightValue, RH);
    if (v2 === 'type') {
      const base = centered(ry, RH, 9.5);
      choice(X0 + RL + rightLabel + 6, base, 'N.Ö.', educationType === 'normal');
      choice(X0 + RL + rightLabel + 62, base, 'İ.Ö.', educationType === 'second');
    } else text(X0 + RL + rightLabel + 4, ry, RH, v2, rightValue - 8);
  });
  const photoX = X0 + RL + rightLabel + rightValue;
  cell(photoX, top, X1 - photoX, RH * 5);
  if (s.photo) {
    // Fotoğraf kutuya oranı bozulmadan sığdırılır
    const bw = X1 - photoX - 6;
    const bh = RH * 5 - 6;
    const k = Math.min(bw / s.photo.width, bh / s.photo.height);
    doc.image(photoX + 3 + (bw - s.photo.width * k) / 2, top + 3 + (bh - s.photo.height * k) / 2, s.photo.width * k, s.photo.height * k, s.photo);
  } else T(photoX + (X1 - photoX - doc.width('FOTO', 9.5)) / 2, centered(top, RH, 9.5), 'FOTO');
  y = top + RH * 5;

  /* ── 2. tablo: adres, ev, engel, GANO ── */
  const VX = X0 + LCW;
  const VW = W - LCW;
  const row = (hgt, label, draw) => {
    need(hgt + 2);
    cell(X0, y, LCW, hgt);
    labelBox(y, hgt, label);
    cell(VX, y, VW, hgt);
    if (draw) draw(VX, y, VW, hgt);
    y += hgt;
  };
  const stay = h.student;
  row(58, 'ADRESİ', (x, top2, w) => {
    const base = top2 + 13;
    let cx = choice(x + 4, base, 'EV', ['family_home', 'rented'].includes(stay));
    cx = choice(cx + 14, base, 'KYK YURDU', stay === 'kyk');
    cx = choice(cx + 14, base, 'ÖZEL YURT', stay === 'private_dorm');
    cx = choice(cx + 14, base, 'DİĞER:', ['relatives', 'other'].includes(stay));
    if (['relatives', 'other'].includes(stay)) T(cx + 3, base, opt('studentHousing', stay));
    else T(cx + 3, base, dots(x + w - cx - 10));
    const lines = doc.wrap(p.address || '', w - 10, 9.5).filter(Boolean).slice(0, 3);
    if (lines.length) lines.forEach((line, i) => T(x + 5, base + 15 + i * 12, line));
    else [0, 1].forEach((i) => T(x + 5, base + 15 + i * 13, dots(w - 12)));
  });
  row(30, 'AİLENİZİN HALEN OTURMAKTA OLDUĞU EV ADRESİ VE TELEFON NUMARASI', (x, top2, w) => {
    const lines = doc.wrap(fam.address || '', w - 10, 9.5).filter(Boolean).slice(0, 1);
    if (lines.length) T(x + 5, top2 + 12, lines[0]);
    if (fam.homePhone) T(x + 5, top2 + 25, `Tel: ${fam.homePhone}`);
  });
  row(RH, 'ÖNCEKİ MEZUN OLDUĞU OKUL', (x, top2, w) => text(x + 5, top2, RH, p.previousSchool, w - 10));
  const disabled = p.disability && p.disability !== 'none';
  row(30, 'ENGEL DURUMU', (x, top2, w) => {
    choice(x + 4, top2 + 12, 'YOK', p.disability === 'none');
    const rate = disabled && p.disabilityRate ? ` ${p.disabilityRate} ` : '.'.repeat(9);
    const kind = disabled && p.disabilityType ? `${p.disabilityType}${p.disability === 'with_report' ? ' (raporlu)' : ' (raporsuz)'}` : '.'.repeat(24);
    const [phrase, size] = fit(`% ${rate}  ORANINDA ${kind}`, w - 118 - 20, 9.5);
    choice(x + 90, top2 + 12, phrase, Boolean(disabled), size);
    T(x + 4, top2 + 25, 'ENGELLİYİM.');
  });
  row(30, 'KRONİK HASTALIK DURUMU', (x, top2, w) => {
    choice(x + 4, top2 + 12, 'YOK', p.health === false);
    choice(x + 90, top2 + 12, 'VAR:', p.health === true);
    if (p.health === true && p.healthDetail) text(x + 130, top2 + 2, 14, p.healthDetail, w - 136);
    else T(x + 124, top2 + 12, dots(w - 132));
  });
  const special = f.special || {};
  for (const [label, answer] of [['ŞEHİT VEYA GAZİ ÇOCUĞU MUSUNUZ?', special.martyrVeteran], ['YETİŞTİRME YURDUNDA KALDINIZ MI?', special.stateCare]]) {
    row(RH, label, (x, top2) => {
      const base = centered(top2, RH, 9.5);
      choice(x + 4, base, 'EVET', answer === true);
      choice(x + 118, base, 'HAYIR', answer === false);
    });
  }
  row(30, 'GENEL AKADEMİK NOT ORTALAMASI (GANO)', (x, top2) => {
    T(x + 5, centered(top2, 30, 10), typeof s.gpa === 'number' ? s.gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2 }) : '—', { size: 10 });
  });

  /* ── Anne / Baba tabloları ── */
  const parentTable = (title, x = {}) => {
    need(RH * 6 + 6);
    y += 10;
    const c = [X0, X0 + 46, X0 + 158, X0 + 286, X0 + 390, X1]; // sütun sınırları
    const rh = 16.5;
    const t0 = y;
    cell(c[0], t0, c[1] - c[0], rh * 6);
    T(c[0] + 3, centered(t0, rh, 9.5), title);
    const merged = (i, label, value) => {
      const ry = t0 + i * rh;
      cell(c[1], ry, c[2] - c[1], rh);
      text(c[1] + 3, ry, rh, label, c[2] - c[1] - 5, { size: 9 });
      cell(c[2], ry, c[5] - c[2], rh);
      text(c[2] + 4, ry, rh, value, c[5] - c[2] - 8);
    };
    const split = (i, l1, v1, l2, v2) => {
      const ry = t0 + i * rh;
      cell(c[1], ry, c[2] - c[1], rh);
      text(c[1] + 3, ry, rh, l1, c[2] - c[1] - 5, { size: 9 });
      cell(c[2], ry, c[3] - c[2], rh);
      text(c[2] + 4, ry, rh, v1, c[3] - c[2] - 8);
      cell(c[3], ry, c[4] - c[3], rh);
      text(c[3] + 3, ry, rh, l2, c[4] - c[3] - 5, { size: 9 });
      cell(c[4], ry, c[5] - c[4], rh);
      if (v2 && v2.cover !== undefined) {
        const base = centered(ry, rh, 9.5);
        choice(c[4] + 8, base, 'VAR', v2.cover === true);
        choice(c[4] + 64, base, 'YOK', v2.cover === false);
      } else text(c[4] + 4, ry, rh, v2, c[5] - c[4] - 8);
    };
    // Vefat eden ebeveynin iletişim ve iş bilgisi sorulmaz: kutuya çizgi konur
    const gone2 = x.alive === false;
    const or = (v) => (gone2 ? '—' : v);
    merged(0, 'ADI SOYADI', x.name);
    merged(1, 'CEP TEL NO', or(x.phone));
    split(2, 'MESLEĞİ', x.occupation || (gone2 ? '—' : ''), 'SOSYAL GÜVENCE', gone2 ? '—' : { cover: x.insured });
    split(3, 'İŞ YERİNİN ADI', or(x.workplace), 'AYLIK GELİRİ (TL)', gone2 ? '—' : x.income === undefined ? '' : tl(x.income));
    merged(4, 'ÖĞRENİM DURUMU', opt('education', x.education));
    const ry = t0 + 5 * rh;
    cell(c[1], ry, c[2] - c[1], rh);
    text(c[1] + 3, ry, rh, 'HAYATTA OLMA DURUMU', c[2] - c[1] - 5, { size: 9 });
    cell(c[2], ry, c[5] - c[2], rh);
    const base = centered(ry, rh, 9.5);
    choice(c[2] + 4, base, 'SAĞ', x.alive === true);
    choice(c[2] + 130, base, `${x.alive === false && x.deathYear ? `   ${x.deathYear}   ` : '.'.repeat(18)} YILINDA VEFAT ETTİ.`, x.alive === false);
    y = t0 + rh * 6;
  };
  parentTable('ANNE', fam.mother);
  parentTable('BABA', fam.father);

  /* ── çerçevesiz bölüm: aile durumu, gelir, ev, mal varlığı, kardeş ── */
  const OX = X0 + 232;
  const line = (hgt, label, draw) => {
    need(hgt);
    if (label) {
      const lines = doc.wrap(label, OX - X0 - 14, 9.5);
      lines.forEach((l, i) => T(X0 + 8, y + 9 + i * 12, l));
    }
    if (draw) draw(OX, y + 9);
    y += hgt;
  };
  y += 12;
  const gone = fam.mother?.alive === false || fam.father?.alive === false;
  // Anne ya da baba hayatta değilse vefattan önceki durum işaretlenir
  const before = gone ? fam.preDeathSeparation : undefined;
  line(24, 'ANNE-BABA BİRLİKTE Mİ YAŞIYOR?', (x, base) => {
    let cx = choice(x, base, 'BİRLİKTE', !gone && fam.together === true);
    cx = choice(cx + 24, base, 'BOŞANMIŞ', before === 'divorced' || (fam.together === false && fam.separation === 'divorced'));
    cx = choice(cx + 24, base, 'AYRI', before === 'separated' || (fam.together === false && fam.separation === 'separated'));
    if (gone) T(x, base + 11, before === 'together' ? '(Vefattan önce birlikteydiler)' : before ? '(Vefattan önceki durum)' : '(Anne veya baba vefat ettiği için)', { size: 8 });
    else if (fam.together === false && fam.separation === 'other') T(cx + 12, base, '(Diğer)', { size: 8 });
  });
  const social = f.social || {};
  const has2 = (x) => Boolean(x?.disability && x.disability !== 'none');
  const momD = has2(fam.mother);
  const dadD = has2(fam.father);
  const sibD = social.disabledSibling === true;
  line(24, 'AİLEDE ENGELLİ BİREY VAR MI?', (x, base) => {
    let cx = choice(x, base, 'YOK', !momD && !dadD && !sibD && social.disabledMember === false);
    cx = choice(cx + 24, base, 'ANNE', momD);
    cx = choice(cx + 24, base, 'BABA', dadD);
    cx = choice(cx + 24, base, 'KARDEŞ:', sibD);
    // Evde engelli birey bildirilmiş ama anne, baba ya da kardeş değilse
    if (social.disabledMember === true && !momD && !dadD && !sibD) T(cx + 10, base, '(Diğer birey)', { size: 8 });
  });
  line(38, 'AİLENİZİN ORTALAMA AYLIK GELİRİ', (x, base) => {
    T(x, base, band ? incomeBandLabel(band) : dots(W - 232 - 8));
    T(X0 + 8, base + 15, '(Maaş/ücret, kira, yan gelir, vb.)');
  });
  const houses = [['KENDİ EVİ', 'owned'], ['LOJMAN, KİRA ÖDEMEDEN OTURULAN YAKININ EVİ', 'lodging'], ['KREDİ ÖDEMELİ KENDİ EVİ', 'mortgage'], ['KİRA', 'rented'], ...(h.family === 'other' ? [['DİĞER', 'other']] : [])];
  line(houses.length * 15 + 8, 'AİLENİZİN OTURDUĞU EV', (x, base) => {
    houses.forEach(([name, code], i) => choice(x, base + i * 15, name, Boolean(code) && h.family === code));
  });
  const assets = fam.assets || [];
  line(40, 'AİLENİZİN SAHİP OLDUĞU (HİSSELİ YA DA BÜTÜN) İŞARETLEYİNİZ', (x, base) => {
    let cx = choice(x, base, 'YAZLIK EV', assets.includes('summer_house'));
    cx = choice(cx + 20, base, 'DÜKKÂN', assets.includes('shop'));
    choice(cx + 20, base, 'KİRA GETİREN EV', assets.includes('rental_house'));
    cx = choice(x, base + 15, 'ARABA', assets.includes('car'));
    if (assets.includes('none')) T(cx + 20, base + 15, '(Hiçbiri yok)', { size: 8.5 });
  });
  need(5 * 15 + 16);
  const count = (v) => (sib.total === undefined ? '' : v || 0);
  const away = sib.universityOutside || 0;
  const sibRows = [
    ['Okul Öncesi, İlköğretim ve Ortaokulda Okuyan Kardeş Sayısı', count(sib.primary)],
    ['Lise ve Açık Öğretimde Okuyan Kardeş Sayısı', count(sib.highSchool)],
    ['Üniversite (Kent İçi) Okuyan Kardeş Sayısı', count(Math.max(0, (sib.university || 0) - away))],
    ['Üniversite (Kent Dışı) Okuyan Kardeş Sayısı', count(away)],
    ['Toplam Kardeş Sayısı', sib.total],
  ];
  const sy = y;
  T(X0 + 8, sy + 10, 'KARDEŞ SAYISI');
  const bx = X1 - 44;
  sibRows.forEach(([name, value], i) => {
    const base = sy + 10 + i * 15;
    T(bx - 8 - doc.width(name, 9, false), base, name, { size: 9 });
    cell(bx, base - 10, 44, 14);
    if (value !== undefined && value !== '') T(bx + 22 - doc.width(String(value), 9.5) / 2, base + 0.5, String(value));
  });
  y = sy + 5 * 15 + 14;

  /* ── burs, kredi, çalışma ── */
  // Birden çok burs olabilir: karşılıksız burslar "BURS", geri ödemeli olanlar "ÖĞRENİM KREDİSİ" satırına toplanır
  const rows = m.scholarships || [];
  const sum = (list) => list.reduce((n, r) => n + (r.amount || 0), 0);
  const grants = rows.filter((r) => r.type !== 'loan');
  const loans = rows.filter((r) => r.type === 'loan');
  const hasGrant = m.hasScholarship === true && grants.length > 0;
  const hasLoan = m.hasScholarship === true && loans.length > 0;
  const yesNo = (label, on, off, amount) => {
    need(30);
    y += 6;
    T(X0 + 8, y + 9, label);
    const x = X0 + 232;
    choice(x, y + 9, 'EVET', on);
    T(x + 100, y + 9, 'miktarı');
    T(x, y + 21, 'belirtiniz:');
    const dotsX = x + doc.width('belirtiniz:', 9.5) + 3;
    const shown = amount ? `${tl(amount)}` : '';
    if (shown) T(dotsX + 2, y + 21, shown, { bold: true });
    const used = shown ? doc.width(shown, 9.5, true) + 6 : 0;
    T(dotsX + used, y + 21, dots(150 - used));
    T(dotsX + 152, y + 21, 'TL');
    choice(X1 - 74, y + 9, 'HAYIR', off);
    y += 26;
  };
  yesNo('BURS ALIYOR MUSUNUZ?', hasGrant, m.hasScholarship === false || (hasLoan && !hasGrant), hasGrant ? sum(grants) : '');
  yesNo('ÖĞRENİM KREDİSİ ALIYOR MUSUNUZ?', hasLoan, m.hasScholarship === false || (hasGrant && !hasLoan), hasLoan ? sum(loans) : '');
  yesNo('ÇALIŞIYOR MUSUNUZ?', m.works === true, m.works === false, m.works ? m.studentIncome : '');

  /* ── beyan ve imza ── */
  need(60);
  y += 16;
  T(X0 + 8, y, 'Yukarıda yer alan bilgilerin tarafımdan doğru ve eksiksiz olarak doldurulduğunu beyan ederim.', { size: 10 });
  y += 34;
  T(X1 - 160, y, 'İMZA', { size: 9 });
  doc.line(X1 - 130, y + 1, X1, y + 1, { color: INK, lineWidth: 0.7 });
  return page;
}

// students: myStudentsService.details() çıktısı
function studentForms(students) {
  const createdAt = date(new Date());
  const doc = new PdfDocument({ family: 'serif', title: students.length === 1 ? `Öğrenci Bilgi Formu - ${students[0].name}` : 'Öğrenci Bilgi Formları' });
  students.forEach((s) => {
    // Önce ölçüm: sayfa sayısı bilinmeden "1 / 2" yazılamaz
    const pages = layout(new PdfDocument({ family: 'serif' }), s, createdAt, 0);
    layout(doc, s, createdAt, pages);
  });
  return doc.toBuffer();
}

module.exports = { studentForms };
