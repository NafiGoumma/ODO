// Yönetici İşlem Geçmişi (salt okunur): kartlar, süzgeçler, ayrıntı; geri alma yoktur (danışman üniversiteden gelir).
// Eski danışman ve geri alma kayıtlarının tarihçe olarak görünmesi sunucu testinde (p31) denetlenir.
export const title = 'Yönetici İşlem Geçmişi';

export default async function operations({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const rows = () => page.$$eval('tbody tr[data-operation]', (trs) => trs.map((tr) => ({ id: tr.dataset.operation, cells: [...tr.cells].map((c) => c.textContent.trim()) })));
  const stat = (k) => page.$eval(`[data-stat=${k}] p`, (e) => Number(e.textContent.replace(/\D/g, '')));
  const open = async (id) => { await page.click(`tr[data-operation="${id}"] button`); await page.waitForSelector('[data-details] dl'); await settle(); };
  const close = () => h.click('Kapat', '[role=dialog] button');
  let T;

  await step('Boş durum, başlık, açıklama ve üst çubuk', async () => {
    T = (await call('/auth/login', { method: 'POST', body: { email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'admin' } })).token;
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('İşlem Geçmişi', 'nav a');
    await h.waitText('Henüz işlem bulunmuyor.');
    for (const t of ['Sistemde gerçekleştirilen önemli işlemleri ve işlem detaylarını görüntüleyebilirsiniz.', 'Toplam İşlem', 'Bugünkü İşlemler', 'ÖDO', 'Prof. Dr. Leyla Tan', 'Bölüm Başkanı', 'Çıkış Yap']) await h.waitText(t);
    if (await h.hasText('geri alma geçmişini')) throw new Error('eski açıklama');
    if (!(await page.$('header [data-logout]'))) throw new Error('üst çubukta çıkış yok');
  });

  await step('İşlemler tabloda görünür; arama ve süzgeçler', async () => {
    const post = (p, body) => fetch(`${stack.apiUrl}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${T}` }, body: JSON.stringify(body) });
    await post('/admin/reports/students.xlsx', {});
    await post('/admin/directory/export.xlsx', { scope: 'all', columns: ['name', 'studentNo'] });
    await h.goto('/admin/denetim');
    await page.waitForSelector('tbody tr[data-operation]');
    await settle();
    const head = await page.$$eval('thead th', (els) => els.map((e) => e.textContent.trim()));
    if (head.join('|') !== 'İşlem|İşlemi Yapan|Tarih|Etkilenen Kayıt|Durum|İşlemler') throw new Error(`sütunlar: ${head}`);
    const shown = await rows();
    if (shown.length !== 2 || shown.some((r) => r.cells[0] !== 'Excel Dışa Aktarma' || r.cells[4] !== 'Başarılı')) throw new Error(JSON.stringify(shown));
    if ((await stat('total')) !== 2 || (await stat('today')) !== 2) throw new Error('kartlar');
    const statuses = await page.$$eval('main select', (sel) => sel.map((s) => [...s.options].map((o) => o.textContent)).find((o) => o.includes('Başarısız')));
    if (statuses.includes('Geri Alınamaz')) throw new Error(`durumlar: ${statuses}`);
    await page.type('input[type=search]', 'Öğrenci Listesi');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-operation]').length === 1, { timeout: 10000 });
    await page.click('input[type=search]', { clickCount: 3 });
    await page.type('input[type=search]', 'qqzz');
    await h.waitText('İşlem bulunamadı.');
    await h.click('Filtreleri sıfırla', 'main button');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-operation]').length === 2, { timeout: 10000 });
    await h.shot('p32-01-liste');
  });

  await step('Ayrıntı salt okunur: geri alma düğmesi yok', async () => {
    await open((await rows())[0].id);
    for (const t of ['İşlem Detayları', 'İşlem ID', 'İşlemi Yapan', 'İşlem Tarihi', 'Rapor Adı', 'Kayıt Sayısı', 'Kullanılan Filtreler']) await h.waitText(t);
    const buttons = await page.$$eval('[role=dialog] button', (b) => b.map((x) => x.textContent.trim()));
    if (buttons.some((t) => /Geri Al/.test(t))) throw new Error(`düğmeler: ${buttons}`);
    await h.shot('p32-02-ayrinti');
    await close();
  });

  await step('Hata ve yeniden deneme; 375 px taşma ve erişilebilirlik ihlali yok', async () => {
    await h.goto('/admin/denetim');
    await page.waitForSelector('tbody tr[data-operation]');
    await settle();
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p32-04-telefon');
    await page.setViewport({ width: 1366, height: 860 });
    let blocked = true;
    await page.setRequestInterception(true);
    page.on('request', (r) => (blocked && /\/api\/admin\/operations\?/.test(r.url()) ? r.abort('blockedbyclient') : r.continue()));
    await h.goto('/admin/denetim');
    await h.waitText('Tekrar Dene');
    blocked = false;
    await h.click('Tekrar Dene', 'main button');
    await page.waitForSelector('tbody tr[data-operation]');
  });
}
