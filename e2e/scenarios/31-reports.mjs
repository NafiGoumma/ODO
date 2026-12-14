// Yönetici Raporlar: beş rapor tek sayfada, süzgeçler, Excel indirme ve durum iletileri
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Yönetici Raporlar';

export default async function adminReports({ page, h, step, stack }) {
  const call = async (p, token) => (await fetch(stack.apiUrl + p, { headers: { Authorization: `Bearer ${token}` } })).json();
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ods-rapor-'));
  const files = () => fs.readdirSync(folder).filter((f) => f.endsWith('.xlsx'));
  const download = async (key, name) => {
    await page.click(`[data-report="${key}"] button.btn-primary`);
    await page.waitForFunction((k) => /indirildi: \d/.test(document.querySelector(`[data-report="${k}"]`).textContent), { timeout: 15000 }, key);
    const end = Date.now() + 10000;
    while (!files().some((f) => name.test(f)) && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
    if (!files().some((f) => name.test(f))) throw new Error(`dosya yok: ${name} / ${files()}`);
  };
  const choose = (key, filter, value) => page.select(`[data-report="${key}"] select[data-filter="${filter}"]`, value);
  let advisor;

  await step('Beş rapor tek sayfada; sekme yok', async () => {
    const T = (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'admin' }) })).json()).token;
    advisor = (await call('/admin/reports/options', T)).advisors.find((a) => a.name.includes('Mehmet Yılmaz'));
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Raporlar', 'nav a');
    await page.waitForSelector('[data-report="year"]');
    await settle();
    for (const t of ['Öğrenci ve danışman verilerini raporlayın ve Excel formatında dışa aktarın.', '1. Tüm Öğrenciler', '2. Danışman Öğrenci Listesi', '3. Bilgi Formu Durumu', '4. Görüşme Listesi', '5. Akademik Yıl Raporu']) await h.waitText(t);
    const labels = await page.$$eval('[data-report]', (s) => s.map((x) => [...x.querySelectorAll('.label')].map((l) => l.textContent).join(' · ')));
    const expected = ['Sınıf · Danışman', 'Danışman · Akademik Yıl', 'Sınıf · Danışman · Form Durumu', 'Danışman · Başlangıç Tarihi · Bitiş Tarihi · Görüşme Durumu', 'Akademik Yıl'];
    if (labels.join('|') !== expected.join('|')) throw new Error(labels.join('|'));
    if (await page.$('main [role=tab]')) throw new Error('sekme var');
    if ((await page.$$('main [data-report] button.btn-primary')).length !== 5) throw new Error('beş indirme düğmesi yok');
    await h.shot('p31-01-raporlar');
  });

  await step('Her rapor Excel indirir; dosya adları', async () => {
    const client = await page.createCDPSession();
    await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await download('students', /^Tum_Ogrenciler_\d{4}-\d{4}\.xlsx$/);
    if (!(await page.$eval('[data-report="advisor"] button.btn-primary', (b) => b.disabled))) throw new Error('danışman seçmeden açık');
    await h.waitText('Bu rapor için danışman seçin.');
    await choose('advisor', 'advisor', advisor._id);
    await download('advisor', /^Danisman_Ogrenci_Listesi\.xlsx$/);
    await choose('forms', 'form', 'incomplete');
    await download('forms', /^Bilgi_Formu_Durumu\.xlsx$/);
    await download('meetings', /^Gorusme_Listesi\.xlsx$/);
    await download('year', /^Akademik_Yil_Raporu\.xlsx$/);
    await h.shot('p31-02-indirildi');
  });

  await step('Kayıt yoksa ileti ve yeniden deneme', async () => {
    const set = async (index, value) => {
      const input = (await page.$$('[data-report="meetings"] input'))[index];
      await input.click({ clickCount: 3 });
      await input.type(value);
      await page.keyboard.press('Tab');
    };
    await set(0, '01.01.2019');
    await set(1, '31.01.2019');
    await page.click('[data-report="meetings"] button.btn-primary');
    await h.waitText('Rapor için kayıt bulunamadı');
    await h.waitText('Tekrar dene');
  });

  await step('İndirme Ana Sayfa’da görünür; 375 px taşma ve erişilebilirlik ihlali yok', async () => {
    await h.click('Ana Sayfa', 'nav a');
    await h.waitText('Akademik Yıl Raporu dışa aktarıldı');
    await h.goto('/admin/raporlar');
    await page.waitForSelector('[data-report="year"]');
    await settle();
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p31-03-telefon');
    await page.setViewport({ width: 1366, height: 860 });
    fs.rmSync(folder, { recursive: true, force: true });
  });
}
