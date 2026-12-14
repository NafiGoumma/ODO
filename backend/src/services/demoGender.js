// ÖRNEK veri: uydurma öğrenci adlarından cinsiyet (gerçek veride cinsiyet üniversite API'sinden gelir)
const FIRST_M = ['Ali', 'Can', 'Emre', 'Burak', 'Mert', 'Kaan', 'Oğuz', 'Yusuf', 'Ömer', 'Furkan', 'Berk', 'Eren', 'Hakan', 'Serkan', 'Tolga', 'Barış'];
const FIRST_F = ['Elif', 'Zeynep', 'Ayşe', 'Merve', 'Büşra', 'Esra', 'Ece', 'Selin', 'İrem', 'Gizem', 'Damla', 'Sude', 'Nisa', 'Özge', 'Şeyma', 'Dilara'];
const genderOf = (name) => {
  const first = String(name || '').split(' ')[0];
  return FIRST_F.includes(first) ? 'female' : FIRST_M.includes(first) ? 'male' : undefined;
};
module.exports = { FIRST_M, FIRST_F, genderOf };
