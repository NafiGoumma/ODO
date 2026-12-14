const AppError = require('../utils/AppError');

// Yönetici yalnızca bölüm başkanıdır: yetki alanı TEK bölümdür. Bölümü olmayan bir yönetici oturumu oluşamaz;
// yine de olursa süzgeç boş kalıp herkesi açmasın diye istek reddedilir.
function scopeFilter(admin) {
  if (!admin.department) throw new AppError('Bu işlem için yetkiniz yok', 403);
  return { department: admin.department._id || admin.department };
}

const sameId = (a, b) => Boolean(a && b) && String(a._id || a) === String(b._id || b);

// Hedef kullanıcı yöneticinin bölümünde mi?
const inScope = (admin, target) => target.role !== 'admin' && sameId(admin.department, target.department);

function assertInScope(admin, target, message = 'Kullanıcı bulunamadı') {
  if (!target || !inScope(admin, target)) throw new AppError(message, 404);
}

module.exports = { scopeFilter, inScope, assertInScope, sameId };
