const AppError = require('./AppError');

const ID_RE = /^[a-f0-9]{24}$/i;

// Kimlik alanları yalnızca 24 haneli onaltılık metin olabilir (nesne/operatör değil).
exports.isId = (v) => typeof v === 'string' && ID_RE.test(v);

exports.assertId = (v, label = 'Kimlik') => {
  if (!exports.isId(v)) throw new AppError(`${label} geçersiz`, 400);
  return v;
};
