// Öğrencilerim: tablo, arama, süzgeçler, form önizleme ve yazdırma, toplu seçim, Excel ve toplu PDF
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Öğrencilerim: arama, süzgeçler, form PDF, toplu seçim ve aktarım';

export default async function myStudents({ page, h, step, stack }) {
  const token = async () => (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'danisman@ods.edu.tr', password: 'Demo1234' }) })).json()).token;
  let all;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const rows = () => page.$$eval('tbody tr[data-student]', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
  const matched = () => page.$eval('[data-matched]', (e) => Number(e.textContent.replace(/\D/g, '')));
  const waitMatched = (n) => page.waitForFunction((x) => document.querySelector('[data-matched]')?.textContent.replace(/\D/g, '') === String(x), { timeout: 10000 }, n);
  const choose = async (labelText, value) => {
    await page.evaluate((l, v) => {
      const el = [...document.querySelectorAll('section[aria-label="Arama ve süzgeçler"] label')].find((x) => x.querySelector('.label').textContent === l).querySelector('select');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, labelText, value);
    await settle();
  };
  const selectedCount = () => page.evaluate(() => Number(document.querySelector('[data-selected]')?.textContent.replace(/\D/g, '') || 0));
  const waitSelected = (n, where) => page.waitForFunction((x) => document.querySelector('[data-selected]')?.textContent === String(x), { timeout: 10000, polling: 200 }, n)
    .catch(async () => { throw new Error(`${where}: seçili ${await selectedCount()}, beklenen ${n}; adres ${page.url().split('/').pop()}`); });
  // Başsız tarayıcıda gerçek yazdırma penceresi sayfayı bekletir: yazdırma çağrısı sayılır, pencere açılmaz
  const countPrints = () => page.evaluate(() => {
    if (window.__printed !== undefined) return;
    window.__printed = 0;
    const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get() { return this.dataset.print ? { focus() {}, print: () => { window.__printed++; } } : real.call(this); } });
  });
  const waitPrints = (n) => page.waitForFunction((x) => window.__printed === x, { timeout: 15000, polling: 200 }, n);
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-indirme-'));
  const waitFile = async (re) => {
    for (let i = 0; i < 80; i++) {
      const f = fs.readdirSync(downloads).find((x) => re.test(x));
      if (f) return fs.readFileSync(path.join(downloads, f));
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`dosya inmedi: ${re}`);
  };

  await step('Başlık, toplam, arama, dört süzgeç ve istenen sütunlar; Risk, GANO ve sütun yönetimi yok', async () => {
    all = (await (await fetch(`${stack.apiUrl}/danisman/my-students?limit=50`, { headers: { Authorization: `Bearer ${await token()}` } })).json()).students;
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.login('danisman@ods.edu.tr');
    await h.click('Öğrencilerim', 'nav a');
    for (const t of ['Danışman Paneli / Öğrencilerim', 'Toplam Öğrenci', 'Öğrenci Listesi', 'Tüm Sınıflar', 'Filtreleri Temizle']) await h.waitText(t);
    await page.waitForSelector('tbody tr[data-student]');
    const heads = await page.$$eval('thead th', (th) => th.map((x) => x.textContent.trim()));
    const want = ['', 'Öğrenci', 'Sınıf ve Öğretim', 'Kayıt Durumu', 'Bilgi Formu', 'Mezun Olabilir mi?', 'İşlemler'];
    if (JSON.stringify(heads) !== JSON.stringify(want)) throw new Error(`sütunlar: ${JSON.stringify(heads)}`);
    const text = await page.$eval('main', (m) => m.textContent);
    for (const t of ['Risk', 'Sütunlar', 'Sosyal kategoriler', 'Davet gönder']) if (text.includes(t)) throw new Error(`olmaması gereken: ${t}`);
    // Adım 44: GANO ve toplam AKTS "Sınıf ve Öğretim" hücresinde (üniversiteden gelen değer)
    const ga = await page.$$eval('[data-gpa-ects]', (e) => e.map((x) => x.textContent));
    if (!ga.length || !ga.every((t) => /^(GANO \d,\d\d)?( · )?(\d+ AKTS)?$/.test(t))) throw new Error(`GANO/AKTS: ${JSON.stringify(ga)}`);
    // Adım 54: uyruk aynı hücrede
    const nat = await page.$$eval('[data-nationality]', (e) => e.map((x) => x.textContent));
    if (!nat.length || !nat.every((t) => /^Uyruk: \S/.test(t))) throw new Error(`uyruk: ${JSON.stringify(nat)}`);
    const total = await page.$eval('[data-total] p', (e) => Number(e.textContent));
    if (total !== all.length || (await matched()) !== all.length) throw new Error(`toplam ${total} / ${all.length}`);
    if (!(await page.$('tbody tr img, tbody tr [data-avatar]'))) throw new Error('öğrenci görseli yok');
    // Birleştirilen sütunlarda numara ve öğretim türü kaybolmaz
    const first = (await rows()).find((r) => r[1].includes(all[0].name));
    if (!first[1].includes(all[0].studentNo) || !first[2].includes(`${all[0].classYear}. Sınıf`) || !/Öğretim|Belirtilmemiş/.test(first[2])) throw new Error(`satır: ${first.join(' | ')}`);
    await settle();
    await h.shot('p17-01-liste');
  });

  await step('Arama yazarken sayfa yenilenmeden sonuç verir; süzgeçler birlikte çalışır ve temizlenir', async () => {
    await page.evaluate(() => { window.__same = true; });
    await page.type('input[aria-label="Öğrenci ara"]', 'ali dem');
    await waitMatched(1);
    if (!(await rows())[0][1].includes('Ali Demir')) throw new Error('arama sonucu');
    if (!(await page.evaluate(() => window.__same))) throw new Error('sayfa yeniden yüklendi');
    await h.click('Filtreleri Temizle', 'button');
    await waitMatched(all.length);
    const s = all[0];
    await choose('Bilgi Formu', s.form);
    await choose('Sınıf', String(s.classYear));
    await choose('Öğretim Türü', s.educationType);
    await choose('Kayıt Durumu', s.enrollment);
    const expected = all.filter((x) => x.form === s.form && x.classYear === s.classYear && x.educationType === s.educationType && x.enrollment === s.enrollment).length;
    await waitMatched(expected);
    await h.click('Filtreleri Temizle', 'button');
    await waitMatched(all.length);
    if ((await page.$eval('input[aria-label="Öğrenci ara"]', (i) => i.value)) !== '') throw new Error('arama temizlenmedi');
  });

  await step('Ana sayfa kartı süzgeci uygulanmış listeyi açar', async () => {
    await h.click('Anasayfa', 'nav a');
    await page.waitForSelector('[data-stat=incomplete]');
    await page.click('[data-stat=incomplete]');
    await waitMatched(all.filter((x) => x.form === 'incomplete').length);
    if ((await rows()).some((r) => r[4] !== 'Eksik')) throw new Error('süzgeç uygulanmadı');
    await h.click('Filtreleri Temizle', 'button');
    await waitMatched(all.length);
  });

  await step('Tamamlanmış form: PDF önizleme, sağ altta Yazdır, kapatınca listeye dönüş', async () => {
    const done = all.find((x) => x.form === 'complete');
    await page.click(`button[aria-label="${done.name}: formu görüntüle"]`);
    await page.waitForSelector('iframe[data-preview=complete]', { timeout: 15000 });
    await h.waitText('Tamamlanmış form');
    await h.shot('p17-02-onizleme');
    await countPrints();
    await h.click('Yazdır', '[role=dialog] button');
    await waitPrints(1);
    await h.click('Kapat', '[role=dialog] button');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
  });

  await step('Satırdaki Yazdır önizleme açmadan yazdırır; eksik formda önce uyarı', async () => {
    const done = all.find((x) => x.form === 'complete');
    const open = all.find((x) => x.form === 'incomplete');
    await page.evaluate(() => document.querySelector('iframe[data-print]')?.remove());
    await page.click(`button[aria-label="${done.name}: formu yazdır"]`);
    await waitPrints(2);
    if (await page.$('[role=dialog]')) throw new Error('önizleme açıldı');
    await page.click(`button[aria-label="${open.name}: formu yazdır"]`);
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Vazgeç', '[role=dialog] button');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
    await page.click(`button[aria-label="${open.name}: formu yazdır"]`);
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Yine de Yazdır', '[role=dialog] button');
    await waitPrints(3);
    await page.click(`button[aria-label="${open.name}: formu görüntüle"]`);
    await page.waitForSelector('iframe[data-preview=incomplete]', { timeout: 15000 });
    await h.waitText('Bu form eksiktir.');
    await h.click('Yazdır', '[role=dialog] button');
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Vazgeç', '[role=dialog] button');
    await h.click('Kapat', '[role=dialog] button');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
  });

  await step('Seçim: elle, tüm sayfalar (süzgece uyan) ve tümü; sayfalar arasında korunur', async () => {
    if (await h.hasText('Toplu İşlemler')) throw new Error('seçim yokken toplu işlem alanı açık');
    await h.click('Tüm Öğrencileri Seç', 'button');
    await waitSelected(all.length, 'tümü');
    await h.click('Seçimi temizle', 'button');
    // Sayfa boyutu 10: en az iki sayfa için adresten küçük liste yerine süzgeçli seçim denenir
    await choose('Bilgi Formu', 'incomplete');
    const open = all.filter((x) => x.form === 'incomplete').length;
    await h.click('Filtreye Uyan Tüm Öğrencileri Seç', 'button');
    await waitSelected(open, 'süzgece uyan');
    await h.waitText('tanesinin formu eksik');
    await h.click('PDF’ye Formları Aktar', 'button');
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Vazgeç', '[role=dialog] button');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
    await h.click('Filtreleri Temizle', 'button');
    await waitMatched(all.length);
    if ((await selectedCount()) !== open) throw new Error('süzgeç değişince seçim kayboldu');
    const done = all.find((x) => x.form === 'complete');
    await page.click(`input[aria-label="${done.name} seç"]`);
    if ((await selectedCount()) !== open + 1) throw new Error('elle seçim');
  });

  await step('Excel ve toplu PDF indirilir; özet eklenen ve eksik sayılarını gösterir', async () => {
    const open = all.filter((x) => x.form === 'incomplete').length;
    await h.click('Excel’e Aktar', 'button');
    await h.waitText('Excel aktarımı başarılı');
    const excel = await waitFile(/^ogrencilerim-.*\.xlsx$/);
    if (excel.subarray(0, 2).toString() !== 'PK') throw new Error('xlsx değil');
    await h.click('Tamam', '[role=dialog] button');
    await h.click('PDF’ye Formları Aktar', 'button');
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Yine de Aktar', '[role=dialog] button');
    await h.waitText('PDF aktarımı başarılı');
    const values = await page.$$eval('[role=dialog] dl dd', (d) => d.map((x) => x.textContent));
    if (values.join() !== [open + 1, open + 1, open].join()) throw new Error(`özet: ${values}`);
    await h.shot('p17-03-pdf-ozeti');
    const pdf = await waitFile(/^ogrenci-formlari-.*\.pdf$/);
    if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('pdf değil');
    await h.click('Tamam', '[role=dialog] button');
  });

  await step('Sayfalama seçimi korur', async () => {
    await h.click('Seçimi temizle', 'button');
    const first = all[0];
    await page.click(`input[aria-label="${first.name} seç"]`);
    // Örnek veride öğrenci sayısı tek sayfaya sığdığından sayfa boyutu aşılmaz; süzgeçle liste değiştirilip geri dönülür
    await choose('Bilgi Formu', first.form === 'complete' ? 'incomplete' : 'complete');
    if ((await selectedCount()) !== 1) throw new Error('seçim kayboldu');
    await h.click('Filtreleri Temizle', 'button');
    await waitMatched(all.length);
    if (!(await page.$eval(`input[aria-label="${first.name} seç"]`, (i) => i.checked))) throw new Error('işaret kayboldu');
  });

  await step('Erişilebilirlik ihlali yok; 375 px genişlikte sayfa taşmaz (tablo kendi içinde kayar)', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await h.goto('/danisman/ogrenciler');
      await page.waitForSelector('tbody tr[data-student]');
      await settle();
      const o = await h.overflowX();
      if (o.scroll > o.width + 1) bad.push(`${width}px taşma: ${o.culprits.join(', ')}`);
      // Dizüstü genişliğinde tablo kaydırmadan sığar: İşlemler sütunu görünür
      const inner = await page.$eval('[aria-label="Öğrenci tablosu"]', (e) => [e.scrollWidth, e.clientWidth]);
      if (width === 1366 && inner[0] > inner[1] + 1) bad.push(`tablo ${inner[0]}px, alan ${inner[1]}px`);
      for (const v of await h.axe()) bad.push(`${width}: ${v.id} ${v.nodes[0]}`);
      await h.click('Tüm Öğrencileri Seç', 'button');
      await h.waitText('Toplu İşlemler');
      for (const v of await h.axe()) bad.push(`${width} seçili: ${v.id} ${v.nodes[0]}`);
      await h.shot(`p17-04-${width}`);
    }
    fs.rmSync(downloads, { recursive: true, force: true });
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
