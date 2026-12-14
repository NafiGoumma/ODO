// Faz 3: Bölüm başkanı üst çubuktaki düğmeyle Yönetici Paneli ↔ Danışman Paneli arasında geçer; oturum kapanmaz,
// şifre sorulmaz. Düğme yalnızca bölüm başkanında görünür.
export const title = 'Bölüm başkanı panel geçişi';

export default async function switchPanel({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const menu = () => page.$$eval('aside nav a', (a) => a.map((x) => x.textContent.trim()));
  const go = async (to) => {
    await page.click(`[data-switch-panel="${to}"]`);
    await page.waitForFunction((p) => location.pathname === p, { timeout: 10000 }, to === 'admin' ? '/admin' : '/danisman');
    await settle();
  };

  await step('Yönetici olarak giren başkan "Danışman Paneline Geç" ile danışman paneline geçer', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    if (!page.url().endsWith('/admin')) throw new Error(`başlangıç: ${page.url()}`);
    await page.waitForSelector('[data-switch-panel="danisman"]');
    await h.waitText('Danışman Paneline Geç');
    await go('danisman');
    const m = await menu();
    if (!m.some((t) => t.includes('Öğrencilerim')) || m.some((t) => t.includes('Tüm Öğrenciler'))) throw new Error(`menü: ${m}`);
    if ((await h.me()).role !== 'danisman') throw new Error('rol değişmedi');
    if (page.url().includes('/giris')) throw new Error('oturum kapandı');
  });

  await step('Geri "Yönetici Paneline Geç"; sayfa yenilenince seçilen panel korunur', async () => {
    await page.waitForSelector('[data-switch-panel="admin"]');
    await go('admin');
    if (!(await menu()).some((t) => t.includes('Tüm Öğrenciler'))) throw new Error('yönetici menüsü yok');
    await page.reload({ waitUntil: 'networkidle0' });
    if ((await h.me()).role !== 'admin' || !page.url().endsWith('/admin')) throw new Error('yenileme sonrası panel değişti');
    await h.shot('p37-01-yonetici');
  });

  await step('Başkan olmayan danışmanda ve öğrencide düğme yok', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await settle();
    if (await page.$('[data-switch-panel]')) throw new Error('danışmanda düğme var');
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await settle();
    if (await page.$('[data-switch-panel]')) throw new Error('öğrencide düğme var');
  });

  await step('375 px: düğme simgeyle görünür, erişilebilir adı var, taşma yok', async () => {
    await h.logout();
    await page.setViewport({ width: 375, height: 800 });
    await h.login('bolumbaskani@ods.edu.tr');
    await page.waitForSelector('[data-switch-panel="danisman"]');
    const name = await page.$eval('[data-switch-panel="danisman"]', (b) => b.textContent.trim());
    if (!name.includes('Danışman Paneline Geç')) throw new Error(`ad: ${name}`);
    await go('danisman');
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p37-02-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
