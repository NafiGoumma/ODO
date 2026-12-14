// GANO ve toplam AKTS'nin kısa gösterimi (öğrenci listeleri): "GANO 3,12 · 180 AKTS". Bilgi yoksa boş.
export function gpaEcts(gpa, ects) {
  const parts = [];
  if (typeof gpa === 'number') parts.push(`GANO ${gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  if (typeof ects === 'number') parts.push(`${ects.toLocaleString('tr-TR')} AKTS`);
  return parts.join(' · ');
}
