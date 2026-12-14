// Faz 2: Üniversite Bağlantısı → Bağlantı Ayarları. Bölüm başkanı adresi, zaman aşımını ve gece saatini panelden
// değiştirir; kaydetmeden önce bağlantı denenir; izin verilmeyen sunucu reddedilir; "Varsayılana dön" .env'e döner.
// Yığın deneme üniversite servisiyle çalışır (adresi .env'den gelir).
export const title = 'Üniversite bağlantı ayarları panelden';

export default async function universitySettings({ page, h, step, stack }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 15000 }).catch(() => {});
  const card = '[data-settings]';
  const text = () => page.$eval(card, (e) => e.textContent);
  const fill = async (name, value) => {
    await page.click(`${card} [name="${name}"]`, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    if (value) await page.type(`${card} [name="${name}"]`, value);
  };
  const button = (label) => h.click(label, `${card} button`);
  const alertText = () => page.waitForSelector(`${card} [role="status"].animate-fade, ${card} [role="alert"]`, { timeout: 15000 }).then((el) => el.evaluate((e) => e.textContent));
  const api = async (p) => {
    const t = (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bolumbaskani@ods.edu.tr', password: 'Demo1234', role: 'admin' }) })).json()).token;
    return (await fetch(stack.apiUrl + p, { headers: { Authorization: `Bearer ${t}` } })).json();
  };

  await step('Kart: uyarı, salt okunur sağlayıcı, .env adresi; anahtar gösterilmez', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.goto('/admin/universite');
    await page.waitForSelector(`${card} input[name="baseUrl"]`);
    await settle();
    const t = await text();
    for (const w of ['Bağlantı Ayarları', 'Bu ayar bütün bölümleri etkiler', 'Deneme servisi sözleşmesi', 'yalnızca sunucu ayarından değişir', 'sunucu ayarı (.env)', 'Panelden henüz değişiklik yapılmadı']) if (!t.includes(w)) throw new Error(`eksik: ${w}`);
    const url = await page.$eval(`${card} [name="baseUrl"]`, (e) => e.value);
    if (url !== stack.university.url) throw new Error(`adres: ${url}`);
    const key = await page.$eval(`${card} [name="apiKey"]`, (e) => ({ value: e.value, type: e.type }));
    if (key.value || key.type !== 'password' || (await page.content()).includes(stack.university.key)) throw new Error('anahtar sayfada');
    if (t.includes('Varsayılana dön')) throw new Error('panel değeri yokken "Varsayılana dön" görünüyor');
  });

  await step('Bağlantıyı test et: kaydetmeden dener', async () => {
    await button('Bağlantıyı test et');
    const msg = await alertText();
    if (!/Bağlantı başarılı .* birim okundu/.test(msg)) throw new Error(msg);
    if ((await api('/admin/university/settings')).source.baseUrl !== 'env') throw new Error('test kaydetti');
  });

  await step('İzin verilmeyen sunucu kaydedilmez; açıklayıcı hata', async () => {
    await fill('baseUrl', 'https://kotu.example.com/api');
    await button('Kaydet');
    const msg = await alertText();
    if (!/izin verilmiyor: kotu\.example\.com/.test(msg)) throw new Error(msg);
    if ((await api('/admin/university/settings')).baseUrl !== stack.university.url) throw new Error('kaydedildi');
    await h.shot('p36-01-izin-yok');
  });

  await step('Kaydet: zaman aşımı ve gece saati panelden; son değişiklik ve durum kartı güncellenir', async () => {
    await fill('baseUrl', stack.university.url);
    await fill('timeout', '5');
    await page.select(`${card} [name="syncHour"]`, '2');
    await button('Kaydet');
    const msg = await alertText();
    if (!msg.includes('Kaydedildi')) throw new Error(msg);
    await settle();
    const t = await text();
    if (!t.includes('panelden ayarlandı') || !t.includes('Son değişiklik:') || !t.includes('Leyla Tan') || !t.includes('Varsayılana dön')) throw new Error(t);
    await h.waitText('Her gece 02:00');
    const s = await api('/admin/university/settings');
    if (s.timeoutMs !== 5000 || s.syncHour !== 2 || s.source.baseUrl !== 'env') throw new Error(JSON.stringify(s));
    await h.shot('p36-02-kaydedildi');
  });

  await step('Varsayılana dön: onaydan sonra .env değerleri geçerli', async () => {
    await button('Varsayılana dön');
    await page.waitForSelector('[role="dialog"]');
    await h.click('Varsayılana dön', '[role="dialog"] button');
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 10000 });
    const msg = await alertText();
    if (!msg.includes('Sunucu ayarlarına (.env) dönüldü')) throw new Error(msg);
    await settle();
    const s = await api('/admin/university/settings');
    if (Object.values(s.source).some((x) => x !== 'env') || s.timeoutMs !== 10000) throw new Error(JSON.stringify(s));
    if ((await text()).includes('panelden ayarlandı')) throw new Error('ekran güncellenmedi');
    if (await page.$eval(`${card} [name="timeout"]`, (e) => e.value) !== '10') throw new Error('zaman aşımı alanı');
  });

  await step('Erişilebilirlik ve 375 px', async () => {
    await page.setViewport({ width: 375, height: 800 });
    await h.goto('/admin/universite');
    await page.waitForSelector(`${card} input[name="baseUrl"]`);
    await settle();
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p36-03-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
