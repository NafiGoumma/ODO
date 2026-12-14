const jwt = require('jsonwebtoken');

// as: yönetici olarak açılan oturum (bölüm başkanı); her istekte veritabanından yeniden doğrulanır
module.exports = (user) =>
  jwt.sign({ id: user._id, role: user.role, ...(user.role === 'admin' ? { as: 'admin' } : {}) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });
