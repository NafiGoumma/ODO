// Bağımlılıksız küçük PDF üretici: A4 sayfa, metin, çizgi, kutu ve filigran.
// Türkçe harfler (ğ, ş, İ, ı) PDF'nin hazır yazı tiplerinde bulunmadığı için sistemdeki bir TrueType yazı tipi
// kullanılır; dosyaya yalnızca geçen harflerin çizimleri gömülür (alt küme). Metin seçilebilir ve aranabilir kalır.
const fs = require('fs');
const zlib = require('zlib');
const AppError = require('./AppError');

const A4 = { width: 595.28, height: 841.89 };

// İlk bulunan yazı tipi kullanılır; başka bir sunucuda PDF_FONT_REGULAR / PDF_FONT_BOLD ile verilebilir
const CANDIDATES = {
  regular: [process.env.PDF_FONT_REGULAR, 'C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/Library/Fonts/Arial.ttf'],
  bold: [process.env.PDF_FONT_BOLD, 'C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/Library/Fonts/Arial Bold.ttf'],
  // Resmî formlar için Times benzeri (serif) yazı tipi; bulunamazsa düz yazı tipine dönülür
  serifRegular: [process.env.PDF_FONT_SERIF, 'C:/Windows/Fonts/times.ttf', '/usr/share/fonts/liberation/LiberationSerif-Regular.ttf', '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf', '/usr/share/fonts/dejavu/DejaVuSerif.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf', '/Library/Fonts/Times New Roman.ttf'],
  serifBold: [process.env.PDF_FONT_SERIF_BOLD, 'C:/Windows/Fonts/timesbd.ttf', '/usr/share/fonts/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSerif-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', '/Library/Fonts/Times New Roman Bold.ttf'],
};

/* ───────── TrueType okuma ───────── */

function parseFont(buf) {
  const tables = {};
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    const offset = buf.readUInt32BE(at + 8);
    tables[buf.toString('latin1', at, at + 4)] = buf.subarray(offset, offset + buf.readUInt32BE(at + 12));
  }
  const { head, hhea, maxp, hmtx, cmap, loca, glyf } = tables;
  if (!head || !hhea || !maxp || !hmtx || !cmap || !loca || !glyf) throw new Error('desteklenmeyen yazı tipi');
  const unitsPerEm = head.readUInt16BE(18);
  const longLoca = head.readInt16BE(50) === 1;
  const glyphCount = maxp.readUInt16BE(4);
  const metrics = hhea.readUInt16BE(34);

  // Unicode → çizim numarası (cmap biçim 4)
  const map = new Map();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const offset = cmap.readUInt32BE(8 + i * 8);
    if (platform !== 3 || encoding !== 1 || cmap.readUInt16BE(offset) !== 4) continue;
    const sub = cmap.subarray(offset);
    const segments = sub.readUInt16BE(6) / 2;
    const ends = 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    for (let s = 0; s < segments; s++) {
      const start = sub.readUInt16BE(starts + s * 2);
      const end = sub.readUInt16BE(ends + s * 2);
      const delta = sub.readInt16BE(deltas + s * 2);
      const range = sub.readUInt16BE(ranges + s * 2);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        let gid;
        if (!range) gid = (code + delta) & 0xffff;
        else {
          gid = sub.readUInt16BE(ranges + s * 2 + range + (code - start) * 2);
          if (gid) gid = (gid + delta) & 0xffff;
        }
        if (gid) map.set(code, gid);
      }
    }
  }
  if (!map.size) throw new Error('yazı tipinde Unicode tablosu yok');

  const scale = 1000 / unitsPerEm;
  return {
    tables, map, longLoca, glyphCount,
    advance: (gid) => Math.round(hmtx.readUInt16BE(Math.min(gid, metrics - 1) * 4) * scale),
    ascent: Math.round(hhea.readInt16BE(4) * scale),
    descent: Math.round(hhea.readInt16BE(6) * scale),
    bbox: [36, 38, 40, 42].map((o) => Math.round(head.readInt16BE(o) * scale)),
  };
}

const cache = {};
function font(kind) {
  if (!cache[kind]) {
    let file = CANDIDATES[kind].find((f) => f && fs.existsSync(f));
    if (!file && kind.startsWith('serif')) file = CANDIDATES[kind === 'serifBold' ? 'bold' : 'regular'].find((f) => f && fs.existsSync(f));
    if (!file) throw new AppError('PDF için yazı tipi bulunamadı (PDF_FONT_REGULAR ve PDF_FONT_BOLD ayarlayın)', 500);
    cache[kind] = parseFont(fs.readFileSync(file));
  }
  return cache[kind];
}

// Yalnızca kullanılan çizimleri taşıyan TrueType dosyası (çizim numaraları değişmez)
function subset(f, used) {
  const { loca, glyf } = f.tables;
  const range = (g) => (f.longLoca ? [loca.readUInt32BE(g * 4), loca.readUInt32BE(g * 4 + 4)] : [loca.readUInt16BE(g * 2) * 2, loca.readUInt16BE(g * 2 + 2) * 2]);
  const keep = new Set([0, ...used]);
  // Bileşik harfler (ör. İ, ş) başka çizimleri kullanır; onlar da eklenir
  for (const gid of keep) {
    const [from, to] = range(gid);
    if (to - from < 10 || glyf.readInt16BE(from) >= 0) continue;
    let at = from + 10;
    let flags;
    do {
      flags = glyf.readUInt16BE(at);
      keep.add(glyf.readUInt16BE(at + 2));
      at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
    } while (flags & 32);
  }
  const parts = [];
  const offsets = Buffer.alloc((f.glyphCount + 1) * 4);
  let size = 0;
  for (let g = 0; g < f.glyphCount; g++) {
    offsets.writeUInt32BE(size, g * 4);
    if (!keep.has(g)) continue;
    const [from, to] = range(g);
    const data = Buffer.alloc(Math.ceil((to - from) / 4) * 4);
    glyf.copy(data, 0, from, to);
    parts.push(data);
    size += data.length;
  }
  offsets.writeUInt32BE(size, f.glyphCount * 4);
  const head = Buffer.from(f.tables.head);
  head.writeUInt32BE(0, 8); // checkSumAdjustment
  head.writeInt16BE(1, 50); // uzun loca
  const out = { head, hhea: f.tables.hhea, maxp: f.tables.maxp, hmtx: f.tables.hmtx, loca: offsets, glyf: Buffer.concat(parts) };
  for (const t of ['cvt ', 'fpgm', 'prep']) if (f.tables[t]) out[t] = f.tables[t];

  const names = Object.keys(out).sort();
  const directory = Buffer.alloc(12 + names.length * 16);
  const power = 2 ** Math.floor(Math.log2(names.length));
  directory.writeUInt32BE(0x00010000, 0);
  directory.writeUInt16BE(names.length, 4);
  directory.writeUInt16BE(power * 16, 6);
  directory.writeUInt16BE(Math.log2(power), 8);
  directory.writeUInt16BE((names.length - power) * 16, 10);
  const checksum = (b) => {
    let sum = 0;
    for (let i = 0; i < b.length; i += 4) sum = (sum + b.readUInt32BE(i)) >>> 0;
    return sum;
  };
  let offset = directory.length;
  const bodies = names.map((name, i) => {
    const length = out[name].length;
    const body = Buffer.alloc(Math.ceil(length / 4) * 4);
    out[name].copy(body);
    directory.write(name, 12 + i * 16, 'latin1');
    directory.writeUInt32BE(checksum(body), 16 + i * 16);
    directory.writeUInt32BE(offset, 20 + i * 16);
    directory.writeUInt32BE(length, 24 + i * 16);
    offset += body.length;
    return body;
  });
  return Buffer.concat([directory, ...bodies]);
}

/* ───────── Belge ───────── */

const num = (n) => Number(n.toFixed(2));
const rgb = (c) => c.map((v) => num(v / 255)).join(' ');
const hex = (n) => n.toString(16).padStart(4, '0');

class PdfDocument {
  // family: 'sans' (varsayılan) ya da 'serif' (resmî form görünümü)
  constructor({ title = '', family = 'sans' } = {}) {
    this.title = title;
    this.family = family;
    this.images = [];
    this.pages = [];
    this.used = { regular: new Map(), bold: new Map() }; // çizim → unicode
  }

  addPage() {
    this.pages.push([]);
    return this.pages.length - 1;
  }

  #kind(bold) {
    return this.family === 'serif' ? (bold ? 'serifBold' : 'serifRegular') : (bold ? 'bold' : 'regular');
  }

  #glyphs(text, bold) {
    const f = font(this.#kind(bold));
    const fallback = f.map.get(63); // "?"
    return [...String(text)].map((ch) => {
      const code = ch.codePointAt(0);
      const gid = f.map.get(code) || fallback;
      return [gid, f.map.has(code) ? code : 63];
    });
  }

  width(text, size = 10, bold = false) {
    const f = font(this.#kind(bold));
    return (this.#glyphs(text, bold).reduce((a, [gid]) => a + f.advance(gid), 0) * size) / 1000;
  }

  // Satırlara böler; sığmayan tek sözcük harf harf kesilir
  wrap(text, maxWidth, size = 10, bold = false) {
    const lines = [];
    for (const paragraph of String(text).replace(/\r/g, '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (this.width(next, size, bold) <= maxWidth) { line = next; continue; }
        if (line) lines.push(line);
        line = '';
        for (const ch of word) {
          if (this.width(line + ch, size, bold) > maxWidth) { lines.push(line); line = ''; }
          line += ch;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  #hex(text, bold) {
    const used = this.used[bold ? 'bold' : 'regular'];
    return this.#glyphs(text, bold).map(([gid, code]) => { used.set(gid, code); return hex(gid); }).join('');
  }

  // y: sayfanın üstünden metnin taban çizgisine uzaklık
  text(x, y, value, { size = 10, bold = false, color = [20, 28, 40] } = {}) {
    this.pages.at(-1).push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${num(x)} ${num(A4.height - y)} Td <${this.#hex(value, bold)}> Tj ET`);
  }

  rect(x, y, w, h, { fill, stroke, lineWidth = 0.7 } = {}) {
    const box = `${num(x)} ${num(A4.height - y - h)} ${num(w)} ${num(h)} re`;
    if (fill) this.pages.at(-1).push(`${rgb(fill)} rg ${box} f`);
    if (stroke) this.pages.at(-1).push(`${rgb(stroke)} RG ${lineWidth} w ${box} S`);
  }

  // Küçük bir görsel (RGB, isteğe bağlı saydamlık): { width, height, rgb, alpha } — rgb/alpha zlib ile sıkıştırılmış ham veri
  image(x, y, w, h, img) {
    let at = this.images.indexOf(img);
    if (at < 0) at = this.images.push(img) - 1;
    this.pages.at(-1).push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(A4.height - y - h)} cm /Im${at + 1} Do Q`);
  }

  line(x1, y1, x2, y2, { color = [210, 216, 226], lineWidth = 0.7 } = {}) {
    this.pages.at(-1).push(`${rgb(color)} RG ${lineWidth} w ${num(x1)} ${num(A4.height - y1)} m ${num(x2)} ${num(A4.height - y2)} l S`);
  }

  // Sayfanın ortasında çapraz, saydam büyük yazı
  watermark(value, { size = 80, color = [200, 30, 30] } = {}) {
    const w = this.width(value, size, true);
    const c = Math.cos(Math.PI / 4);
    const x = A4.width / 2 - (w / 2) * c;
    const y = A4.height / 2 - (w / 2) * c;
    this.pages.at(-1).push(`q /Faint gs BT /F2 ${size} Tf ${rgb(color)} rg ${num(c)} ${num(c)} ${num(-c)} ${num(c)} ${num(x)} ${num(y)} Tm <${this.#hex(value, true)}> Tj ET Q`);
  }

  toBuffer() {
    const objects = [];
    const reserve = () => objects.push(null);
    const set = (id, body) => { objects[id - 1] = body; return id; };
    const add = (body) => set(reserve(), body);
    const stream = (data, extra = '') => {
      const packed = zlib.deflateSync(data);
      return Buffer.concat([Buffer.from(`<< /Length ${packed.length} /Filter /FlateDecode ${extra}>>\nstream\n`), packed, Buffer.from('\nendstream')]);
    };

    const catalog = reserve();
    const tree = reserve();
    const fonts = {};
    for (const [slot, key, name] of [['regular', 'F1', 'ODOAAA+Regular'], ['bold', 'F2', 'ODOAAB+Bold']]) {
      const used = this.used[slot];
      if (!used.size) continue;
      const kind = this.#kind(slot === 'bold');
      const f = font(kind);
      const program = subset(f, [...used.keys()]);
      const file = add(stream(program, `/Length1 ${program.length} `));
      const descriptor = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.ascent} /StemV ${slot === 'bold' ? 120 : 80} /FontFile2 ${file} 0 R >>`);
      const gids = [...used.keys()].sort((a, b) => a - b);
      const descendant = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap /Identity /W [${gids.map((g) => `${g} [${f.advance(g)}]`).join(' ')}] >>`);
      const pairs = gids.map((g) => `<${hex(g)}> <${hex(used.get(g))}>`);
      const blocks = [];
      for (let i = 0; i < pairs.length; i += 100) blocks.push(`${pairs.slice(i, i + 100).length} beginbfchar\n${pairs.slice(i, i + 100).join('\n')}\nendbfchar`);
      const unicode = add(stream(Buffer.from(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`)));
      fonts[key] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${descendant} 0 R] /ToUnicode ${unicode} 0 R >>`);
    }
    const faint = add('<< /Type /ExtGState /ca 0.16 >>');
    const pictures = this.images.map((img) => {
      // JPEG olduğu gibi gömülür (yeniden sıkıştırılmaz)
      if (img.jpeg) {
        const head = `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /${img.components === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`;
        return add(Buffer.concat([Buffer.from(head), img.jpeg, Buffer.from('\nendstream')]));
      }
      const alpha = add(stream(zlib.inflateSync(Buffer.from(img.alpha, 'base64')), `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 `));
      return add(stream(zlib.inflateSync(Buffer.from(img.rgb, 'base64')), `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${alpha} 0 R `));
    });
    const xobjects = pictures.length ? ` /XObject << ${pictures.map((id, i) => `/Im${i + 1} ${id} 0 R`).join(' ')} >>` : '';
    const resources = add(`<< /Font << ${Object.entries(fonts).map(([k, id]) => `/${k} ${id} 0 R`).join(' ')} >> /ExtGState << /Faint ${faint} 0 R >>${xobjects} >>`);
    const kids = this.pages.map((operations) => {
      const content = add(stream(Buffer.from(operations.join('\n'), 'latin1')));
      return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources ${resources} 0 R /Contents ${content} 0 R >>`);
    });
    set(catalog, `<< /Type /Catalog /Pages ${tree} 0 R >>`);
    set(tree, `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`);
    const utf16 = (s) => `<FEFF${[...s].map((c) => hex(c.codePointAt(0))).join('')}>`;
    const info = add(`<< /Title ${utf16(this.title)} /Producer (ODO) >>`);

    const chunks = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let length = chunks[0].length;
    const offsets = objects.map((body, i) => {
      const at = length;
      const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'), Buffer.from('\nendobj\n')]);
      chunks.push(chunk);
      length += chunk.length;
      return at;
    });
    chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${length}\n%%EOF\n`));
    return Buffer.concat(chunks);
  }
}

// JPEG boyutlarını okur; JPEG değilse ya da desteklenmeyen bir renk düzeniyse null
function readJpeg(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < buf.length) {
    if (buf[at] !== 0xff) return null;
    const marker = buf[at + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      const components = buf[at + 9];
      return components === 1 || components === 3 ? { jpeg: buf, height: buf.readUInt16BE(at + 5), width: buf.readUInt16BE(at + 7), components } : null;
    }
    at += 2 + buf.readUInt16BE(at + 2);
  }
  return null;
}

module.exports = { PdfDocument, A4, readJpeg };
