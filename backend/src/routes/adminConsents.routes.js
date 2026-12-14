// /api/admin/consents — bölüm başkanının KVKK onay durumu raporu (Faz 4): yalnızca kendi bölümü; sayılar ve
// Bilgi Formu paylaşımına açık rıza vermemiş (ya da henüz karar vermemiş) öğrencilerin listesi. Rıza metinleri ve
// kararların ayrıntısı gösterilmez. Oturum ve yönetici rolü admin.routes.js'te denetlenir.
const router = require('express').Router();
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const { scopeFilter } = require('../policies/scope');
const { audit } = require('../services/auditService');
const { CONSENTS, forAudience } = require('../config/consents');

const T = mongoose.trusted;
const MAX_LIST = 500;

router.get('/', asyncHandler(async (req, res) => {
  const students = await User.find({ role: 'ogrenci', isActive: T({ $ne: false }), ...scopeFilter(req.user) })
    .select('name studentNo consents danisman').populate('danisman', 'name').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  const types = forAudience('student');
  const counts = Object.fromEntries(types.map((t) => [t, { granted: 0, denied: 0, none: 0 }]));
  const without = [];
  for (const s of students) {
    for (const t of types) {
      const c = s.consents?.[t];
      counts[t][!c ? 'none' : c.granted ? 'granted' : 'denied']++;
    }
    const sharing = s.consents?.acik_riza_danismanlik;
    if (!sharing?.granted && without.length < MAX_LIST) {
      without.push({ _id: String(s._id), name: s.name, studentNo: s.studentNo || '', advisor: s.danisman?.name || '', state: sharing ? 'denied' : 'none' });
    }
  }
  await audit(req, 'consent.report', 'Department', scopeFilter(req.user).department, { count: students.length });
  res.json({
    total: students.length,
    types: types.map((t) => ({ type: t, title: CONSENTS[t].title, required: CONSENTS[t].required, ...counts[t] })),
    withoutSharing: without,
  });
}));

module.exports = router;
