// Selçuk Üniversitesi akademik yapısını RESMÎ web sayfalarından toplar ve data/selcuk-org.json dosyasına yazar.
// Veritabanına DOKUNMAZ; içe aktarma ayrı adımdır: npm run import:official -- --dry-run
//
// Kaynaklar:
//  1) https://selcuk.edu.tr/anasayfa/akademik      → fakülte, enstitü, yüksekokul, MYO, konservatuvar, merkez listesi
//  2) Birim ve bölüm sayfalarının menüleri          → bölümler, anabilim dalları, programlar
//  3) https://bologna.selcuk.edu.tr/tr/Birimler/…   → eğitim kademesine göre resmî program listesi
//
// Kurallar: hiçbir ad uydurulmaz veya çevrilmez; yalnızca liste numaraları ("1.", "a-)") ve fazla boşluk temizlenir.
// Kullanım: npm run fetch:org                        (her sayfa arasında bekler, birkaç dakika sürer)
//           npm run fetch:org -- --cache <klasör>    (indirilen sayfaları klasörde saklar / yeniden kullanır)
//           npm run fetch:org -- --cache <klasör> --offline   (ağa hiç çıkmaz, yalnızca saklanan sayfaları okur)
//
// Site bir bot doğrulaması gösterirse araç DURUR. Doğrulama aşılmaz; ya sonra yeniden denenir ya da
// üniversiteden resmî veri dosyası istenir.
const fs = require('fs');
const path = require('path');
const { orgKey, cleanName } = require('../src/utils/orgName');

const SITE = 'https://selcuk.edu.tr';
const BOLOGNA = 'https://bologna.selcuk.edu.tr';
const AGENT = 'ODO-academic-structure-reader/1.0';
const DELAY_MS = 400;
const OUT = path.join(__dirname, '..', 'data', 'selcuk-org.json');
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
};
const CACHE = arg('--cache');
const OFFLINE = process.argv.includes('--offline');
// Bot doğrulaması sayfası (JavaScript sınaması): içerik yerine engel gelir
const isChallenge = (body) => body.length < 20000 && /fwb_dat|cookiesession|eval\(function\(p,a,c,k,e,d\)|captcha/i.test(body);
const today = new Date().toISOString().slice(0, 10);
const failures = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s) =>
  s.replace(/&#x([0-9A-Fa-f]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const text = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tr = (s) => s.toLocaleLowerCase('tr-TR');

async function get(url) {
  const file = CACHE && path.join(CACHE, `${url.replace(/^https?:\/\//, '').replace(/[^\w-]+/g, '_').slice(0, 150)}.html`);
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  if (OFFLINE) {
    failures.push({ url, error: 'saklanan kopya yok (çevrimdışı çalıştırma)' });
    return '';
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    await sleep(DELAY_MS * attempt);
    try {
      const res = await fetch(encodeURI(url), { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(40000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      if (isChallenge(body)) {
        console.error(`DURDURULDU: ${new URL(url).host} bot doğrulaması istiyor. Doğrulama aşılmayacak; daha sonra deneyin.`);
        process.exit(2);
      }
      if (file) fs.writeFileSync(file, body);
      return body;
    } catch (e) {
      if (attempt === 3) failures.push({ url, error: e.message });
    }
  }
  return '';
}

/* ───────── Web sitesi ───────── */

const PANES = ['faculty', 'institute', 'school', 'vocational_school', 'conservatory', 'research_center', 'coordination'];

function topUnits(html) {
  const section = html.slice(html.indexOf('id="akademik-birimler"'));
  const panes = section.split(/id="akademik-tab-\d+"/).slice(1, PANES.length + 1);
  const out = [];
  panes.forEach((pane, i) => {
    const body = pane.split(/RAKAMLARLA|<footer|selcuk-numbers/)[0];
    for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
      if (!m[1].includes('akademik-split__main-item')) continue;
      const href = decode((m[1].match(/href="([^"]+)"/) || [])[1] || '');
      const name = text(m[2]);
      if (name && href) out.push({ unitType: PANES[i], href, name });
    }
  });
  // Resmî sayfadaki sayaçlar (karşılaştırma için)
  const counters = {};
  for (const m of text(section).matchAll(/(\d+) (Fakülte|Enstitü|Yüksekokul|MYO|Araştırma Merkezi)(?=\s)/g)) counters[m[2]] = Number(m[1]);
  return { units: out, counters };
}

function menus(html) {
  const out = [];
  for (const part of html.split(/class="menu-header"/).slice(1)) {
    const t = part.match(/class="menu-title">([\s\S]*?)<\/span>/);
    if (!t) continue;
    const title = text(t[1]);
    const links = [...part.matchAll(/<a href="([^"]+)"\s+class="submenu-link[^"]*"[^>]*>\s*<span>([\s\S]*?)<\/span>/g)]
      .map((x) => ({ href: decode(x[1]), text: text(x[2]) }));
    const prev = out.find((o) => o.title === title);
    if (prev) links.forEach((l) => { if (!prev.links.some((a) => a.href === l.href && a.text === l.text)) prev.links.push(l); });
    else out.push({ title, links });
  }
  return out;
}

const UNIT_LINK = /^\/birim\/(?!sayfa|icerik|personel|yonetim|tumicerikler|index|duyuru|haber)[^/]+-[^/]+\/(\d+)$/;
const local = (href) => href.replace(/^https?:\/\/(www\.)?selcuk\.edu\.tr/, '');

const DISCIPLINE_MENU = /^(ana ?bilim dalları|anabilim dalları|ana ?bilim dalı|anabilim dalı|bilim dalları)$/;
const DISCIPLINE_SUFFIX = /(anabilim dalı|ana bilim dalı|a\.d\.|\sabd)$/;
const PROGRAM_MENU = /^(programlar|program|lisans programları ve ders içerikleri)$/;
// Menülerdeki birim olmayan satırlar (tanıtım, form, koşul vb.)
const NOISE = /hakkında|danışman|başkan|görüşme|emekli|vefat|kabul|koşul|amaç|amac|hedef|ölçüt|çıktı|ders |dersler|sınav|form|tanıtım rehberi|misyon|vizyon|tarihçe|staj|kontrol listesi|akreditasyon|galeri|iletişim|anket|rapor|oryantasyon|komisyon|akademik kadro|etkinlik|^\d{4}$|^anabilim dalı$/;
const useful = (l) => l.text.length > 2 && !NOISE.test(tr(l.text));

/* ───────── Birleştirme ───────── */

function child(parent, name, unitType, url, extra = {}) {
  const clean = cleanName(name);
  const key = orgKey(clean);
  if (!key) return null;
  let node = parent.children.find((c) => c.unitType === unitType && orgKey(c.name) === key);
  if (!node) {
    node = { key: extra.pageId ? `su:${extra.pageId}` : `${parent.key}/${unitType}:${key}`, name: clean, unitType, sourceUrls: [], children: [] };
    parent.children.push(node);
  } else if (clean !== clean.toLocaleUpperCase('tr-TR') && node.name === node.name.toLocaleUpperCase('tr-TR')) {
    node.name = clean; // TAMAMI BÜYÜK yazım yerine aynı birimin normal yazımı tercih edilir
  }
  if (url && !node.sourceUrls.includes(url)) node.sourceUrls.push(url);
  if (extra.degreeLevel) node.degreeLevels = [...new Set([...(node.degreeLevels || []), extra.degreeLevel])];
  return node;
}

function addDisciplines(parent, menuList, url, { requireSuffix }) {
  for (const m of menuList) {
    const title = tr(m.title);
    if (DISCIPLINE_MENU.test(title)) {
      for (const l of m.links.filter(useful)) {
        if (requireSuffix && !DISCIPLINE_SUFFIX.test(tr(l.text))) continue; // örn. klinik ve üniteler anabilim dalı değildir
        child(parent, l.text, 'discipline', url);
      }
    } else if (/(anabilim dalı|ana bilim dalı)$/.test(title) && !/lisansüstü/.test(title) && m.links.length) {
      child(parent, m.title, 'discipline', url); // menü başlığı anabilim dalının kendisi
    } else if (/^lisansüstü düzeyde eğitim veren ana ?bilim dallarımız$/.test(title)) {
      m.links.filter(useful).forEach((l) => child(parent, l.text, 'discipline', url));
    }
  }
}

function addPrograms(department, menuList, url) {
  for (const m of menuList) {
    const title = tr(m.title);
    if (PROGRAM_MENU.test(title)) m.links.filter(useful).forEach((l) => child(department, l.text, 'program', url));
    else if (/ programı$/.test(title) && !/(sınav|ders|değişim|bazında|lisans|doktora)/.test(title) && m.links.length) {
      child(department, m.title, 'program', url);
    }
  }
}

async function readWebsite() {
  const akademikUrl = `${SITE}/anasayfa/akademik`;
  const { units, counters } = topUnits(await get(akademikUrl));
  if (units.filter((u) => u.unitType !== 'coordination').length < 50) {
    throw new Error(`Akademik birim listesi beklenenden kısa (${units.length}); sayfa yapısı değişmiş olabilir`);
  }
  const result = [];
  for (const u of units) {
    if (u.unitType === 'coordination') continue; // idari koordinatörlükler akademik birim değildir
    const href = local(u.href);
    const pageId = (href.match(/\/(\d+)$/) || [])[1];
    const internal = href.startsWith('/birim/');
    const node = {
      key: internal && pageId ? `su:${pageId}` : `su-ad:${orgKey(u.name)}`,
      name: cleanName(u.name), unitType: u.unitType,
      sourceUrls: [akademikUrl, internal ? SITE + href : u.href], children: [],
    };
    result.push(node);
    if (!internal || u.unitType === 'research_center') continue;
    const unitUrl = SITE + href;
    const unitMenus = menus(await get(unitUrl));
    for (const m of unitMenus) {
      if (m.title === 'Bölümler') {
        for (const l of m.links) {
          const h = local(l.href);
          const id = (h.match(UNIT_LINK) || [])[1];
          if (id && !node.children.some((c) => c.key === `su:${id}`)) child(node, l.text, 'department', SITE + h, { pageId: id });
        }
      } else if (/ bölümü$/.test(tr(m.title))) {
        // örn. Hemşirelik Fakültesi: "Hemşirelik Bölümü" menüsü anabilim dallarını listeler
        const links = m.links.filter(useful);
        if (!links.length) continue;
        const dep = child(node, m.title.replace(/\s+Bölümü$/i, ''), 'department', unitUrl);
        links.forEach((l) => child(dep, l.text, 'discipline', unitUrl));
      }
    }
    addDisciplines(node, unitMenus, unitUrl, { requireSuffix: true });
    for (const dep of node.children.filter((c) => c.unitType === 'department')) {
      const depUrl = dep.sourceUrls.find((s) => /\/birim\/[^/]+-[^/]+\/\d+$/.test(s));
      if (!depUrl) continue;
      const depMenus = menus(await get(depUrl));
      addDisciplines(dep, depMenus, depUrl, { requireSuffix: false });
      addPrograms(dep, depMenus, depUrl);
      // Bölüm sayfasında "… Bölümü" başlıklı menüler aynı fakülteye bağlı ayrı bölümlerdir (örn. Eczacılık)
      for (const m of depMenus) {
        const links = m.links.filter((l) => DISCIPLINE_SUFFIX.test(tr(l.text)) && useful(l));
        if (/ bölümü$/.test(tr(m.title)) && links.length) {
          const extra = child(node, m.title.replace(/\s+Bölümü$/i, ''), 'department', depUrl);
          links.forEach((l) => child(extra, l.text, 'discipline', depUrl));
        }
      }
    }
    process.stdout.write(`  ${node.name}: ${node.children.length} alt birim\n`);
  }
  return { units: result, counters, coordinations: units.filter((u) => u.unitType === 'coordination').map((u) => u.name) };
}

/* ───────── Bologna kataloğu ───────── */

function parseTree(html) {
  const root = { children: [] };
  const stack = [root];
  for (const m of html.matchAll(/<li\b[^>]*>|<\/li>|<text\b[^>]*>([\s\S]*?)<\/text>/g)) {
    if (m[0].startsWith('<li')) {
      const n = { name: '', children: [] };
      stack[stack.length - 1].children.push(n);
      stack.push(n);
    } else if (m[0] === '</li>') stack.pop();
    else if (!stack[stack.length - 1].name) stack[stack.length - 1].name = text(m[1]);
  }
  return root.children.filter((n) => n.name);
}

const LEVELS = { onlisans: 'associate', lisans: 'bachelor', yl: 'master', dr: 'doctorate' };

async function mergeBologna(units) {
  const byKey = new Map(units.map((u) => [orgKey(u.name), u]));
  const unmatched = [];
  for (const [slug, degreeLevel] of Object.entries(LEVELS)) {
    const url = `${BOLOGNA}/tr/Birimler/${slug}`;
    const tree = parseTree(await get(`${BOLOGNA}/tr/partialBirimListele/?id=${slug}`));
    if (!tree.length) failures.push({ url, error: 'program listesi boş döndü' });
    for (const top of tree) {
      const unit = byKey.get(orgKey(top.name));
      if (!unit) {
        unmatched.push({ level: degreeLevel, name: top.name, children: top.children.map((c) => c.name) });
        continue;
      }
      if (!unit.sourceUrls.includes(url)) unit.sourceUrls.push(url);
      for (const d of top.children) {
        const dep = child(unit, d.name, 'department', url);
        if (!dep) continue;
        for (const p of d.children) {
          child(dep, p.name, 'program', url, { degreeLevel });
          // Daha derin satırlar da aynı bölümün programlarıdır
          p.children.forEach((s) => child(dep, s.name, 'program', url, { degreeLevel }));
        }
      }
    }
  }
  return { unmatched };
}

function count(units, acc = {}) {
  for (const u of units) {
    acc[u.unitType] = (acc[u.unitType] || 0) + 1;
    count(u.children, acc);
  }
  return acc;
}

const stamp = (units) => units.forEach((u) => { u.verifiedAt = today; stamp(u.children); });

(async () => {
  if (CACHE) fs.mkdirSync(CACHE, { recursive: true });
  console.log('1) selcuk.edu.tr okunuyor…');
  const web = await readWebsite();
  console.log('2) Bologna program kataloğu okunuyor…');
  const bologna = await mergeBologna(web.units);
  stamp(web.units);
  // Telefon rehberinde yayımlanan "Rektörlüğe Bağlı Bölümler" (kendi doğrulama tarihiyle)
  const supplement = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'selcuk-org-supplement.json'), 'utf8'));
  web.units.push(...supplement.units.filter((s) => !web.units.some((u) => u.key === s.key)));
  const data = {
    institution: 'Selçuk Üniversitesi',
    verifiedAt: today,
    fetchedAt: new Date().toISOString(),
    sources: [`${SITE}/anasayfa/akademik`, supplement.source, ...Object.keys(LEVELS).map((l) => `${BOLOGNA}/tr/Birimler/${l}`)],
    officialCounters: web.counters,
    counts: count(web.units),
    excluded: { coordinationOffices: web.coordinations, bolognaOnlyUnits: bologna.unmatched },
    unitsWithoutChildren: web.units.filter((u) => u.unitType !== 'research_center' && !u.children.length).map((u) => u.name),
    failures,
    units: web.units,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
  if (failures.length) console.log(`UYARI: ${failures.length} sayfa okunamadı (dosyada "failures")`);
  console.log(`Yazıldı: ${OUT}`);
  console.log('Birim sayıları:', data.counts);
  console.log('Resmî sayaçlar:', data.officialCounters);
  console.log('Alt birimi olmayanlar:', data.unitsWithoutChildren.join('; ') || '—');
  console.log('Eşleşmeyen Bologna birimleri:', bologna.unmatched.map((u) => `${u.name} (${u.level})`).join('; ') || '—');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
