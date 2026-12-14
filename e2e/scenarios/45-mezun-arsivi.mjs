// Adım 47: Mezun Arşivi. Bölüm başkanı "Tüm Öğrenciler → İşlemler → Mezun Arşivi'ne Al" ile bir öğrenciyi arşive alır;
// öğrenci listeden çıkar, "Mezun Arşivi"nde dondurulmuş bilgileriyle (GANO, AKTS, danışman, mezuniyet dönemi) görünür;
// not düzeltilir; kayıt iptal edilince öğrenci listeye döner. Erişilebilirlik ve 375 px.
export const title = 'Mezun Arşivi: arşive alma, bilgiler, not, iptal';

export default async function graduates({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const a11y = async (where) => {
    const issues = await h.axe();
    if (issues.length) throw new Error(`${where}: ${JSON.stringify(issues)}`);
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`${where} taşma: ${o.culprits}`);
  };
  const NAME = 'Elif Şahin';

  await step('Tüm Öğrenciler: İşlemler → Mezun Arşivi\'ne Al; öğrenci listeden çıkar', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.goto('/admin/ogrenciler');
    await page.type('input[type=search]', NAME);
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
    await settle();
    await page.click('tbody tr[data-student] button[aria-haspopup]');
    await page.waitForSelector('[data-row-menu]');
    await h.click('Mezun Arşivi\'ne Al', '[data-row-menu] button');
    await page.waitForSelector('[data-add-graduate]');
    await page.type('[data-add-graduate] textarea', 'Mezuniyet töreninde bilgi alındı');
    await settle();
    await a11y('arşive alma penceresi');
    await h.click('Arşive al', '[role=dialog] button');
    await h.waitText(`${NAME} Mezun Arşivi'ne alındı.`);
    await page.waitForFunction(() => !document.querySelector('tbody tr[data-student]'), { timeout: 10000 });
  });

  await step('Mezun Arşivi: dondurulmuş bilgiler, not düzeltme, öğrenci dosyası bağlantısı', async () => {
    await h.click('Mezun Arşivi', 'nav a');
    await page.waitForSelector('tr[data-graduate]');
    for (const t of ['Mezun Arşivi', 'Mezuniyet Yılı', 'Bölüm ve Program', NAME]) await h.waitText(t);
    const cells = await page.$eval('tr[data-graduate]', (r) => r.textContent);
    if (!/GANO \d,\d\d · \d+ AKTS/.test(cells)) throw new Error(`GANO/AKTS yok: ${cells}`);
    await settle();
    await a11y('Mezun Arşivi');
    await h.shot('p45-01-mezun-arsivi');
    await h.click(NAME, 'tr[data-graduate] button');
    await page.waitForSelector('[data-graduate-detail] dl');
    for (const t of ['Danışman', 'GANO', 'Toplam AKTS', 'Görüşme kayıtları', 'Bölüm başkanı', 'Öğrenci dosyasını aç']) await h.waitText(t);
    const note = await page.$eval('[data-graduate-note]', (e) => e.value);
    if (note !== 'Mezuniyet töreninde bilgi alındı') throw new Error(note);
    await page.$eval('[data-graduate-note]', (e) => { e.select(); });
    await page.type('[data-graduate-note]', 'Yüksek lisansa başladı');
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Mezun bilgileri kaydedildi.');
    await settle();
    await a11y('mezun ayrıntısı');
    await h.shot('p45-02-mezun-ayrinti');
  });

  await step('Kayıt iptal edilir (silinmez); öğrenci Tüm Öğrenciler\'e döner', async () => {
    await h.click('Kaydı iptal et', '[data-graduate-detail] button');
    await page.type('[data-cancel-reason]', 'Deneme için alınmıştı');
    await h.click('Kaydı iptal et', '[data-graduate-detail] .btn-primary');
    await h.waitText('Mezun kaydı iptal edildi');
    await page.waitForFunction(() => !document.querySelector('tr[data-graduate]'), { timeout: 10000 });
    await h.goto('/admin/ogrenciler');
    await page.type('input[type=search]', NAME);
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
  });

  await step('375 px: Mezun Arşivi taşmaz', async () => {
    await page.setViewport({ width: 375, height: 800 });
    await h.goto('/admin/mezunlar');
    await page.waitForSelector('[data-total]');
    await settle();
    await a11y('Mezun Arşivi (telefon)');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
