// İstek doğrulama katmanı (zod). Yeni uç noktalar girdilerini burada tanımlı şemalarla doğrular.
//   router.get('/x', validate(schema, 'query'), handler)  →  handler içinde req.valid.query
const { z } = require('zod');
const AppError = require('../utils/AppError');

// Türkçe ve kısa hata mesajları (iç ayrıntı sızdırmadan)
z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case 'unrecognized_keys':
      return { message: `izin verilmeyen alan: ${issue.keys.join(', ')}` };
    case 'invalid_type':
      return { message: issue.received === 'undefined' ? 'zorunlu alan' : 'geçersiz tür' };
    case 'invalid_enum_value':
      return { message: 'izin verilen değerlerden biri olmalı' };
    case 'too_big':
      return { message: issue.type === 'string' ? `en fazla ${issue.maximum} karakter` : issue.type === 'array' ? `en fazla ${issue.maximum} öğe` : `en fazla ${issue.maximum}` };
    case 'too_small':
      return { message: issue.type === 'string' ? `en az ${issue.minimum} karakter` : issue.type === 'array' ? `en az ${issue.minimum} öğe` : `en az ${issue.minimum}` };
    case 'invalid_string':
      return { message: 'geçersiz biçim' };
    case 'invalid_date':
      return { message: 'geçersiz tarih' };
    default:
      return { message: ctx.defaultError && issue.code === 'custom' ? ctx.defaultError : 'geçersiz değer' };
  }
});

// Sık kullanılan parçalar
const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'geçersiz kimlik');
const intString = (min, max) => z.coerce.number().int().min(min).max(max);

function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const issue = result.error.issues[0];
      const where = issue.path.length ? issue.path.join('.') : source;
      return next(new AppError(`Geçersiz istek (${where}): ${issue.message}`, 400));
    }
    // Express 5'te req.query salt okunur olduğundan doğrulanmış veri ayrı tutulur.
    req.valid = { ...(req.valid || {}), [source]: result.data };
    next();
  };
}

module.exports = { z, validate, objectId, intString };
