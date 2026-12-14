// Veri güvenliği: kaydedilmemiş cevaplar, pencereler, kampüs saati, sözlüğün yeniden denenmesi, sayfaların yenilenmesi
import { addPastMeetings } from '../lib/records.mjs';

export const title = 'Kaydedilmemiş cevaplar, pencereler ve kampüs saati';

export default async function safety({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  const login = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234', ...(email === 'bolumbaskani@ods.edu.tr' && { role: 'admin' }) } })).data.token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const set = (selector, value) => page.$eval(selector, (el, v) => {
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, value);
  const campusDay = (daysAhead) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + daysAhead * 86400000));
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const clickOutside = async () => {
    await page.mouse.click(8, 8);
    await pause(400);
    if (!(await page.$('[role=dialog]'))) throw new Error('pencere dışarı tıklamayla kapandı');
  };
  const closed = () => page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 10000 });
  const address = () => page.$eval('main textarea', (el) => el.value);
  const S = await login('ogrenci2@ods.edu.tr');
  const T = await login('danisman@ods.edu.tr');
  const me = (await call('/auth/me', { token: S })).data.user._id;
  const savedAddress = async () => (await call('/students/me/form', { token: S })).data.form?.personal?.address;
  const TEXT = 'Meram, Konya (kaydedilmedi)';
  const freeSlot = async () => {
    for (let n = 2; n < 30; n++) {
      const date = campusDay(n);
      const { slots } = (await call(`/advising/slots?date=${date}`, { token: S })).data;
      if (slots?.includes('10:00')) return { date, at: new Date(`${date}T10:00:00+03:00`).toISOString() };
    }
    throw new Error('boş saat yok');
  };

  await step('Sözlük ilk denemede alınamazsa yeniden denenir; form açılır', async () => {
    await h.login('ogrenci2@ods.edu.tr');
    let blocked = 0;
    const gate = (req) => {
      if (req.url().includes('/api/meta/dictionary') && !blocked) { blocked++; return req.abort('blockedbyclient'); }
      return req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request', gate);
    await page.goto(`${stack.base}/ogrenci/bilgi-formu`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('main select[aria-label="Doğum yeri"]', { timeout: 20000 });
    page.off('request', gate);
    await page.setRequestInterception(false);
    if (blocked !== 1) throw new Error(`engellenen istek: ${blocked}`);
    await settle();
  });

  await step('Fotoğraf penceresi kapanınca yazılan cevap korunur', async () => {
    await set('main textarea', TEXT);
    await h.waitText('Kaydedilmemiş değişiklikler var');
    const warned = await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    if (!warned) throw new Error('sekme kapanırken uyarı yok');
    await h.click('Profil fotoğrafı', 'main button');
    await page.waitForSelector('[role=dialog]');
    const refreshed = page.waitForResponse((r) => r.url().endsWith('/api/students/me/form') && r.request().method() === 'GET', { timeout: 10000 });
    await page.keyboard.press('Escape');
    await refreshed;
    await settle();
    if ((await address()) !== TEXT) throw new Error(`cevap kayboldu: ${await address()}`);
    if ((await savedAddress()) === TEXT) throw new Error('pencere kapanınca kayıt beklenmiyordu');
  });

  await step('Gönderilmemiş taslak sayfadan ayrılırken kaydedilir', async () => {
    await h.click('Ana Sayfa', 'nav a');
    await page.waitForFunction(() => location.pathname === '/ogrenci');
    await settle();
    if ((await savedAddress()) !== TEXT) throw new Error(`taslak yazılmadı: ${await savedAddress()}`);
    await h.click('Bilgi Formu', 'nav a');
    await page.waitForFunction((x) => document.querySelector('main textarea')?.value === x, { timeout: 10000 }, TEXT);
  });

  await step('Belge kaldırma onay penceresiyle yapılır; beyan ipucu görünür', async () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF').toString('base64');
    const r = await call('/students/me/documents', { method: 'POST', token: S, body: { kind: 'income', filename: 'gelir.pdf', data: pdf } });
    if (r.status !== 201) throw new Error(`belge: ${r.status} ${r.data.message}`);
    await h.goto('/ogrenci/bilgi-formu?adim=7');
    await h.waitText('Formu tamamlamak için doğruluk beyanını işaretleyin.');
    await h.click('Kaldır', '[data-document] button');
    await h.waitText('"gelir.pdf" kaldırılsın mı?');
    await h.click('Vazgeç', '[role=dialog] button');
    await closed();
    if (!(await page.$('[data-document]'))) throw new Error('vazgeçince belge kayboldu');
    await h.click('Kaldır', '[data-document] button');
    await h.click('Kaldır', '[role=dialog] button');
    await page.waitForFunction(() => !document.querySelector('[data-document]') && !document.querySelector('[role=dialog]'), { timeout: 10000 });
  });

  await step('Randevu penceresi dışarı tıklamayla kapanmaz; Escape kapatır', async () => {
    await h.click('Randevularım', 'nav a');
    await page.waitForSelector('main button.btn-primary:not([disabled])');
    await settle();
    await h.click('Randevu Al', 'main button');
    await page.waitForSelector('[role=dialog] input[role=combobox]');
    await set('[role=dialog] input[role=combobox]', 'Yazılan konu');
    await clickOutside();
    if ((await page.$eval('[role=dialog] input[role=combobox]', (e) => e.value)) !== 'Yazılan konu') throw new Error('yazılan konu kayboldu');
    await page.keyboard.press('Escape');
    await closed();
  });

  let slot;
  let meetingId;
  const meetingTime = async () => (await call(`/advising/meetings/${meetingId}`, { token: T })).data.meeting.scheduledAt;

  await step('Başka saat dilimindeki cihazda talep onayı kampüs saatiyle yapılır', async () => {
    slot = await freeSlot();
    const r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Saat dilimi denemesi', proposedAt: slot.at } });
    if (r.status !== 201) throw new Error(`talep: ${r.status} ${r.data.message}`);
    const request = r.data.request._id;
    await page.emulateTimezone('America/New_York');
    await h.login('danisman@ods.edu.tr');
    await h.goto(`/danisman/gorusme-talepleri/${request}`);
    await page.waitForSelector('form[aria-label="Talebi yanıtla"] input');
    const shown = await page.$eval('form[aria-label="Talebi yanıtla"] input', (e) => e.value);
    if (shown !== `${slot.date.split('-').reverse().join('.')} 10:00`) throw new Error(`önerilen zaman: ${shown}`);
    await h.click('Onayla ve görüşme oluştur', 'button');
    await h.waitText('Talep onaylandı');
    meetingId = (await call(`/advising/meeting-requests/${request}`, { token: T })).data.request.meetingId;
    const saved = await meetingTime();
    if (saved !== slot.at) throw new Error(`kayıt: ${saved} ≠ ${slot.at}`);
  });

  await step('Görüşme düzenleme penceresi kampüs saatini gösterir ve saati kaydırmaz', async () => {
    await h.goto(`/danisman/gorusmeler/${meetingId}`);
    await h.click('Düzenle', 'main button');
    await page.waitForSelector('[role=dialog] form input');
    const shown = await page.$eval('[role=dialog] form input', (e) => e.value);
    if (!shown.endsWith(' 10:00')) throw new Error(`düzenlemede saat: ${shown}`);
    await clickOutside();
    await h.click('Kaydet', '[role=dialog] button');
    await closed();
    const saved = await meetingTime();
    if (saved !== slot.at) throw new Error(`saat kaydı: ${saved} ≠ ${slot.at}`);
  });

  await step('Yeni görüşme, cihazın saat dilimi ne olursa olsun kampüs saatiyle kaydedilir', async () => {
    const date = campusDay(43);
    await h.goto('/danisman/gorusmeler');
    await h.click('Yeni Görüşme', 'main button');
    await page.waitForSelector('[data-new-meeting] input[data-pick]');
    const field = (text) => page.evaluate((l) => {
      const el = [...document.querySelectorAll('[data-new-meeting] label')].find((x) => x.querySelector(':scope > .label')?.textContent === l).querySelector('input, select, textarea');
      el.dataset.field = l;
      return `[data-field="${l}"]`;
    }, text);
    await set(await field('Tarih'), date.split('-').reverse().join('.'));
    await set(await field('Saat'), '14:30');
    await set(await field('Konu'), 'Kampüs saati denemesi');
    await clickOutside();
    await page.click(`[data-new-meeting] input[data-pick="${me}"]`);
    await h.click('Görüşme Oluştur', '[data-new-meeting] button[type=submit]');
    await h.waitText('Görüşme planlandı');
    const found = (await call('/advising/meetings', { token: T })).data.meetings.find((m) => m.title === 'Kampüs saati denemesi');
    const expected = new Date(`${date}T14:30:00+03:00`).toISOString();
    if (found?.scheduledAt !== expected) throw new Error(`kayıt: ${found?.scheduledAt} ≠ ${expected}`);
    await page.emulateTimezone();
  });

  await step('Geçmiş planlı görüşmenin açıklaması yazılır; geçmiş bir zamana yeniden planlanamaz', async () => {
    const [id] = await addPastMeetings(stack, 'danisman@ods.edu.tr', [{ studentIds: [me], scheduledAt: new Date(`${campusDay(-3)}T09:00:00+03:00`), title: 'Geçmiş kayıt' }]);
    const read = async () => (await call(`/advising/meetings/${id}`, { token: T })).data.meeting;
    const before = (await read()).scheduledAt;
    const openEdit = async () => {
      await h.goto(`/danisman/gorusmeler/${id}`);
      await h.click('Düzenle', 'main button');
      await page.waitForSelector('[role=dialog] form input');
    };
    await openEdit();
    await set('[role=dialog] textarea', 'Sonradan yazılan açıklama');
    await h.click('Kaydet', '[role=dialog] button');
    await closed();
    if ((await read()).description !== 'Sonradan yazılan açıklama' || (await read()).scheduledAt !== before) throw new Error('geçmiş kayıt düzenlenemedi');
    await openEdit();
    await set('[role=dialog] form input', `${campusDay(-2).split('-').reverse().join('.')} 09:00`);
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Görüşme zamanı ileri bir tarih ve saat olmalı');
    if ((await read()).scheduledAt !== before) throw new Error('geçmişe taşındı');
    await page.keyboard.press('Escape');
    await closed();
  });

  await step('Yeni Görüşme: geçmiş zaman uyarıyla “Yapıldı” olarak kaydedilir', async () => {
    await h.goto('/danisman/gorusmeler');
    await h.click('Yeni Görüşme', 'main button');
    await page.waitForSelector('[data-new-meeting] input[data-pick]');
    const field = (text) => page.evaluate((l) => {
      const el = [...document.querySelectorAll('[data-new-meeting] label')].find((x) => x.querySelector(':scope > .label')?.textContent === l).querySelector('input, select, textarea');
      el.dataset.field = l;
      return `[data-field="${l}"]`;
    }, text);
    await set(await field('Tarih'), campusDay(5).split('-').reverse().join('.'));
    await set(await field('Saat'), '09:30');
    if (await page.$('[data-past-hint]')) throw new Error('ileri tarihte geçmiş uyarısı');
    await set(await field('Tarih'), campusDay(-4).split('-').reverse().join('.'));
    await page.waitForSelector('[data-past-hint]');
    await set(await field('Konu'), 'Habersiz ziyaret');
    await page.click(`[data-new-meeting] input[data-pick="${me}"]`);
    await h.click('Görüşme Oluştur', '[data-new-meeting] button[type=submit]');
    await h.waitText('Görüşme “Yapıldı” olarak kaydedildi.');
    const found = (await call('/advising/meetings', { token: T })).data.meetings.find((m) => m.title === 'Habersiz ziyaret');
    const expected = new Date(`${campusDay(-4)}T09:30:00+03:00`).toISOString();
    if (found?.status !== 'done' || found.scheduledAt !== expected) throw new Error(JSON.stringify(found));
  });

  await step('Açık sayfa yeni bildirimle kendiliğinden yenilenir', async () => {
    await h.login('ogrenci2@ods.edu.tr');
    await h.goto('/ogrenci/randevularim');
    if (!(await page.$('main [data-appointment]'))) await h.click('Randevularım', 'nav a');
    await h.waitText('Saat dilimi denemesi');
    await settle();
    const r = await call('/advising/meetings', { method: 'POST', token: T, body: { studentIds: [me], scheduledAt: new Date(`${campusDay(41)}T15:00:00+03:00`).toISOString(), title: 'Kendiliğinden görünen' } });
    if (r.status !== 201) throw new Error(`görüşme: ${r.status} ${r.data.message}`);
    // Bildirim zili 20 saniyede bir yoklar; sayfa kendi 60 saniyelik süresini beklemeden yenilenir
    await h.waitText('Kendiliğinden görünen', 35000);
  });

  await step('Danışman değişince bekleyen talebin iptal nedeni öğrenciye yazılır', async () => {
    const next = await freeSlot();
    const r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Aktarımda bekleyen', proposedAt: next.at } });
    if (r.status !== 201) throw new Error(`talep: ${r.status} ${r.data.message}`);
    // Danışman üniversite sisteminde değişir ve eşitlemeyle ÖDO'ya gelir
    const studentNo = (await call('/auth/me', { token: S })).data.user.studentNo;
    if (!(await stack.moveAtUniversity(studentNo, 'danisman2@ods.edu.tr'))) throw new Error('üniversitede danışman değiştirilemedi');
    const moved = await stack.sync();
    if (moved.advisorChanged !== 1) throw new Error(`eşitleme: ${JSON.stringify(moved)}`);
    await h.click('Ana Sayfa', 'nav a');
    await h.click('Randevularım', 'nav a');
    await h.click('İptal Edildi', 'main [role=group] button');
    await h.waitText('Aktarımda bekleyen');
    await page.click('main button[aria-label^="Aktarımda bekleyen"]');
    await h.waitText('Danışmanınız değiştiği için talebiniz iptal edildi.');
    if (await h.hasText('Bu talebi siz iptal ettiniz.')) throw new Error('yanlış iptal nedeni');
  });
}
