const router = require('express').Router();
const { getMyProfile, updateMyProfile, reviewMyProfile, getMyHistory, acceptPrivacyNotice, getMyIdentity, getMyHome } = require('../controllers/studentController');
const { protect, ogrenciOnly } = require('../middlewares/auth');

router.use(protect, ogrenciOnly);

const infoForm = require('./infoForm.routes');
router.get('/me/form.pdf', infoForm.ownForm);
router.use('/me/form', infoForm.form);
router.use('/me/documents', infoForm.documents);
// Belge sistemi (Faz 9): kategoriye göre danışmana belge gönderme
router.use('/me/submissions', require('./documents.routes').student);

router.route('/me/profile').get(getMyProfile).put(updateMyProfile);
router.get('/me/home', getMyHome);
router.get('/me/identity', getMyIdentity);
router.post('/me/review', reviewMyProfile);
router.get('/me/history', getMyHistory);
router.post('/me/privacy-notice', acceptPrivacyNotice);

module.exports = router;
