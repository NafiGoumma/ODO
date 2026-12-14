// Yönetici "Danışmanlar": arama, tablo, ayrıntı ve danışmanın öğrenci listesine geçiş
export const title = 'Yönetici Danışmanlar';

export default async function advisorsPage({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const rows = () => page.$$eval('tbody tr[data-advisor]', (trs) => trs.map((tr) => ({ id: tr.dataset.advisor, cells: [...tr.cells].map((c) => c.textContent.trim()) })));
  const waitMatched = (n) => page.waitForFunction((x) => Number(document.querySelector('[data-matched]')?.textContent.replace(/\D/g, '')) === x, { timeout: 10000 }, n);
  let T;
  let data;
  let target;

  await step('Sayfa menüden açılır: açıklama, toplam, arama ve beş sütun', async () => {
    T = (await call('/auth/login', { method: 'POST', body: { email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'admin' } })).token;
    data = await call('/admin/advisor-directory', { token: T });
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Danışmanlar', 'nav a');
    await page.waitForSelector('tbody tr[data-advisor]');
    await settle();
    for (const t of ['Sistemdeki danışmanları ve öğrenci dağılımını görüntüleyin.', 'Toplam Danışman', 'Danışman Listesi']) await h.waitText(t);
    const head = await page.$$eval('thead th', (els) => els.map((e) => e.textContent.trim()));
    if (head.join('|') !== 'Danışman|Bölüm|Öğrenci Sayısı|Durum|İşlemler') throw new Error(`sütunlar: ${head}`);
    const shown = await rows();
    if (shown.length !== data.advisors.length || shown.some((r, i) => Number(r.cells[2]) !== data.advisors[i].studentCount || r.cells[3] !== data.advisors[i].statusLabel)) throw new Error('tablo veriyle aynı değil');
    if (!(await page.$eval('[data-total]', (e) => e.textContent)).includes(String(data.total))) throw new Error('toplam yanlış');
    for (const t of ['Öğrenci yükü', 'Yoğun', 'Danışmansız öğrenciler', 'Şifre sıfırla', 'Pasifleştir']) if (await h.hasText(t)) throw new Error(`istenmeyen öğe: ${t}`);
    if (await page.$('main select')) throw new Error('fazladan süzgeç var');
    await h.shot('p29-01-liste');
  });

  await step('Ada göre arama; sonuç yoksa mesaj', async () => {
    target = data.advisors.find((a) => a.studentCount > 1);
    const surname = target.name.split(' ').at(-1);
    await page.type('input[type=search]', surname);
    await waitMatched((await call(`/admin/advisor-directory?q=${encodeURIComponent(surname)}`, { token: T })).matched);
    await page.waitForSelector(`tr[data-advisor="${target._id}"]`);
    await page.click('input[type=search]', { clickCount: 3 });
    await page.type('input[type=search]', 'qqzz');
    await h.waitText('Danışman bulunamadı');
    await page.click('input[type=search]', { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await waitMatched(data.total);
    await settle();
  });

  await step('Detayları Gör: bilgiler ve öğrenci sayısı; hesap işlemi yok', async () => {
    await page.click(`tr[data-advisor="${target._id}"] a`);
    await h.waitText('Danışman Detayları');
    for (const t of [target.name, 'Danışman Bilgileri', 'E-posta', 'Telefon', 'Bölüm', 'Öğrencileri', 'Öğrenci Listesini Görüntüle']) await h.waitText(t);
    if (Number(await page.$eval('main [data-count]', (e) => e.textContent)) !== target.studentCount) throw new Error('öğrenci sayısı yanlış');
    if (await page.$('main button, main input, main select')) throw new Error('ayrıntıda işlem öğesi var');
    await settle();
    await h.shot('p29-02-detay');
  });

  await step('Öğrenci listesi Tüm Öğrenciler’de danışman süzgeciyle açılır', async () => {
    await h.click('Öğrenci Listesini Görüntüle', 'main a');
    await page.waitForSelector('tbody tr[data-student]');
    await waitMatched(target.studentCount);
    await settle();
    if (!page.url().includes(`advisor=${target._id}`)) throw new Error(page.url());
    const shown = await page.$$eval('tbody tr[data-student]', (trs) => trs.map((tr) => tr.cells[3].textContent.replace(/^Danışman: /, '').trim()));
    if (!shown.length || shown.some((n) => n !== target.name)) throw new Error(`başka danışman: ${shown}`);
    const picked = await page.evaluate(() => [...document.querySelectorAll('form label')].find((x) => x.querySelector(':scope > .label')?.textContent === 'Danışman').querySelector('select').value);
    if (picked !== target._id) throw new Error('süzgeç kutusu seçili değil');
    await h.shot('p29-03-ogrenciler');
  });

  await step('375 px kart görünümü; taşma ve erişilebilirlik ihlali yok', async () => {
    for (const p of ['/admin/danismanlar', `/admin/danismanlar/${target._id}`]) {
      await h.goto(p);
      await settle();
      const issues = await h.axe();
      if (issues.length) throw new Error(`${p}: ${JSON.stringify(issues)}`);
    }
    await page.setViewport({ width: 375, height: 800 });
    await h.goto('/admin/danismanlar');
    await page.waitForSelector('[data-advisor-card]', { visible: true });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p29-04-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
