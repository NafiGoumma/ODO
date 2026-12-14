// Bölüm başkanının Üniversite Bağlantısı: salt okunur; deneme servisi uyarısı, eşitleme geçmişi, danışmanın üniversiteden
// değişmesi, servis kesintisi, yetki ve telefon görünümü. Eşitleme düğmesi ve "Danışman Atama" sayfası yoktur.
export const title = 'Yönetici Üniversite Bağlantısı';

export default async function university({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 15000 }).catch(() => {});
  const reload = async () => { await h.goto('/admin/universite'); await page.waitForSelector('tbody tr[data-run]'); await settle(); };
  const runs = () => page.$$eval('tbody tr[data-run]', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
  let T;

  await step('Menüde Üniversite Bağlantısı var, Danışman Atama yok; eski adres ana sayfaya döner', async () => {
    T = (await call('/auth/login', { method: 'POST', body: { email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'admin' } })).data.token;
    await h.login('bolumbaskani@ods.edu.tr');
    const menu = await page.$$eval('nav a', (a) => a.map((x) => x.textContent.trim()));
    if (menu.some((t) => t.includes('Danışman Atama')) || !menu.some((t) => t.includes('Üniversite Bağlantısı'))) throw new Error(`menü: ${menu}`);
    await h.goto('/admin/atama');
    await page.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  });

  await step('Sayfa: açıklama, deneme servisi uyarısı, bağlantı durumu, boş geçmiş', async () => {
    await h.click('Üniversite Bağlantısı', 'nav a');
    for (const t of ['danışmanları üniversite sisteminden gelir', 'deneme üniversite servisi', 'Bağlantı', 'Ayarlı', 'Otomatik Eşitleme', 'Kapalı', 'Henüz yapılmadı', 'Henüz eşitleme yapılmadı.']) await h.waitText(t);
    await h.shot('p30-01-bos');
  });

  await step('Eşitleme düğmesi yok; çalışan eşitleme geçmişte görünür', async () => {
    if (await h.hasText('Şimdi Eşitle')) throw new Error('eşitleme düğmesi duruyor');
    if ((await call('/admin/university/sync', { method: 'POST', token: T, body: {} })).status !== 404) throw new Error('eşitleme ucu duruyor');
    await stack.sync();
    await reload();
    const list = await runs();
    if (list.length !== 1 || !list[0][1]) throw new Error(JSON.stringify(list));
    if (!list[0][2].includes('Başarılı') || !/(^|: )0$/.test(list[0][3])) throw new Error(`satır: ${list[0]}`);
  });

  await step('Danışman üniversitede değişince eşitleme ayrıntısında önceki ve yeni danışman', async () => {
    const student = (await call('/admin/directory?q=233010001', { token: T })).data.students[0];
    const before = student.advisor.name;
    if (!(await stack.moveAtUniversity(student.studentNo, 'danisman2@ods.edu.tr'))) throw new Error('üniversitede değiştirilemedi');
    await stack.sync();
    await reload();
    if (!/(^|: )1$/.test((await runs())[0][3])) throw new Error(`satır: ${(await runs())[0]}`);
    await page.click('tbody tr[data-run] button');
    await page.waitForSelector('[data-sync-details] dl');
    await settle();
    for (const t of ['Eşitleme Detayları', 'Bölümünüzde Danışmanı Değişen Öğrenciler', student.name, student.studentNo, before, 'Önceki danışmanın görüşme kayıtları ve notları silinmez.']) await h.waitText(t);
    const after = (await call(`/admin/directory/${student._id}`, { token: T })).data.student.advisor.name;
    if (after === before) throw new Error('ÖDO’da danışman değişmedi');
    await h.shot('p30-02-ayrinti');
    await h.click('Kapat', '[role=dialog] button');
  });

  await step('Servis kesintisi: başarısız kayıt ve neden; sistem çalışır', async () => {
    await stack.uni('/deneme/durum', { method: 'PUT', body: { kapali: true } });
    await stack.sync();
    await reload();
    if (!(await runs())[0][2].includes('Başarısız')) throw new Error('başarısız satırı yok');
    await stack.uni('/deneme/durum', { method: 'PUT', body: { kapali: false } });
    if ((await call('/admin/directory', { token: T })).status !== 200) throw new Error('liste açılmadı');
  });

  await step('Danışman bu sayfayı göremez; erişilebilirlik ve 375 px', async () => {
    const advisor = (await call('/auth/login', { method: 'POST', body: { email: 'danisman@ods.edu.tr', password: 'Demo1234' } })).data.token;
    if ((await call('/admin/university', { token: advisor })).status !== 403) throw new Error('danışman erişti');
    await h.goto('/admin/universite');
    await page.waitForSelector('tbody tr[data-run]');
    await settle();
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p30-03-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
