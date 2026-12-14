// Faz 7: Öğrenci çevrim içi görüşme ister; danışman onaylarken bağlantı ekler (güvensiz bağlantı kabul edilmez);
// öğrenci "Görüşmeye katıl" bağlantısını görür; danışman "Yapıldı" dediğinde Görüşme Formu açılır, doldurulur, PDF iner.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Çevrim içi görüşme ve Görüşme Formu';

export default async function onlineMeeting({ page, h, step, stack }) {
  const call = async (url, { token, method = 'GET', body } = {}) => {
    const r = await fetch(`${stack.apiUrl}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234' } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-form-'));
  const setValue = (selector, value) => page.$eval(selector, (e, v) => {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, v);
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, value);
  const fieldIn = (scope, labelText) => page.evaluateHandle((s, l) => {
    const root = document.querySelector(s) || document;
    const field = [...root.querySelectorAll('label, div')].find((x) => x.querySelector(':scope > .label')?.textContent.trim() === l);
    return field?.querySelector('input, textarea, select');
  }, scope, labelText);
  const fill = async (scope, labelText, value) => {
    const el = await fieldIn(scope, labelText);
    if (!el.asElement()) throw new Error(`alan yok: ${labelText}`);
    await el.evaluate((e, v) => {
      const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, v);
      e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }, value);
  };
  let D;
  let S;
  let requestId;
  let meetingId;

  await step('Hazırlık: öğrenci çevrim içi görüşme talep eder (talepte şekil seçilir)', async () => {
    D = await token('danisman@ods.edu.tr');
    S = await token('ogrenci@ods.edu.tr');
    for (const r of (await call('/advising/appointments', { token: S })).items.filter((x) => x.kind === 'request' && x.status === 'pending')) await call(`/advising/meeting-requests/${r._id}/cancel`, { token: S, method: 'POST' });
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Randevularım', 'nav a');
    await h.waitText('Randevu Al');
    await settle();
    await h.click('Randevu Al', 'main button');
    await h.waitText('Yeni Randevu Talebi');
    await page.waitForSelector('[data-request-channel]').catch(async (e) => { await h.shot('p40-hata'); throw e; });
    const options = await page.$$eval('[data-request-channel] option', (o) => o.map((x) => x.textContent));
    if (options.join() !== 'Yüz yüze,Çevrim içi') throw new Error(`şekiller: ${options}`);
    await page.keyboard.press('Escape');
    const r = await call('/advising/meeting-requests', { token: S, method: 'POST', body: { subject: 'Çevrim içi staj görüşmesi', channel: 'online' } });
    requestId = r.request._id;
    if (r.request.channel !== 'online') throw new Error('şekil kaydedilmedi');
  });

  await step('Danışman: talepte "Çevrim içi" seçili gelir; javascript: bağlantısı reddedilir, https kabul edilir', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.goto(`/danisman/gorusme-talepleri/${requestId}`);
    await h.waitText('İstenen görüşme şekli');
    await page.waitForSelector('[data-online-fields]');
    // Tarih ve saat önerilen değerle dolu gelir
    await fill('form[aria-label="Talebi yanıtla"]', 'Platform', 'teams');
    await fill('form[aria-label="Talebi yanıtla"]', 'Görüşme bağlantısı', 'javascript:alert(1)');
    await h.click('Onayla ve görüşme oluştur', 'button');
    await h.waitText('https:// ile başlamalı');
    await fill('form[aria-label="Talebi yanıtla"]', 'Görüşme bağlantısı', 'https://teams.microsoft.com/l/meetup-join/e2e');
    await h.click('Onayla ve görüşme oluştur', 'button');
    await h.waitText('Talep onaylandı');
    const m = (await call('/advising/meetings', { token: D })).meetings.find((x) => x.meetingUrl === 'https://teams.microsoft.com/l/meetup-join/e2e');
    if (!m || m.channel !== 'online') throw new Error('görüşme çevrim içi oluşmadı');
    meetingId = m._id;
  });

  await step('Öğrenci randevu ayrıntısında "Görüşmeye katıl" bağlantısını görür (yeni sekmede, güvenli)', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Randevularım', 'nav a');
    await page.waitForSelector('main [data-appointment]');
    await page.$$eval('main [data-appointment]', (x) => x.find((e) => e.querySelector('h2').textContent === 'Çevrim içi staj görüşmesi').querySelector('button').click());
    await page.waitForSelector('[data-join-link]');
    const link = await page.$eval('[data-join-link]', (a) => ({ href: a.href, target: a.target, rel: a.rel }));
    if (link.href !== 'https://teams.microsoft.com/l/meetup-join/e2e' || link.target !== '_blank' || !link.rel.includes('noopener')) throw new Error(JSON.stringify(link));
    await h.waitText('Microsoft Teams');
    await h.shot('p40-01-ogrenci-baglanti');
    await page.keyboard.press('Escape');
  });

  await step('Danışman "Yapıldı" der: Görüşme Formu açılır; doldurulup kaydedilir; ayrıntıda görünür', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    // Görüşme zamanı geçmiş olsun diye ileri tarihli plan geri alınamaz; form akışı "Yapıldı" düğmesiyle sınanır
    await h.goto(`/danisman/gorusmeler/${meetingId}`);
    await h.waitText('Görüşmeye katıl');
    await h.click('Yapıldı olarak işaretle', 'button');
    await page.waitForSelector('[role=dialog] [data-meeting-form-fields]');
    const status = await (await fieldIn('[role=dialog]', 'Durum')).evaluate((e) => e.value);
    if (status !== 'done') throw new Error(`durum: ${status}`);
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('görüşülen konuları yazın');
    await fill('[role=dialog]', 'Görüşülen konular (çevrim içi görüşmede zorunlu)', 'Staj yeri seçenekleri konuşuldu.');
    await fill('[role=dialog]', 'Alınan kararlar', 'İki firmaya başvurulacak.');
    await h.click('Yapılacak ekle', '[role=dialog] button');
    await page.waitForSelector('[role=dialog] [data-action-row]');
    await setValue('[role=dialog] [data-action-row] input[placeholder="Ne yapılacak?"]', 'Özgeçmiş güncellenecek');
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Görüşme güncellendi.');
    for (const t of ['Staj yeri seçenekleri konuşuldu.', 'İki firmaya başvurulacak.', 'Özgeçmiş güncellenecek', 'Yapıldı']) await h.waitText(t);
    await h.shot('p40-02-gorusme-formu');
  });

  await step('Görüşme Formu PDF olarak iner; erişilebilirlik ve 375 px', async () => {
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.click('Görüşme Formu (PDF)', 'button');
    let file = null;
    for (let i = 0; i < 100 && !file; i++) {
      file = fs.readdirSync(downloads).find((x) => /^gorusme-formu-.*\.pdf$/.test(x));
      if (!file) await new Promise((r) => setTimeout(r, 200));
    }
    if (!file || !fs.readFileSync(path.join(downloads, file)).subarray(0, 5).toString().startsWith('%PDF')) throw new Error('PDF inmedi');
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
    fs.rmSync(downloads, { recursive: true, force: true });
  });
}
