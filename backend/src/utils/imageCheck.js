// Yüklenen görselin sunucu tarafı denetimi (bağımlılıksız): tür dosya içeriğinden tanınır, ölçüler başlıktan okunur
// ve görüntü dışı her şey (EXIF konum bilgisi, XMP, yorum, dosya sonuna eklenmiş veri) atılır.
const AppError = require('./AppError');

const bad = () => new AppError('Görsel dosyası bozuk veya desteklenmiyor (JPEG, PNG veya WebP olmalı)', 400);

function jpeg(buf) {
  const out = [buf.subarray(0, 2)];
  let pos = 2;
  let size = null;
  let scanned = false;
  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) throw bad();
    const marker = buf[pos + 1];
    if (marker === 0xff) { pos++; continue; }
    if (marker === 0xd9) {
      if (!size || !scanned) throw bad();
      out.push(buf.subarray(pos, pos + 2));
      return { mime: 'image/jpeg', ...size, data: Buffer.concat(out) };
    }
    if (pos + 4 > buf.length) throw bad();
    const length = buf.readUInt16BE(pos + 2);
    const end = pos + 2 + length;
    if (length < 2 || end > buf.length) throw bad();
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      if (length < 7) throw bad();
      size = { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
    }
    // APP1–APP15 (EXIF, XMP, ICC…), yorumlar ve küçük resim taşıyan JFIF atılır
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe || (marker === 0xe0 && length !== 16);
    if (!drop) out.push(buf.subarray(pos, end));
    pos = end;
    if (marker === 0xda) {
      // Sıkıştırılmış veri: bir sonraki gerçek işarete kadar aynen kopyalanır
      let next = pos;
      while (next + 1 < buf.length && !(buf[next] === 0xff && buf[next + 1] !== 0x00 && !(buf[next + 1] >= 0xd0 && buf[next + 1] <= 0xd7))) next++;
      out.push(buf.subarray(pos, next));
      pos = next;
      scanned = true;
    }
  }
  throw bad();
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'gAMA', 'cHRM', 'sRGB']);

function png(buf) {
  const out = [buf.subarray(0, 8)];
  let pos = 8;
  let size = null;
  let data = false;
  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const end = pos + 12 + length;
    if (end > buf.length) throw bad();
    if (!size) {
      if (type !== 'IHDR' || length !== 13) throw bad();
      size = { width: buf.readUInt32BE(pos + 8), height: buf.readUInt32BE(pos + 12) };
    }
    if (type === 'IDAT') data = true;
    if (PNG_KEEP.has(type)) out.push(buf.subarray(pos, end));
    if (type === 'IEND') {
      if (!data) throw bad();
      return { mime: 'image/png', ...size, data: Buffer.concat(out) };
    }
    pos = end;
  }
  throw bad();
}

function webp(buf) {
  const chunks = [];
  let pos = 12;
  let size = null;
  let image = false;
  const limit = Math.min(buf.length, 8 + buf.readUInt32LE(4));
  while (pos + 8 <= limit) {
    const type = buf.toString('latin1', pos, pos + 4);
    const length = buf.readUInt32LE(pos + 4);
    const end = pos + 8 + length;
    if (end > limit) throw bad();
    const body = buf.subarray(pos + 8, end);
    let keep = buf.subarray(pos, Math.min(limit, end + (length % 2)));
    if (type === 'VP8X') {
      if (length < 10 || body[0] & 0x02) throw bad(); // hareketli görsel kabul edilmez
      size = { width: 1 + body.readUIntLE(4, 3), height: 1 + body.readUIntLE(7, 3) };
      keep = Buffer.from(keep);
      keep[8] &= ~0x2c; // ICC, EXIF ve XMP bayrakları temizlenir
    } else if (type === 'VP8 ') {
      if (length < 10 || body.readUIntBE(3, 3) !== 0x9d012a) throw bad();
      size ||= { width: body.readUInt16LE(6) & 0x3fff, height: body.readUInt16LE(8) & 0x3fff };
      image = true;
    } else if (type === 'VP8L') {
      if (length < 5 || body[0] !== 0x2f) throw bad();
      const bits = body.readUInt32LE(1);
      size ||= { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
      image = true;
    }
    if (['VP8X', 'VP8 ', 'VP8L', 'ALPH'].includes(type)) chunks.push(keep.length % 2 ? Buffer.concat([keep, Buffer.alloc(1)]) : keep);
    pos = end + (length % 2);
  }
  if (!size || !image) throw bad();
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
  const head = Buffer.alloc(8);
  head.write('RIFF');
  head.writeUInt32LE(body.length, 4);
  return { mime: 'image/webp', ...size, data: Buffer.concat([head, body]) };
}

// Döner: { mime, width, height, data } — data temizlenmiş dosyadır
function inspectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) throw bad();
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return jpeg(buf);
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return png(buf);
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return webp(buf);
  throw bad();
}

module.exports = { inspectImage };
