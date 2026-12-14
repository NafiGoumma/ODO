// Faz 5: Gelişmiş süzgeç. Danışman "Yaş büyük (>) 20" koşulunu ekler; liste, sayaç ve adres güncellenir, koşul etiketi
// görünür ve kaldırılabilir. Bölüm başkanı Tüm Öğrenciler'de koşulu "Danışman" alanıyla birleştirir. 375 px'te taşma yok.
export const title = 'Gelişmiş süzgeç (yaş > 20)';

export default async function advancedFilter({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const matched = async () => Number((await page.$eval('[data-matched]', (e) => e.textContent)).replace(/\D/g, ''));
  const api = (url) => page.evaluate(async (u) => {
    const r = await fetch(`/api${u}`, { headers: { Authorization: `Bearer ${localStorage.getItem('ods_token')}` } });
    return r.json();
  }, url);
  const row = async (i, field, op, value) => {
    const rows = await page.$$('[data-adv-row]');
    await (await rows[i].$('select[aria-label="Alan"]')).select(field);
    await (await rows[i].$('select[aria-label="Koşul"]')).select(op);
    if (value !== undefined) {
      const input = await rows[i].$('[aria-label="Değer"]');
      const tag = await input.evaluate((e) => e.tagName);
      if (tag === 'SELECT') await input.select(String(value));
      else { await input.click({ clickCount: 3 }); await input.type(String(value)); }
    }
  };
  const apply = async () => {
    await h.click('Uygula', '[data-advanced-panel] button');
    await page.waitForFunction(() => new URL(location.href).searchParams.has('adv'), { timeout: 10000 });
    await settle();
  };

  let before = 0;
  await step('Danışman: Öğrencilerim → Gelişmiş Süzgeç → "Yaş > 20" uygulanır', async () => {
    await h.login('danisman@ods.edu.tr');
    await h.goto('/danisman/ogrenciler');
    await page.waitForSelector('[data-matched]');
    await page.waitForSelector('[data-advanced] button[aria-expanded]');
    before = await matched();
    await page.click('[data-advanced] button[aria-expanded]');
    await page.waitForSelector('[data-adv-row]');
    await row(0, 'age', 'gt', 20);
    await apply();
    const adv = JSON.parse(new URL(page.url()).searchParams.get('adv'));
    if (adv.length !== 1 || adv[0].field !== 'age' || adv[0].op !== 'gt' || adv[0].value !== 20) throw new Error(`adres: ${JSON.stringify(adv)}`);
    await h.waitText('Yaş büyük (>) 20');
    const now = await matched();
    const server = await api(`/danisman/my-students?adv=${encodeURIComponent(JSON.stringify(adv))}`);
    if (now !== server.matched || now > before) throw new Error(`sayı: önce ${before}, şimdi ${now}, sunucu ${server.matched}`);
    await h.shot('p38-01-yas-20');
  });

  await step('İkinci koşul (boş/dolu, değersiz) eklenir; etiketten koşul kaldırılır; adres yenilemede korunur', async () => {
    await page.click('[data-advanced] button[aria-expanded]');
    await page.waitForSelector('[data-adv-row]');
    await h.click('Koşul ekle', '[data-advanced-panel] button');
    await page.waitForFunction(() => document.querySelectorAll('[data-adv-row]').length === 2);
    await row(1, 'birthPlace', 'filled');
    const disabled = await page.$$eval('[data-adv-row]', (r) => r[1].querySelector('[aria-label="Değer"]').disabled);
    if (!disabled) throw new Error('değersiz koşulda değer kutusu açık');
    await apply();
    await page.waitForFunction(() => document.querySelectorAll('[data-adv-chip]').length === 2);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelectorAll('[data-adv-chip]').length === 2);
    await page.click('[data-adv-chip] button[aria-label^="Koşulu kaldır: Doğum yeri"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-adv-chip]').length === 1);
    await settle();
    await page.click('[data-advanced] button[aria-label^="Koşulu kaldır"]');
    await page.waitForFunction(() => !new URL(location.href).searchParams.has('adv'), { timeout: 10000 });
    await settle();
    if ((await matched()) !== before) throw new Error('koşullar kalkınca liste eski hâline dönmedi');
  });

  await step('Bölüm başkanı: Tüm Öğrenciler\'de "Danışman" alanı ve yaş koşulu birlikte', async () => {
    await h.logout();
    await h.login('bolumbaskani@ods.edu.tr');
    await h.goto('/admin/ogrenciler');
    await page.waitForSelector('[data-matched]');
    await page.waitForSelector('[data-advanced] button[aria-expanded]');
    await page.click('[data-advanced] button[aria-expanded]');
    await page.waitForSelector('[data-adv-row]');
    const advisorId = await page.$$eval('[data-adv-row] select[aria-label="Alan"] option', (o) => o.map((x) => x.value).includes('advisor'));
    if (!advisorId) throw new Error('danışman alanı yok');
    await (await page.$('[data-adv-row] select[aria-label="Alan"]')).select('advisor');
    const first = await page.$$eval('[data-adv-row] select[aria-label="Değer"] option', (o) => o.map((x) => x.value).filter(Boolean)[0]);
    await (await page.$('[data-adv-row] select[aria-label="Değer"]')).select(first);
    await h.click('Koşul ekle', '[data-advanced-panel] button');
    await page.waitForFunction(() => document.querySelectorAll('[data-adv-row]').length === 2);
    await row(1, 'age', 'gte', 18);
    await apply();
    const adv = new URL(page.url()).searchParams.get('adv');
    const server = await api(`/admin/directory?adv=${encodeURIComponent(adv)}`);
    if ((await matched()) !== server.matched) throw new Error(`sayı ${await matched()} ≠ ${server.matched}`);
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p38-02-tum-ogrenciler');
  });

  await step('375 px: süzgeç satırları alt alta, taşma yok, erişilebilirlik temiz', async () => {
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    if (!(await page.$('[data-advanced-panel]'))) {
      await page.click('[data-advanced] button[aria-expanded]');
      await page.waitForSelector('[data-advanced-panel]');
    }
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p38-03-telefon');
    await page.setViewport({ width: 1366, height: 860 });
  });
}
