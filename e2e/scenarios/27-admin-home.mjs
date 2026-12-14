// Yönetici Ana Sayfa: kartlar ve yerleşim, Öğrenci Durumu, Son İşlemler, yenilenme ve düzeyler
export const title = 'Yönetici Ana Sayfa';

export default async function adminHome({ page, h, step, stack }) {
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234', ...(email === 'bolumbaskani@ods.edu.tr' && { role: 'admin' }) } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const cards = () => page.$$eval('[data-stat]', (els) => els.map((e) => {
    const box = e.getBoundingClientRect();
    return { key: e.dataset.stat, text: e.lastElementChild.textContent, value: Number(e.children[1].textContent.replace(/\D/g, '')), icon: Boolean(e.querySelector('svg')), top: Math.round(box.top), height: Math.round(box.height) };
  }));
  // Her satırdaki kart sayısı
  const rows = async () => Object.values((await cards()).reduce((all, c) => ({ ...all, [c.top]: (all[c.top] || 0) + 1 }), {})).join('+');
  const titles = () => page.$$eval('[data-activity] p:first-child', (els) => els.map((e) => e.textContent));
  let T;

  await step('Ana Sayfa dört kartı, Öğrenci Durumu’nu ve Son İşlemler’i gösterir', async () => {
    T = await token('bolumbaskani@ods.edu.tr');
    const { stats } = await call('/admin/home', { token: T });
    await h.login('bolumbaskani@ods.edu.tr');
    for (const t of ['Ana Sayfa', 'Bilgisayar Mühendisliği · öğrenci ve danışman durumu', 'Öğrenci Durumu', 'Son İşlemler', 'ÖDO']) await h.waitText(t);
    await page.waitForSelector('[data-stat=students]');
    const shown = await cards();
    const names = shown.map((c) => c.text).join('|');
    if (names !== 'Toplam Öğrenci|Toplam Danışman|Formu Tamamlayan|Formu Eksik Olan') throw new Error(names);
    if (await h.hasText('Danışmansız')) throw new Error('danışmansız kartı duruyor');
    if (shown.some((c) => c.value !== stats[c.key] || !c.icon)) throw new Error(`kartlar: ${JSON.stringify(shown)} / ${JSON.stringify(stats)}`);
    const order = await page.$$eval('main h1, main [data-stat=students], main #ogrenci-durumu, main #son-islemler', (els) => els.map((e) => e.id || e.dataset.stat || e.tagName));
    if (order.join() !== 'H1,students,ogrenci-durumu,son-islemler') throw new Error(`sıra: ${order}`);
    for (const t of ['İşlem bekleyenler', 'Danışman yükü', 'Sistem araçları', 'Profil doluluğu', 'Dönem onayı', 'Yönetim merkezi', 'Yönetim Merkezi']) if (await h.hasText(t)) throw new Error(`eski öğe duruyor: ${t}`);
    const form = await page.$$eval('[data-form] dd', (els) => els.map((e) => e.textContent));
    const share = (n) => (stats.students ? Math.round((n / stats.students) * 1000) / 10 : 0).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    if (!form[0].includes(`${stats.formComplete} – %${share(stats.formComplete)}`) || !form[1].startsWith(`${stats.formMissing} – %`)) throw new Error(`öğrenci durumu: ${form}`);
    await settle();
    await h.shot('p27-01-ana-sayfa');
  });

  await step('Kartlar geniş ekranda 4, orta ekranda ve telefonda 2+2; yükseklikler eşit', async () => {
    for (const [width, expected] of [[1366, '4'], [900, '2+2'], [375, '2+2']]) {
      await page.setViewport({ width, height: 860 });
      await settle();
      const got = await rows();
      if (got !== expected) throw new Error(`${width}px: ${got}, beklenen ${expected}`);
      const heights = (await cards()).map((c) => c.height);
      if (Math.max(...heights) - Math.min(...heights) > 1) throw new Error(`${width}px yükseklik: ${heights}`);
      const o = await h.overflowX();
      if (o.scroll > o.width + 1) throw new Error(`${width}px taşma: ${o.culprits}`);
      await h.shot(`p27-02-${width}`);
    }
    await page.setViewport({ width: 1366, height: 860 });
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
  });

  await step('Açık sayfa yeni işlemi kendiliğinden gösterir', async () => {
    const done = await fetch(`${stack.apiUrl}/admin/reports/students.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${T}` }, body: '{}' });
    if (!done.ok) throw new Error(`rapor: ${done.status}`);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await h.waitText('Excel’e Aktarıldı');
    const list = await titles();
    if (list[0] !== 'Excel’e Aktarıldı' || list.length > 5) throw new Error(`işlemler: ${list}`);
    const time = await page.$eval('[data-activity] time', (e) => e.textContent);
    if (!/^\d{2}:\d{2}$/.test(time)) throw new Error(`saat: ${time}`);
    await h.shot('p27-03-son-islemler');
  });

  await step('Tümünü Gör İşlem Geçmişi’ni açar', async () => {
    await h.click('Tümünü Gör', 'main a');
    await h.waitText('önemli işlemleri ve işlem detaylarını görüntüleyebilirsiniz');
    if (!page.url().endsWith('/admin/denetim')) throw new Error(page.url());
  });

  await step('Aynı hesap “Danışman” türüyle girince yönetici sayfaları açılmaz', async () => {
    const asAdvisor = (await call('/auth/login', { method: 'POST', body: { email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'danisman' } })).token;
    const r = await fetch(`${stack.apiUrl}/admin/home`, { headers: { Authorization: `Bearer ${asAdvisor}` } });
    if (r.status !== 403) throw new Error(`danışman oturumu: ${r.status}`);
  });
}
