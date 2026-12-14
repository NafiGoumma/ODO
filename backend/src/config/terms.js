// Akademik dönem: Güz (Eylül–Ocak), Bahar (Şubat–Haziran), Yaz (Temmuz–Ağustos).
// Üniversitenin takvimi farklıysa ACADEMIC_TERM ortam değişkeniyle sabitlenebilir (örn. "2026-2027 Güz").
// Faz 10: tarih verilmeden çağrılınca panelde etkin olan dönem kullanılır (dönem geçişi elle erken yapılmış olabilir);
// tarih verilince o tarihin kurala göre dönemi döner.
let activeTerm = null;
const setActiveTerm = (name) => { activeTerm = name || null; };
function currentTerm(date) {
  if (process.env.ACADEMIC_TERM) return process.env.ACADEMIC_TERM;
  if (date === undefined && activeTerm) return activeTerm;
  if (date === undefined) date = new Date();
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date).split('-').map(Number);
  if (m >= 9) return `${y}-${y + 1} Güz`;
  if (m === 1) return `${y - 1}-${y} Güz`;
  if (m <= 6) return `${y - 1}-${y} Bahar`;
  return `${y - 1}-${y} Yaz`;
}

// Rapor dönemleri (başlangıç ve bitiş günü dâhil, "YYYY-AA-GG").
// Önceki dönem bir önceki Güz ya da Bahar yarıyılıdır; yaz dönemi "önceki dönem" sayılmaz.
function reportPeriods(now = new Date()) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now);
  const [, first, name] = /^(\d{4})-\d{4} (\S+)/.exec(currentTerm(new Date(`${ymd}T12:00:00`)));
  const y = Number(first);
  const period = (start, term, from, to) => ({ from, to, label: `${start}-${start + 1} ${term}` });
  const fall = (s) => period(s, 'Güz', `${s}-09-01`, `${s + 1}-01-31`);
  const spring = (s) => period(s, 'Bahar', `${s + 1}-02-01`, `${s + 1}-06-30`);
  const summer = (s) => period(s, 'Yaz', `${s + 1}-07-01`, `${s + 1}-08-31`);
  const current = name === 'Güz' ? fall(y) : name === 'Bahar' ? spring(y) : summer(y);
  const previous = name === 'Güz' ? spring(y - 1) : name === 'Bahar' ? fall(y) : spring(y);
  return { current, previous, year: period(y, 'Akademik Yılı', `${y}-09-01`, `${y + 1}-08-31`) };
}

module.exports = { currentTerm, reportPeriods, setActiveTerm };
