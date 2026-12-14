// Async controller hatalarını Express hata middleware'ine iletir.
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
