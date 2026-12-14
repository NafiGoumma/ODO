// Faz 9: Belge sistemi. Bölüm başkanı sabit aralıklı bir kategori ekler; öğrenci "Belgelerim"de açık/kapalı türleri
// görür ve PDF yükler; danışman "Belgeler"de belgeyi görür, onaylar ve "Belge Talep Et" ile İş Başvuru Formu ister;
// öğrenci talebi görür. 375 px'te taşma yok.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Belge sistemi: kategori, yükleme, inceleme ve talep';

export default async function documents({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-belge-'));
  const pdfPath = path.join(dir, 'staj-defteri.pdf');
  fs.writeFileSync(pdfPath, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 0x20), Buffer.from('\n%%EOF')]));
  const exePath = path.join(dir, 'zararli.pdf');
  fs.writeFileSync(exePath, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 1)]));
  const name = `Staj Defteri E2E`;
  const setInput = (sel, value) => page.$eval(sel, (e, v) => {
    const proto = e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, v);
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, value);

  await step('Bölüm başkanı: Belge Kategorileri → hazır kategoriler ve yeni kategori (zorunlu alanla)', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Belge Kategorileri', 'nav a');
    for (const t of ['Ders Kayıt Formu', 'İş Başvuru Formu', 'Dilekçe', 'Diğer', 'Dönemin ilk haftası']) await h.waitText(t);
    await h.click('Yeni kategori', 'button');
    await page.waitForSelector('[data-category-form]');
    await setInput('[data-category-form] input[maxlength="80"]', name);
    await h.click('Alan ekle', '[data-category-form] button');
    await page.waitForSelector('[data-field-row]');
    await setInput('[data-field-row] input[aria-label="Alan adı"]', 'Firma');
    await page.$eval('[data-field-row] input[type=checkbox]', (e) => e.click());
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Kategori kaydedildi.');
    await h.waitText(name);
    await h.shot('p42-01-kategoriler');
  });

  await step('Öğrenci: Belgelerim → açık türler; sahte PDF reddedilir; gerçek PDF gönderilir', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Belgelerim', 'nav a');
    await page.waitForSelector('[data-category]');
    if ((await page.$eval('[data-category="is_basvuru_formu"]', (e) => e.dataset.open)) !== 'false') throw new Error('talepsiz İş Başvuru Formu açık');
    const card = await page.evaluateHandle((n) => [...document.querySelectorAll('[data-category]')].find((e) => e.querySelector('h2').textContent === n), name);
    await (await card.asElement().$('button')).click();
    await page.waitForSelector('[data-upload-form]');
    const firma = await page.$('[data-upload-form] input:not([type=file])');
    await firma.type('ABC Ltd');
    const input = await page.$('[data-file-input]');
    await input.uploadFile(exePath);
    await h.click('Gönder', '[role=dialog] button');
    await h.waitText('içeriği denetlenir');
    await input.uploadFile(pdfPath);
    await h.click('Gönder', '[role=dialog] button');
    await h.waitText(`"${name}" danışmanınıza gönderildi.`);
    await page.waitForSelector('[data-submission][data-status="pending"]');
    await h.shot('p42-02-belgelerim');
  });

  await step('Danışman: Belgeler → belge görünür, onaylanır; İş Başvuru Formu talep edilir', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.click('Belgeler', 'nav a');
    await page.waitForSelector('[data-submission]');
    await h.waitText('ABC Ltd');
    await page.$eval('[data-submission][data-status="pending"] button:last-child', (b) => b.click());
    await page.waitForSelector('#belge-incele');
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Belge değerlendirildi');
    await page.waitForSelector('[data-submission][data-status="approved"]');
    await h.click('Belge Talep Et', 'button');
    await page.waitForSelector('[data-request-form] input[type=checkbox]');
    await page.$eval('[data-request-form] select', (e) => { const o = [...e.options].find((x) => x.textContent === 'İş Başvuru Formu'); e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); });
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + 5 * 86400000)).split('-').reverse().join('.');
    const dates = await page.$$('[data-request-form] input[inputmode=numeric]');
    await dates[1].click({ clickCount: 3 });
    await dates[1].type(ymd);
    // Adım 46: "Tümünü Seç" bütün öğrencileri seçer, ikinci tıklama seçimi kaldırır
    const n = await page.$$eval('[data-request-form] ul input[type=checkbox]', (b) => b.length);
    await page.click('[data-request-form] [data-select-all]');
    await h.waitText(`Talep gönder (${n})`);
    await page.click('[data-request-form] [data-select-all]');
    await h.waitText('Talep gönder (0)');
    await page.$$eval('[data-request-form] label', (l) => l.find((x) => x.textContent.includes('Ali Demir')).querySelector('input').click());
    await h.click('Talep gönder (1)', '[role=dialog] button');
    await h.waitText('Belge talebi 1 öğrenciye gönderildi.');
    await page.waitForSelector('[data-doc-request]');
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p42-03-danisman-belgeler');
  });

  await step('Öğrenci talebi görür (İş Başvuru Formu açılır); 375 px taşma yok', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Belgelerim', 'nav a');
    await page.waitForSelector('[data-category="is_basvuru_formu"][data-open="true"] [data-request]').catch(async (e) => {
      const c = await page.evaluate(async () => (await (await fetch('/api/students/me/submissions', { headers: { Authorization: `Bearer ${localStorage.getItem('ods_token')}` } })).json()).categories.find((x) => x.key === 'is_basvuru_formu'));
      throw new Error(`${e.message} ${JSON.stringify(c)}`);
    });
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
