// Burs Talebi: sayılar, ilk N seçimi, sıralama tablosu, eksik bilgili öğrenciler ve Excel
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Burs Talebi: sıralama, öğrenci sayısı ve Excel';

export default async function scholarship({ page, h, step, stack }) {
  let T;
  let all;
  const get = async (q = '') => (await fetch(`${stack.apiUrl}/danisman/scholarship${q}`, { headers: { Authorization: `Bearer ${T}` } })).json();
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const waitCount = (n) => page.waitForFunction((x) => document.querySelector('[data-chosen]')?.textContent === String(x) && document.querySelectorAll('tr[data-selected=true]').length === x, { timeout: 10000, polling: 200 }, n);
  const input = 'input[type=number]';
  const type = (value) => page.$eval(input, (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-burs-'));

  await step('Başlık, sayılar, açıklama ve sade yapı: arama, süzgeç, burs türü yok', async () => {
    T = (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'danisman@ods.edu.tr', password: 'Demo1234' }) })).json()).token;
    all = await get();
    if (all.evaluated < 2) throw new Error(`örnek veride en az 2 değerlendirilmiş öğrenci gerekir: ${all.evaluated}`);
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.login('danisman@ods.edu.tr');
    await h.click('Burs Talebi', 'nav a');
    for (const t of ['Öğrenci Burs Değerlendirme Listesi', 'Excel’e Aktar', 'Toplam Öğrenci', 'Değerlendirilen Öğrenci', 'Burs Almaya Hak Kazanacak Öğrenci Sayısı', 'Sistem en yüksek puana sahip öğrencileri otomatik olarak seçecektir.', 'Öğrenci sayısını giriniz', 'Öğrenci Sıralaması', 'Puana göre sıralı', 'Öğrenciler en yüksek burs puanından en düşüğe doğru listelenir.', 'Seçilen Öğrenciler', `Gösterilen: ${Math.min(14, all.evaluated)} / ${all.evaluated} öğrenci`, 'Sayfa 1 / 1']) await h.waitText(t);
    const stats = await page.$$eval('[data-stat] p:nth-child(2)', (p) => p.map((x) => Number(x.textContent)));
    if (stats.join() !== [all.total, all.evaluated].join()) throw new Error(`sayılar: ${stats}`);
    const heads = await page.$$eval('thead th', (th) => th.map((x) => x.textContent));
    if (JSON.stringify(heads) !== JSON.stringify(['Sıra', 'Öğrenci', 'Puan'])) throw new Error(`sütunlar: ${heads}`);
    if (await page.$('main input[type=search], main select, main input[type=checkbox]')) throw new Error('arama, süzgeç ya da tek tek seçim var');
    for (const t of ['Öncelikli', 'Burs türü', 'GANO']) if (await h.hasText(t)) throw new Error(`olmaması gereken: ${t}`);
    const scores = await page.$$eval('tbody tr td:last-child span:first-child', (s) => s.map((x) => Number(x.textContent)));
    if (scores.some((v, i) => i && v > scores[i - 1])) throw new Error(`sıra: ${scores}`);
    await settle();
    await h.shot('p20-01-burs');
  });

  await step('Sayı yazılınca ya da artırılınca ilk N öğrenci seçilir', async () => {
    await type('1');
    await waitCount(1);
    await h.waitText('İlk 1 öğrenci otomatik seçilecek');
    await h.waitText('İlk 1 öğrenci Excel dosyasına aktarılacak.');
    await page.click('button[aria-label="Sayıyı artır"]');
    await waitCount(2);
    const ranks = await page.$$eval('tr[data-selected=true]', (r) => r.map((x) => Number(x.dataset.rank)));
    if (ranks.join() !== '1,2') throw new Error(`seçilenler: ${ranks}`);
    await page.click('button[aria-label="Sayıyı azalt"]');
    await waitCount(1);
    await type('999');
    await waitCount(all.evaluated);
    await page.waitForFunction((s, n) => document.querySelector(s).value === String(n), { timeout: 10000, polling: 200 }, input, all.evaluated);
    await type('0');
    await waitCount(0);
    if (!(await page.evaluate(() => [...document.querySelectorAll('main button')].find((b) => b.textContent.includes('Excel')).disabled))) throw new Error('0 iken Excel açık');
    await type('2');
    await waitCount(2);
    await page.reload({ waitUntil: 'networkidle0' });
    await waitCount(2);
    await h.shot('p20-02-secim');
  });

  await step('Eksik bilgili öğrenciler de puanlanır; eksikler satırda yazar', async () => {
    if (all.evaluated !== all.total) throw new Error(`herkes sıralanmalı: ${all.evaluated}/${all.total}`);
    const lacking = all.ranking.filter((s) => s.missing.length);
    if (!lacking.length) throw new Error('örnek veride eksik bilgili öğrenci yok');
    await h.waitText(`${all.incomplete} öğrencinin bilgisi eksik`);
    for (const s of lacking) {
      const text = await page.$eval(`[data-missing="${s._id}"]`, (el) => el.textContent);
      if (!text.includes(`Eksik: ${s.missing.join(', ')}`) || !text.includes(s.formComplete ? 'Eksik bilgi' : 'Form tamamlanmadı')) throw new Error(`eksik bilgi metni: ${text}`);
    }
    if ((await page.$$('[data-missing]')).length !== lacking.length) throw new Error('bilgisi tam öğrencide eksik yazıyor');
    if (await h.hasText('Değerlendirmesi Eksik Öğrenciler')) throw new Error('ayrı eksik listesi duruyor');
  });

  await step('Seçilenlerin formları tek PDF iner; eksik form varsa önce uyarı çıkar', async () => {
    const { selectedIncomplete } = await get('?count=2');
    await h.click('Formları PDF Olarak İndir', 'button');
    if (selectedIncomplete) {
      await page.waitForSelector('[data-incomplete-warning]');
      const text = await page.$eval('[data-incomplete-warning]', (el) => el.textContent);
      if (!text.includes(`${selectedIncomplete} tanesinin formu eksik`)) throw new Error(`uyarı: ${text}`);
      await h.shot('p20-02b-uyari');
      await h.click('Yine de İndir', 'button');
    }
    let file;
    for (let i = 0; i < 60 && !file; i++) {
      await new Promise((r) => setTimeout(r, 250));
      file = fs.readdirSync(downloads).find((x) => /^burs-formlari-.*\.pdf$/.test(x));
    }
    if (!file || fs.readFileSync(path.join(downloads, file)).subarray(0, 4).toString() !== '%PDF') throw new Error('pdf inmedi');
  });

  await step('Excel dosyası iner', async () => {
    await h.click('Excel’e Aktar', 'button');
    let file;
    for (let i = 0; i < 60 && !file; i++) {
      await new Promise((r) => setTimeout(r, 250));
      file = fs.readdirSync(downloads).find((x) => /^burs-listesi-.*\.xlsx$/.test(x));
    }
    if (!file || fs.readFileSync(path.join(downloads, file)).subarray(0, 2).toString() !== 'PK') throw new Error('xlsx inmedi');
    fs.rmSync(downloads, { recursive: true, force: true });
  });

  await step('Erişilebilirlik ihlali ve 375 px taşması yok', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await h.goto('/danisman/burs');
      await page.waitForSelector('tbody tr');
      await settle();
      const o = await h.overflowX();
      if (o.scroll > o.width + 1) bad.push(`${width}px taşma: ${o.culprits.join(', ')}`);
      for (const v of await h.axe()) bad.push(`${width}: ${v.id} ${v.nodes[0]}`);
      await h.shot(`p20-03-${width}`);
    }
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
