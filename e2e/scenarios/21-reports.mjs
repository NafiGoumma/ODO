// Raporlarım: iki rapor kartı, dönem seçimi, tarih aralığı, PDF ve Excel indirme
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Raporlarım: dönem raporu (PDF) ve görüşme listesi (Excel)';

export default async function reports({ page, h, step, stack }) {
  let T;
  const get = async (q = '') => (await fetch(`${stack.apiUrl}/danisman/reports/summary${q}`, { headers: { Authorization: `Bearer ${T}` } })).json();
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-rapor-'));
  const card = (id) => `[data-report=${id}]`;
  const stats = () => page.$$eval(`${card('donem-raporu')} [data-stat] dd`, (x) => x.map((e) => Number(e.textContent)));
  const dates = (id) => page.$$eval(`${card(id)} input`, (x) => x.map((e) => e.value));
  const button = (id, text) => page.$$eval(`${card(id)} button`, (b, t) => b.find((x) => x.textContent.trim().startsWith(t))?.disabled, text);
  const press = (id, text) => page.$$eval(`${card(id)} button`, (b, t) => b.find((x) => x.textContent.trim().startsWith(t)).click(), text);
  const trDate = (ymd) => ymd.split('-').reverse().join('.');
  const setDate = async (id, index, value) => {
    const input = (await page.$$(`${card(id)} input`))[index];
    await input.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    if (value) await input.type(value);
  };
  const waitFile = async (re) => {
    for (let i = 0; i < 100; i++) {
      const name = fs.readdirSync(downloads).find((x) => re.test(x));
      if (name) return fs.readFileSync(path.join(downloads, name));
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`dosya inmedi: ${re}`);
  };
  let base;

  await step('Menüden açılır: başlık, iki kart, içinde bulunulan dönem ve gerçek sayılar', async () => {
    T = (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'danisman@ods.edu.tr', password: 'Demo1234' }) })).json()).token;
    base = await get();
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.login('danisman@ods.edu.tr');
    await h.click('Raporlarım', 'nav a');
    for (const t of ['Danışmanlık faaliyetlerinizi, öğrenci durumlarını ve görüşme kayıtlarınızı raporlayın.', 'Dönem Danışmanlık Raporu', 'Görüşme Listesi', 'Rapor Dönemi', 'Bu Dönem', 'Önceki Dönem', 'Bu Akademik Yıl', 'Toplam Öğrenci', 'Formu Tamamlayan', 'Gerçekleşen Görüşmeler', 'Bekleyen Görüşme Talepleri', 'Rapor Tarih Aralığı', 'Raporu İndir (PDF)', 'Excel raporunda yer alacak bilgiler', 'Excel’i İndir']) await h.waitText(t);
    await settle();
    if ((await page.$$('[data-report]')).length !== 2) throw new Error('iki kart olmalı');
    const columns = await page.$$eval(`${card('gorusme-listesi')} [data-columns] li`, (x) => x.map((e) => e.textContent));
    if (columns.join() !== 'Tarih,Öğrenci,Öğrenci No,Konu,Özet,Durum,Talep Eden') throw new Error(`Excel bilgileri: ${columns}`);
    const want = [base.students.total, base.students.complete, base.meetings.done, base.requests.pending];
    if ((await stats()).join() !== want.join()) throw new Error(`sayılar: ${await stats()} / ${want}`);
    for (const id of ['donem-raporu', 'gorusme-listesi']) {
      const d = await dates(id);
      if (d.join() !== [trDate(base.periods.current.from), trDate(base.periods.current.to)].join()) throw new Error(`${id} tarih: ${d}`);
      const active = await page.$$eval(`${card(id)} [aria-pressed=true]`, (x) => x.map((e) => e.textContent));
      if (active.join() !== 'Bu Dönem') throw new Error(`${id} seçili: ${active}`);
    }
    for (const t of ['Kategori', 'Aksiyon', 'Kaydeden', 'Riskli']) if (await h.hasText(t)) throw new Error(`olmaması gereken: ${t}`);
    await h.shot('p21-01-raporlarim');
  });

  await step('Dönem düğmesi yalnızca kendi kartının aralığını ve sayılarını değiştirir', async () => {
    const previous = await get(`?from=${base.periods.previous.from}&to=${base.periods.previous.to}`);
    await press('donem-raporu', 'Önceki Dönem');
    await page.waitForFunction((n) => document.querySelector('[data-report=donem-raporu] [data-stat=done] dd').textContent === String(n) && !document.querySelector('[data-report=donem-raporu] button.btn-primary').disabled, { timeout: 10000 }, previous.meetings.done);
    if ((await dates('donem-raporu'))[0] !== trDate(base.periods.previous.from)) throw new Error('tarih değişmedi');
    if ((await dates('gorusme-listesi'))[0] !== trDate(base.periods.current.from)) throw new Error('diğer kart etkilendi');
    await press('donem-raporu', 'Bu Akademik Yıl');
    await page.waitForFunction((v) => document.querySelector('[data-report=donem-raporu] input').value === v, { timeout: 10000 }, trDate(base.periods.year.from));
  });

  await step('PDF indirilir', async () => {
    await press('donem-raporu', 'Bu Dönem');
    await page.waitForFunction(() => !document.querySelector('[data-report=donem-raporu] button.btn-primary').disabled, { timeout: 10000 });
    await press('donem-raporu', 'Raporu İndir');
    const data = await waitFile(/^danismanlik-raporu-.*\.pdf$/);
    if (data.subarray(0, 4).toString() !== '%PDF') throw new Error('PDF değil');
  });

  await step('Tarih aralığı elle yazılır; hatalı aralık indirmeyi kapatır, kayıtsız aralıkta Excel kapalıdır', async () => {
    await setDate('gorusme-listesi', 0, '01.01.2018');
    await setDate('gorusme-listesi', 1, '31.12.2018');
    await h.waitText('Bu tarih aralığında görüşme kaydı yok.');
    if (!(await button('gorusme-listesi', 'Excel’i İndir'))) throw new Error('kayıt yokken Excel açık');
    if (await page.$$eval(`${card('gorusme-listesi')} [aria-pressed=true]`, (x) => x.length)) throw new Error('özel aralıkta dönem düğmesi seçili');
    await setDate('gorusme-listesi', 1, '31.12.2017');
    await h.waitText('Başlangıç tarihi bitiş tarihinden sonra olamaz.');
    if (!(await button('gorusme-listesi', 'Excel’i İndir'))) throw new Error('hatalı aralıkta Excel açık');
    await setDate('gorusme-listesi', 1, '');
    await h.waitText('Başlangıç ve bitiş tarihini giriniz.');
    await h.shot('p21-02-aralik');
  });

  await step('Kayıt bulunan aralıkta sayı yazar ve Excel iner', async () => {
    const all = await get('?from=2020-01-01&to=2035-12-31');
    if (!all.meetings.total) throw new Error('örnek veride görüşme yok');
    await setDate('gorusme-listesi', 0, '01.01.2020');
    await setDate('gorusme-listesi', 1, '31.12.2035');
    await page.waitForFunction((n) => document.querySelector('[data-record-count]')?.dataset.recordCount === String(n), { timeout: 10000 }, all.meetings.total);
    await press('gorusme-listesi', 'Excel’i İndir');
    const data = await waitFile(/^gorusme-listesi-.*\.xlsx$/);
    if (data.subarray(0, 2).toString() !== 'PK') throw new Error('xlsx değil');
    fs.rmSync(downloads, { recursive: true, force: true });
  });

  await step('375 px taşma ve erişilebilirlik ihlali yok', async () => {
    await press('gorusme-listesi', 'Bu Dönem');
    await settle();
    const v = await h.axe();
    if (v.length) throw new Error(v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; '));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    await h.shot('p21-03-mobil');
    await page.setViewport({ width: 1366, height: 860 });
    if (o.scroll > o.width) throw new Error(`375 px taşma ${o.scroll}px (${o.culprits.join(', ')})`);
  });

  await step('Başka rol bu sayfaya giremez', async () => {
    await h.login('ogrenci@ods.edu.tr');
    await h.goto('/danisman/raporlar');
    if (new URL(page.url()).pathname !== '/ogrenci') throw new Error(`adres: ${page.url()}`);
  });
}
