// Yönetici Ana Sayfa ucu. Öbür sayfaların uçları routes/admin*.routes.js içindedir.
const asyncHandler = require('../utils/asyncHandler');
const adminHome = require('../services/adminHomeService');

// GET /api/admin/home — Ana Sayfa: dört sayı ve (üniversite yönetimi için) son beş işlem
exports.home = asyncHandler(async (req, res) => res.json(await adminHome.home(req.user)));
