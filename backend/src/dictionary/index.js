// Tüm kod → Türkçe etiket sözlükleri. GET /api/meta/dictionary ile arayüze verilir.
const org = require('./org');
const { PROFILE } = require('./profile');
const ADVISING = require('./advising');

module.exports = {
  org: {
    unitTypes: org.UNIT_TYPES,
    topLevel: org.TOP_LEVEL,
    allowedChildren: org.ALLOWED_CHILDREN,
    leaderRoles: org.LEADER_ROLES,
    leaderRolesByType: org.LEADER_ROLES_BY_TYPE,
  },
  profile: PROFILE,
  advising: ADVISING,
  scholarship: require('./scholarship'),
  infoForm: require('./infoForm').dictionary,
  students: (({ graduationSource, ...labels }) => labels)(require('./students')),
  academic: { enrollmentStatus: { active: 'Aktif', leave: 'İzinli', graduated: 'Mezun', withdrawn: 'Ayrıldı', suspended: 'Uzaklaştırma', graduating: 'Mezuniyet Aşamasında', passive: 'Pasif', frozen: 'Kayıt Dondurmuş', other: 'Bilinmiyor' } },
  lifecycle: require('../models/User').LIFECYCLE,
  degreeLevels: org.DEGREE_LEVELS,
};
