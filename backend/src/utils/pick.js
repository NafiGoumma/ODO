// Gövdeden sadece izin verilen alanları alır (mass-assignment koruması).
module.exports = (obj, keys) =>
  keys.reduce((acc, key) => {
    if (obj && obj[key] !== undefined) acc[key] = obj[key];
    return acc;
  }, {});
