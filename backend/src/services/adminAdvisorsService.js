// Yönetici "Danışmanlar": danışman listesi, öğrenci sayıları ve danışman bilgileri. Salt okunur; hesap ya da atama
// işlemi yapılmaz. Her sorgu yöneticinin yetki alanıyla sınırlıdır.
const mongoose = require('mongoose');
const User = require('../models/User');
const { scopeFilter, assertInScope } = require('../policies/scope');
const { statusOf } = require('./adminStudentsService');
const { tokens } = require('../utils/fold');

const T = mongoose.trusted;
const PAGE = 20;
const { LIFECYCLE } = User;

const withRefs = (query) => query.select('name email phone role faculty department isActive lifecycle').populate('department', 'name').populate('faculty', 'name').lean();

// Öğrenci sayısı, "Tüm Öğrenciler"de aynı danışman süzülünce görünen sayıdır
async function studentCounts(admin, ids) {
  const students = await User.find({ ...scopeFilter(admin), role: 'ogrenci', danisman: T({ $in: ids }) }).select('danisman').lean();
  const counts = new Map();
  for (const s of students) counts.set(String(s.danisman), (counts.get(String(s.danisman)) || 0) + 1);
  return counts;
}

async function list(admin, { q = '', page = 1 }) {
  const all = await withRefs(User.find({ ...scopeFilter(admin), role: 'danisman' }));
  // Ad ya da soyadın bir parçası; Türkçe harf farkı gözetilmez
  const words = tokens(q);
  const matched = all
    .filter((a) => { const names = tokens(a.name); return words.every((w) => names.some((n) => n.includes(w))); })
    .map((a) => ({ ...a, status: statusOf(a) }))
    .sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || a.name.localeCompare(b.name, 'tr'));
  const pages = Math.max(1, Math.ceil(matched.length / PAGE));
  const current = Math.min(page, pages);
  const shown = matched.slice((current - 1) * PAGE, current * PAGE);
  const counts = await studentCounts(admin, shown.map((a) => a._id));
  return {
    total: all.length,
    active: all.filter((a) => statusOf(a) === 'active').length,
    matched: matched.length,
    page: current,
    pages,
    limit: PAGE,
    advisors: shown.map((a) => ({
      _id: String(a._id), name: a.name, department: a.department?.name || '', faculty: a.faculty?.name || '',
      status: a.status, statusLabel: LIFECYCLE[a.status], studentCount: counts.get(String(a._id)) || 0,
    })),
  };
}

async function detail(admin, id) {
  const advisor = await withRefs(User.findOne({ _id: id, role: 'danisman' }));
  // Kapsam denetimi kimliklerle yapılır
  assertInScope(admin, advisor && { ...advisor, faculty: advisor.faculty?._id, department: advisor.department?._id }, 'Danışman bulunamadı');
  const status = statusOf(advisor);
  return {
    advisor: {
      _id: String(advisor._id), name: advisor.name, email: advisor.email, phone: advisor.phone || '',
      faculty: advisor.faculty?.name || '', department: advisor.department?.name || '', status, statusLabel: LIFECYCLE[status],
    },
    studentCount: (await studentCounts(admin, [advisor._id])).get(String(advisor._id)) || 0,
  };
}

module.exports = { list, detail };
