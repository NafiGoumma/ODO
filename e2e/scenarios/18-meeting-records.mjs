// Görüşmelerim: tablo, arama, süzgeçler, sayfalama, Excel, satırdan ayrıntıya geçiş ve yeni görüşme
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addPastMeetings } from '../lib/records.mjs';

export const title = 'Görüşmelerim: kayıt tablosu, süzgeçler, Excel ve yeni görüşme';

export default async function meetingRecords({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const count = () => page.$eval('[data-matched]', (e) => Number(e.textContent.replace(/\D/g, '')));
  const waitCount = (n) => page.waitForFunction((x) => document.querySelector('[data-matched]')?.textContent.replace(/\D/g, '') === String(x), { timeout: 10000, polling: 200 }, n);
  const setField = (labelText, value) => page.evaluate((l, v) => {
    const el = [...document.querySelectorAll('section[aria-label="Arama ve Filtreleme"] label')].find((x) => x.querySelector('.label').textContent === l).querySelector('input, select');
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, labelText, value);
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-gorusme-'));
  let T;
  let total;

  await step('Başlık, düğmeler, süzgeçler ve istenen sütunlar; kayıt sayısı ve sayfalama', async () => {
    T = (await call('/auth/login', { method: 'POST', body: { email: 'danisman@ods.edu.tr', password: 'Demo1234' } })).token;
    const ids = (await call('/danisman/my-students/selection', { token: T })).students.map((s) => s._id);
    await addPastMeetings(stack, 'danisman@ods.edu.tr', Array.from({ length: 12 }, (_, i) => ({ studentIds: [ids[i % ids.length]], scheduledAt: new Date(Date.UTC(2026, 5, i + 1, 7)), topic: i % 2 ? 'personal' : 'academic', summary: `Örnek özet ${i + 1}` })));
    total = (await call('/advising/records', { token: T })).total;
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.login('danisman@ods.edu.tr');
    await h.click('Görüşmelerim', 'nav a');
    for (const t of [`Öğrencilerinizle yaptığınız görüşmelerin kayıtları (${total}).`, 'Excel’e Aktar', 'Yeni Görüşme', 'Arama ve Filtreleme', 'Görüşme Kayıtları', `${total} kayıttan 1–10 arası gösteriliyor`]) await h.waitText(t);
    const heads = await page.$$eval('thead th', (th) => th.map((x) => x.textContent.replace(/[↓↑]/, '').trim()));
    const want = ['Tarih', 'Öğrenci', 'Talep Eden', 'Konu', 'Özet', 'Durum', 'Paylaşım'];
    if (JSON.stringify(heads) !== JSON.stringify(want)) throw new Error(`sütunlar: ${heads}`);
    if ((await page.$$('tbody tr')).length !== 10) throw new Error('sayfa boyutu');
    await settle();
    await h.shot('p18-01-kayitlar');
    await page.click('nav[aria-label="Sayfalama"] button[aria-label="Sonraki sayfa"]');
    await h.waitText(`${total} kayıttan 11–${Math.min(20, total)} arası gösteriliyor`);
    await page.click('nav[aria-label="Sayfalama"] button[aria-label="Önceki sayfa"]');
    await h.waitText(`${total} kayıttan 1–10 arası gösteriliyor`);
  });

  await step('Arama, konu, durum ve tarih süzgeçleri; tarih sütunu sıralar', async () => {
    const api = async (q) => (await call(`/advising/records?${q}`, { token: T })).matched;
    await setField('Öğrenci', 'ali');
    await waitCount(await api('q=ali'));
    await setField('Konu', 'Kişisel');
    await waitCount(await api(`q=ali&subject=${encodeURIComponent('Kişisel')}`));
    await setField('Öğrenci', '');
    await setField('Konu', '');
    await waitCount(total);
    await setField('Durum', 'cancelled');
    await waitCount(await api('state=cancelled'));
    await setField('Durum', '');
    await setField('Başlangıç', '2026-06-03');
    await setField('Bitiş', '2026-06-05');
    await waitCount(3);
    await setField('Başlangıç', '');
    await setField('Bitiş', '');
    await waitCount(total);
    const firstDate = () => page.$eval('tbody tr td a', (a) => a.textContent);
    const newest = await firstDate();
    await h.click('Tarih', 'thead button');
    await page.waitForFunction((x) => document.querySelector('tbody tr td a')?.textContent !== x, { timeout: 10000, polling: 200 }, newest);
    await h.click('Tarih', 'thead button');
    await page.waitForFunction((x) => document.querySelector('tbody tr td a')?.textContent === x, { timeout: 10000, polling: 200 }, newest);
  });

  await step('Excel dosyası iner', async () => {
    await h.click('Excel’e Aktar', 'button');
    let file;
    for (let i = 0; i < 60 && !file; i++) {
      await new Promise((r) => setTimeout(r, 250));
      file = fs.readdirSync(downloads).find((x) => /^gorusmelerim-.*\.xlsx$/.test(x));
    }
    if (!file || fs.readFileSync(path.join(downloads, file)).subarray(0, 2).toString() !== 'PK') throw new Error('xlsx inmedi');
    fs.rmSync(downloads, { recursive: true, force: true });
  });

  await step('Satıra tıklamak ayrıntıyı açar; geri bağlantısı listeye döner', async () => {
    const id = await page.$eval('tbody tr', (tr) => tr.dataset.record);
    await page.click('tbody tr td:nth-child(4)');
    await h.waitText('Görüşme Detayları');
    if (!page.url().endsWith(`/danisman/gorusmeler/${id}`)) throw new Error(page.url());
    for (const t of ['Talep eden', 'Paylaşım']) await h.waitText(t);
    await h.click('Görüşmelerim', 'main a');
    await h.waitText('Görüşme Kayıtları');
  });

  await step('Başka sayfadan "görüşme planla" bağlantısı formu öğrenci seçili açar', async () => {
    const ali = (await call('/danisman/my-students/selection', { token: T })).students.find((s) => s.name === 'Ali Demir');
    await h.goto(`/danisman/gorusmeler?ogrenci=${ali._id}`);
    await page.waitForSelector('[data-new-meeting] button[aria-label="Ali Demir seçimden çıkar"]');
    await h.click('İptal', '[data-new-meeting] button');
  });

  await step('Erişilebilirlik ihlali yok; 1366 px tablo sığar, 375 px sayfa taşmaz', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await h.goto('/danisman/gorusmeler');
      await page.waitForSelector('tbody tr');
      await settle();
      const o = await h.overflowX();
      if (o.scroll > o.width + 1) bad.push(`${width}px taşma: ${o.culprits.join(', ')}`);
      const inner = await page.$eval('[aria-label="Görüşme tablosu"]', (e) => [e.scrollWidth, e.clientWidth]);
      if (width === 1366 && inner[0] > inner[1] + 1) bad.push(`tablo ${inner[0]}px, alan ${inner[1]}px`);
      for (const v of await h.axe()) bad.push(`${width}: ${v.id} ${v.nodes[0]}`);
      await h.shot(`p18-02-${width}`);
    }
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
