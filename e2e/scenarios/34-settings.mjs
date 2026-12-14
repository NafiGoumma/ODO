// Yönetici Genel Ayarlar: ağırlık ve asgari ücret değiştirme, doğrulama, kayıt ve İşlem Geçmişi.
export const title = 'Yönetici Genel Ayarlar';

export default async function settings({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const fill = async (selector, value) => {
    await page.click(selector, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type(selector, value);
  };
  const save = () => page.$eval('main button[type=submit]', (b) => b.disabled);

  await step('Menüden açılır; toplam 100 değilken kaydedilemez', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Genel Ayarlar', 'nav a');
    for (const t of ['Genel Ayarlar', 'Puanlama Ağırlıkları', 'Net Asgari Ücret (TL)', 'Toplam: 100 / 100']) await h.waitText(t);
    await fill('input[data-weight=income]', '30');
    await h.waitText('Ağırlıkların toplamı 100 olmalı (şu an 90)');
    if (!(await save())) throw new Error('geçersizken Kaydet açık');
  });

  await step('Kaydedilen değer kalıcıdır ve İşlem Geçmişi’nde görünür', async () => {
    await fill('input[data-weight=grade]', '15');
    await fill('input[data-wage]', '30000');
    await h.click('Kaydet', 'main button');
    await h.waitText('Ayarlar kaydedildi');
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('[data-updated]');
    const values = await page.$$eval('input[data-weight], input[data-wage]', (i) => i.map((x) => x.value));
    if (values.join() !== '30,20,15,10,10,15,30000') throw new Error(`değerler: ${values}`);
    await h.shot('p34-01-ayarlar');
    await h.goto('/admin/denetim');
    await h.waitText('Puanlama Ayarı Değişikliği');
    await page.click('tbody tr[data-operation] button');
    await page.waitForSelector('[data-settings-detail]');
    await h.click('Kapat', '[role=dialog] button');
  });

  await step('Erişilebilirlik ihlali ve 375 px taşması yok', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await h.goto('/admin/ayarlar');
      await page.waitForSelector('input[data-wage]');
      await settle();
      const o = await h.overflowX();
      if (o.scroll > o.width + 1) bad.push(`${width}px taşma: ${o.culprits.join(', ')}`);
      for (const v of await h.axe()) bad.push(`${width}: ${v.id} ${v.nodes[0]}`);
    }
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
