// /api/admin — yalnızca yönetici. Hesap açma, düzenleme ve silme uçları yoktur.
const router = require('express').Router();
const c = require('../controllers/adminController');
const { protect, adminOnly } = require('../middlewares/auth');

router.use(protect, adminOnly);

router.get('/home', c.home);
router.use('/directory', require('./adminStudents.routes'));
router.use('/advisor-directory', require('./adminAdvisors.routes'));
router.use('/university', require('./adminUniversity.routes'));
router.use('/settings', require('./adminSettings.routes'));
router.use('/reports', require('./adminReports.routes'));
router.use('/operations', require('./adminOperations.routes'));
router.use('/consents', require('./adminConsents.routes'));
router.use('/office-hours', require('./adminOfficeHours.routes'));
router.use('/mail', require('./mail.routes'));
router.use('/document-categories', require('./documents.routes').admin);
router.use('/terms', require('./adminTerms.routes'));
router.use('/graduates', require('./adminGraduates.routes'));
router.use('/meetings', require('./adminMeetings.routes'));

module.exports = router;
