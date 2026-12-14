// Denetim kaydı yazıcı. Kayıt başarısız olsa bile asıl işlem bozulmaz; hata sunucu günlüğüne düşer.
const AuditLog = require('../models/AuditLog');

// meta içinde izin verilen anahtarlar: kimlik, sayı, kod ve alan ADLARI (değerleri değil)
const SAFE_META = new Set(['fields', 'status', 'from', 'to', 'role', 'previousRole', 'campaignId', 'grantType', 'count', 'mode', 'scopeUnitId', 'advisorId', 'previousAdvisorId', 'reason', 'format', 'rows', 'kind', 'permanent', 'before', 'after']);
// before/after: yalnızca genel ayar değişikliklerinde (ör. üniversite adresi); gizli değerler maskelenmiş olarak gelir
const clean = (meta = {}) => Object.fromEntries(Object.entries(meta).filter(([k, v]) => SAFE_META.has(k) && v !== undefined));

// Aynı kişinin aynı profili art arda görüntülemesi (sayfa yenileme, geliştirme modunda çift istek) 30 sn içinde tek kayıt sayılır
const VIEW_DEDUP_MS = 30 * 1000;

async function audit(req, action, targetType, targetId, meta) {
  try {
    if (['profile.view', 'roster.view'].includes(action) && (await AuditLog.exists({ action, actor: req.user?._id, targetId, at: require('mongoose').trusted({ $gte: new Date(Date.now() - VIEW_DEDUP_MS) }) }))) return;
    await AuditLog.create({
      actor: req.user?._id,
      actorRole: req.user?.role,
      action,
      targetType,
      targetId,
      ip: req.ip,
      meta: clean(meta),
    });
  } catch (e) {
    console.error('Denetim kaydı yazılamadı:', e.message);
  }
}


module.exports = { audit };
