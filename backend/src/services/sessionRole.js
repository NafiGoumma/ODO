// Oturum rolü. Yönetici yalnızca BÖLÜM BAŞKANIDIR ve ayrı bir hesabı yoktur: üniversite sisteminin bölüm başkanı olarak
// bildirdiği personel (danışman hesabı, headOfDepartment) aynı hesapla "Yönetici" olarak da oturum açabilir ve yalnızca
// kendi bölümünü görür. Üniversite ve fakülte yöneticiliği yoktur (03.12.2026 kararı). 04.12.2026: bir bölüme bağlanmış
// "admin" rollü hesap yalnızca o bölümün yöneticisi olarak girer; bölümü olmayan eski hesaplar oturum açamaz.
const AppError = require('../utils/AppError');
const Department = require('../models/Department');

const isHead = (user) => user.role === 'danisman' && Boolean(user.headOfDepartment);

// as: oturum açarken seçilen rol. Yönetici oturumunda rol ve bölüm yalnızca BELLEKTE değiştirilir, kayda yazılmaz.
async function sessionUser(user, as) {
  if (user.role === 'admin') {
    if (!user.department) throw new AppError('Üniversite ve fakülte yöneticiliği kaldırıldı. Bu hesapla oturum açılamaz.', 401);
    user.$locals.assignment = { role: 'department_head', label: 'Bölüm Yöneticisi' };
    return user;
  }
  // Bölüm başkanı iki panel arasında tek düğmeyle geçebilir (Faz 3): her iki oturumda da işaretlenir
  if (isHead(user)) user.$locals.canSwitch = true;
  if (as !== 'admin') return user;
  const department = isHead(user) ? await Department.findById(user.headOfDepartment?._id || user.headOfDepartment).select('faculty').lean() : null;
  if (!department) throw new AppError('Bu hesabın bölüm başkanlığı yok', 401);
  Object.assign(user, { role: 'admin', department: department._id, faculty: department.faculty });
  for (const path of ['role', 'department', 'faculty']) user.unmarkModified(path);
  user.$locals.assignment = { role: 'department_head', label: 'Bölüm Başkanı' };
  return user;
}

module.exports = { sessionUser, isHead };
