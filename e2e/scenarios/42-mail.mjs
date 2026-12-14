// Faz 8, Adım 58–60: E-posta. ÖDO e-posta göndermez; ileti Zimbra'da hazır açılır. Eski düzen: alıcı seçenekleri,
// şablon, konu, metin → Önizle → "Zimbra'da aç" ve kopyala düğmeleri. "Öğrenci seç…" penceresinde arama, tek tek,
// "Tümünü seç", grup ve × ile çıkarma. Çok alıcıda kişiye özel değişkenler genel ifadeye çevrilir ("Sayın öğrencimiz").
// Testte gerçek Zimbra açılmaz: window.open yakalanır ve açılan adres denetlenir.
export const title = 'E-posta: eski düzen, Öğrenci seç penceresi, şablonla toplu ileti, Zimbra\'da aç ve kopyala';

export default async function mail({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const catchOpen = () => page.evaluate(() => {
    window.__opened = [];
    window.open = () => ({ opener: null, close() {}, location: { set href(v) { window.__opened.push(v); } } });
  });
  const setValue = (sel, v) => page.$eval(sel, (e, val) => {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, val);
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, v);
  const count = async () => Number((await page.$eval('[data-count]', (e) => e.textContent)).replace(/\D/g, ''));

  await step('Bölüm başkanı: Ayarlar → Zimbra adresi kaydedilir; SMTP alanı yok', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('E-posta', 'nav a');
    await h.waitText('Yeni E-posta');
    await h.click('Ayarlar', '[role=tablist] button');
    await page.waitForSelector('[data-zimbra-settings]');
    if (await h.hasText('SMTP sunucusu')) throw new Error('SMTP alanı duruyor');
    await setValue('[data-zimbra-url]', 'https://eposta.selcuk.edu.tr');
    await h.click('Kaydet', '[data-zimbra-settings] button');
    await h.waitText('Zimbra adresi kaydedildi.');
    await h.click('Şablonlar', '[role=tablist] button');
    await h.waitText('Bilgi Formu Hatırlatma');
  });

  await step('Danışman: eski düzen; şablonla "Bilgi Formu eksik olanlar"a toplu ileti; önizlemede "Sayın öğrencimiz"', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.click('E-posta', 'nav a');
    await page.waitForSelector('[data-compose]');
    await page.click('[data-kind="incomplete_form"]');
    const options = await page.$$eval('[data-template-pick] option', (o) => o.map((x) => [x.value, x.textContent]));
    const reminder = options.find(([, t]) => t === 'Bilgi Formu Hatırlatma');
    await setValue('[data-template-pick]', reminder[0]);
    await h.click('Önizle', 'button');
    await page.waitForSelector('[data-sample-text]');
    const sample = await page.$eval('[data-sample-text]', (e) => e.textContent);
    if (!sample.startsWith('Sayın öğrencimiz,') || sample.includes('{{') || sample.includes('KVKK') || !sample.includes('/ogrenci/bilgi-formu')) throw new Error(`önizleme: ${sample.slice(0, 200)}`);
    await h.waitText(`Kime: ${await count()} alıcı`);
    await new Promise((r) => setTimeout(r, 300));
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p60-01-eposta');
  });

  await step('"Zimbra\'da aç": Kime yalnızca seçilen öğrenciler, genel ifade; kopyala düğmeleri; geçmişte "Zimbra\'da açıldı"', async () => {
    await catchOpen();
    const n = await count();
    await h.click(`Zimbra'da aç (${n} kişi)`, 'button');
    await page.waitForSelector('[data-zimbra-result]');
    const u = new URL((await page.evaluate(() => window.__opened))[0]);
    if (u.origin !== 'https://eposta.selcuk.edu.tr' || u.searchParams.get('view') !== 'compose' || u.searchParams.get('bcc') || u.searchParams.get('to').includes('danisman@ods.edu.tr')
      || u.searchParams.get('to').split(',').length !== n || !u.searchParams.get('body').startsWith('Sayın öğrencimiz,')) throw new Error(u.href);
    for (const t of ['Konuyu kopyala', 'Metni kopyala', 'Alıcıları kopyala', 'Zimbra\'ya giriş yap']) await h.waitText(t);
    await h.click('Gönderilenler', '[role=tablist] button');
    await h.waitText(`Zimbra'da açıldı · ${n} alıcı`);
    await h.click('Yeni E-posta', '[role=tablist] button');
  });

  await step('"Öğrenci seç…" penceresi: ara, tek tek, Tümünü seç, grup, × ile çıkar; tek alıcıda adıyla', async () => {
    await page.waitForSelector('[data-compose]');
    await page.click('[data-kind="selected"]');
    await page.waitForSelector('[data-picker]');
    const total = await page.$$eval('[data-picker] ul input[type=checkbox]', (b) => b.length);
    await page.click('[data-picker] [data-select-all]');
    await h.waitText(`Seç (${total})`);
    await page.click('[data-picker] [data-select-all]');
    await page.click('[data-picker] [data-group="Bilgi Formu eksik olanlar"]');
    await page.waitForSelector('[data-chosen]');
    await page.click('[data-chosen] button[aria-label$="seçimden çıkar"]');
    await setValue('[data-recipient-search]', 'zzzz');
    await h.waitText('Kimse bulunamadı.');
    await setValue('[data-recipient-search]', '');
    await new Promise((r) => setTimeout(r, 300));
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    // yalnızca Ali Demir
    await page.click('[data-chosen] button.underline'); // Seçimi temizle
    await page.type('[data-recipient-search]', 'ali dem');
    await page.waitForFunction(() => document.querySelectorAll('[data-picker] ul input[type=checkbox]').length === 1);
    await page.click('[data-picker] ul input[type=checkbox]');
    await page.click('[data-picker-done]');
    await page.waitForSelector('[data-picked]');
    await h.waitText('Seçilen öğrenciler (1)');
    await setValue('[data-subject]', 'Görüşme');
    await setValue('[data-body]', 'Sayın {{ogrenciAdi}}, yarın görüşelim.');
    await h.click('Önizle', 'button');
    await page.waitForFunction(() => document.querySelector('[data-sample-text]')?.textContent === 'Sayın Ali Demir, yarın görüşelim.');
  });

  await step('Öğrencilerim\'den seçilen öğrenci gelir; 375 px taşma yok', async () => {
    await h.goto('/danisman/ogrenciler');
    await page.waitForSelector('tbody input[type=checkbox]');
    await page.click('tbody input[type=checkbox]');
    await h.click('E-posta Gönder', 'button');
    await page.waitForSelector('[data-picked]');
    await h.waitText('Seçilen öğrenciler (1)');
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
  });
}
