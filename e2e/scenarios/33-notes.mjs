// Danışman notlarının devri: danışman üniversitede değişince yeni danışman önceki danışmanın bütün notlarını
// (özel notlar dâhil) yazanın adıyla görür ve değiştiremez.
export const title = 'Danışman notlarının devri';

export default async function notes({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  const login = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234', ...(email === 'bolumbaskani@ods.edu.tr' && { role: 'admin' }) } })).data.token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const openStudent = async (name) => {
    await h.goto('/danisman/ogrenciler');
    await page.waitForSelector('tbody tr[data-student]');
    await h.click(name, 'tbody button');
    await page.waitForSelector('[data-notes]');
    await settle();
  };
  const noteTitles = () => page.$$eval('[data-note] button span:first-child', (els) => els.map((e) => e.textContent.trim()));

  await step('Mevcut danışman: bütün görüşmeler ve notlar; özel not açılır', async () => {
    await h.login('danisman@ods.edu.tr');
    await openStudent('Ali Demir');
    for (const t of ['Görüşmeler ve Notlar', 'Danışman geçmişi']) await h.waitText(t);
    const first = await page.$('[data-note] button:not([disabled])');
    await first.click();
    await h.waitText('Notu yazan: ');
    await h.waitText('bölüm başkanı görebilir');
    if (await h.hasText('önceki danışman')) throw new Error('önceki danışman etiketi görünüyor');
    await page.keyboard.press('Escape');
  });

  await step('Danışman üniversitede değişir; yeni danışman önceki danışmanın notlarını adıyla görür', async () => {
    const admin = await login('bolumbaskani@ods.edu.tr');
    await stack.sync();
    const studentNo = (await call('/admin/directory?q=Ali Demir', { token: admin })).data.students.find((s) => s.name === 'Ali Demir').studentNo;
    if (!(await stack.moveAtUniversity(studentNo, 'danisman2@ods.edu.tr'))) throw new Error('üniversitede değiştirilemedi');
    const sync = await stack.sync();
    if (sync.advisorChanged !== 1) throw new Error(JSON.stringify(sync));
    await h.logout();
    await h.login('danisman2@ods.edu.tr');
    await openStudent('Ali Demir');
    await h.waitText('(önceki danışman)');
    await h.waitText('Mehmet Yılmaz');
    const first = await page.$('[data-note] button:not([disabled])');
    await first.click();
    await h.waitText('yalnızca görüntülenebilir');
    await h.waitText('Danışman notu');
    await h.shot('p33-01-onceki-notlar');
  });

  await step('Önceki danışmanın notu değiştirilemez: düzenleme düğmesi yok', async () => {
    const buttons = await page.$$eval('[role=dialog] button', (b) => b.map((x) => x.textContent.trim()));
    if (buttons.some((t) => /Düzenle|Kaydet|Sil/.test(t))) throw new Error(`düğmeler: ${buttons}`);
    if ((await noteTitles()).length < 1) throw new Error('görüşme yok');
    await page.keyboard.press('Escape');
  });

  await step('Eski danışman öğrenciyi ve notları göremez', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.goto('/danisman/ogrenciler');
    await page.waitForSelector('tbody tr[data-student]');
    if (await h.hasText('Ali Demir')) throw new Error('eski danışman öğrenciyi hâlâ görüyor');
    const t1 = await login('danisman@ods.edu.tr');
    const studentId = (await call('/admin/directory?q=Ali Demir', { token: await login('bolumbaskani@ods.edu.tr') })).data.students[0]._id;
    if ((await call(`/danisman/students/${studentId}/notes`, { token: t1 })).status !== 404) throw new Error('eski danışman notları açabiliyor');
  });

  await step('Erişilebilirlik ve 375 px (yeni danışmanın öğrenci penceresi)', async () => {
    await h.logout();
    await h.login('danisman2@ods.edu.tr');
    await page.setViewport({ width: 375, height: 800 });
    await openStudent('Ali Demir');
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p33-02-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
