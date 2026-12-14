const router = require('express').Router();
const c = require('../controllers/danismanController');
const { protect, danismanOnly } = require('../middlewares/auth');

router.use(protect, danismanOnly);

router.use('/my-students', require('./myStudents.routes'));
router.use('/scholarship', require('./scholarship.routes'));
router.use('/reports', require('./advisorReports.routes'));
router.use('/office-hours', require('./officeHours.routes'));
router.use('/mail', require('./mail.routes'));
router.use('/documents', require('./documents.routes').advisor);
router.get('/students/:id', c.getStudent);
router.get('/students/:id/notes', c.getStudentNotes);
router.get('/students/:id/documents/:docId', c.getStudentDocument);

module.exports = router;
