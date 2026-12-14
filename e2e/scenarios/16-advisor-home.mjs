// Danışman Anasayfa: öğrenci durumu kartları, bugünkü/yaklaşan görüşmeler, görüşme talepleri ve ayrıntı sayfaları
import { addPastMeetings } from '../lib/records.mjs';

export const title = 'Danışman Anasayfa: form durumu, görüşmeler ve görüşme talepleri';

export default async function advisorHome({ page, h, step, stack }) {
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234' } })).token;
  // Bugünün tarihi, kampüs saatiyle
  const today = (time) => new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date())}T${time}:00+03:00`).toISOString();
  const inDays = (n, time) => new Date(new Date(today(time)).getTime() + n * 86400000).toISOString();
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const stats = () => page.$$eval('[data-stat]', (els) => Object.fromEntries(els.map((e) => [e.dataset.stat, Number(e.querySelector('span').textContent.replace(/\D/g, ''))])));
  const column = (name) => page.$eval(`section[aria-label="${name}"]`, (e) => e.textContent);
  let expected;

  await step('Anasayfa üç öğrenci sayısını ve üç görüşme bölümünü gösterir', async () => {
    const T = await token('danisman@ods.edu.tr');
    expected = (await call('/advising/home', { token: T })).students;
    await h.login('danisman@ods.edu.tr');
    for (const t of ['Anasayfa', 'Öğrenci Durumu', 'Tüm Öğrenciler', 'Formu Tamamlayan', 'Formu Eksik Olan', 'Bugünkü Görüşmeler', 'Yaklaşan Görüşmeler', 'Bekleyen Görüşme Talepleri']) await h.waitText(t);
    const shown = await stats();
    if (JSON.stringify(shown) !== JSON.stringify(expected)) throw new Error(`sayılar farklı: ${JSON.stringify(shown)} / ${JSON.stringify(expected)}`);
    await h.waitText('Bugün planlanmış görüşme bulunmuyor.');
    await h.waitText('Bekleyen görüşme talebi bulunmuyor.');
    for (const t of ['Danışman Paneli', 'Yapılacaklar', 'Sıradaki görüşme', 'İlgi bekleyen öğrenci']) if (await h.hasText(t)) throw new Error(`eski öğe duruyor: ${t}`);
    if (await page.$('main table')) throw new Error('ana sayfada öğrenci tablosu var');
    const boxes = await page.$$eval('section[aria-label="Bugünkü Görüşmeler"], section[aria-label="Yaklaşan Görüşmeler"], section[aria-label="Bekleyen Görüşme Talepleri"]', (s) => s.map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.bottom)]; }));
    if (boxes.length !== 3 || boxes.some((b, i) => b[0] !== boxes[0][0] || (i && b[1] < boxes[i - 1][2]))) throw new Error(`üç bölüm alt alta değil: ${JSON.stringify(boxes)}`);
    await h.shot('p16-01-bos-durumlar');
  });

  await step('Kartlar Öğrencilerim sayfasını doğru süzgeçle açar', async () => {
    for (const [key, form] of [['incomplete', 'incomplete'], ['complete', 'complete'], ['total', '']]) {
      await h.goto('/danisman');
      await page.waitForSelector(`[data-stat=${key}]`);
      await page.click(`[data-stat=${key}]`);
      await page.waitForSelector('tbody tr[data-student]');
      await settle();
      const info = await page.evaluate(() => ({
        count: Number(document.querySelector('[data-matched]').textContent.replace(/\D/g, '')),
        form: [...document.querySelectorAll('section[aria-label="Arama ve süzgeçler"] label')].find((l) => l.querySelector('.label').textContent === 'Bilgi Formu').querySelector('select').value,
      }));
      if (info.count !== expected[key]) throw new Error(`${key}: listede ${info.count}, kartta ${expected[key]}`);
      if (info.form !== form) throw new Error(`${key}: form süzgeci "${info.form}"`);
      if (key === 'incomplete') await h.shot('p16-02-eksik-form-listesi');
    }
  });

  let todayTitleId;
  await step('Yeni görüşme ve öğrenci talebi ana sayfada doğru bölümde görünür', async () => {
    const T = await token('danisman@ods.edu.tr');
    const S = await token('ogrenci@ods.edu.tr');
    const students = (await call('/danisman/my-students/selection', { token: T })).students;
    const id = (name) => students.find((s) => s.name === name)._id;
    const other = students.find((s) => s.name !== 'Ali Demir');
    // Bugünün sabit saatleri testin çalıştığı ana göre geçmiş olabilir
    [todayTitleId] = await addPastMeetings(stack, 'danisman@ods.edu.tr', [
      { studentIds: [id('Ali Demir')], scheduledAt: today('10:30') },
      { studentIds: [other._id], scheduledAt: today('14:00'), topic: 'other' },
    ]);
    await call('/advising/meetings', { method: 'POST', token: T, body: { studentIds: [id('Ali Demir')], scheduledAt: inDays(5, '23:30'), topic: 'career' } });
    await call('/advising/meetings', { method: 'POST', token: T, body: { studentIds: [id('Ali Demir')], scheduledAt: inDays(1, '22:15'), topic: 'career' } });
    // Öğrenci yalnızca danışmanın boş saatlerinden birini isteyebilir
    let proposedAt;
    for (let n = 2; !proposedAt && n < 30; n++) {
      const date = inDays(n, '12:00').slice(0, 10);
      const { slots } = await call(`/advising/slots?date=${date}`, { token: S });
      if (slots.length) proposedAt = new Date(`${date}T${slots[0]}:00+03:00`).toISOString();
    }
    await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'course_selection', reason: 'Seçmeli ders seçimi için görüşmek istiyorum.', proposedAt } });
    await h.goto('/danisman');
    await h.waitText('Talep Detayları');
    const t = await column('Bugünkü Görüşmeler');
    if (!t.includes('10:30') || !t.includes('14:00') || !t.includes('Ali Demir') || !t.includes('233010001') || t.indexOf('10:30') > t.indexOf('14:00')) throw new Error(`bugün: ${t}`);
    const u = await column('Yaklaşan Görüşmeler');
    if (u.includes('10:30') || !u.includes('23:30')) throw new Error(`yaklaşan: ${u}`);
    // Saatin yanında gün: yarınki "Yarın", daha ilerideki tarih; bugünkülerde yazmaz
    const days = await page.$$eval('section[aria-label="Yaklaşan Görüşmeler"] li', (li) => li.map((x) => [x.textContent.match(/\d{2}:\d{2}/)?.[0], x.querySelector('[data-day]')?.textContent]));
    const day = Object.fromEntries(days);
    if (day['22:15'] !== 'Yarın' || !day['23:30'] || day['23:30'] === 'Yarın' || !/\d/.test(day['23:30'])) throw new Error(`günler: ${JSON.stringify(days)}`);
    if (await page.$('section[aria-label="Bugünkü Görüşmeler"] [data-day]')) throw new Error('bugünkü görüşmede gün yazıyor');
    const r = await column('Bekleyen Görüşme Talepleri');
    for (const x of ['Ali Demir', '233010001', 'Bilgisayar Mühendisliği', 'Ders seçimi', 'Talep tarihi', 'Bekliyor']) if (!r.includes(x)) throw new Error(`talep: ${x} yok`);
    if (t.includes('Planlandı')) throw new Error('planlı görüşmede durum yazısı duruyor');
    await settle();
    await h.shot('p16-03-anasayfa');
  });

  await step('Görüşmeye tıklamak o görüşmenin sayfasını açar; durum değiştirilebilir', async () => {
    await page.click(`a[href="/danisman/gorusmeler/${todayTitleId}"]`);
    await h.waitText('Görüşme Detayları');
    await h.waitText('Yapıldı olarak işaretle');
    await h.waitText('Ali Demir');
    await h.shot('p16-04-gorusme-ayrintisi');
    await h.click('Yapıldı olarak işaretle', 'button');
    await h.waitText('Görüşme yapıldı olarak işaretlendi.');
    await page.reload({ waitUntil: 'networkidle0' });
    await h.waitText('Yapıldı');
    if (await h.hasText('Yapıldı olarak işaretle')) throw new Error('durum kalıcı değil');
  });

  await step('Talep sayfasından onay: görüşme oluşur, talep listeden çıkar', async () => {
    await h.goto('/danisman');
    await h.click('Talep Detayları', 'a');
    await h.waitText('Talebi yanıtla');
    await h.waitText('Seçmeli ders seçimi için görüşmek istiyorum.');
    await h.shot('p16-05-talep-ayrintisi');
    await h.click('Onayla ve görüşme oluştur', 'button');
    await h.waitText('Talep onaylandı ve görüşme planlandı.');
    await h.waitText('Onaylandı');
    if (await h.hasText('Talebi yanıtla')) throw new Error('karar formu duruyor');
    await h.goto('/danisman');
    await h.waitText('Bekleyen görüşme talebi bulunmuyor.');
    if (!(await column('Yaklaşan Görüşmeler')).includes('11:00')) throw new Error('onaylanan görüşme yaklaşanlarda yok');
  });

  await step('Bildirimden talebe gidilir ve talep reddedilir', async () => {
    const S = await token('ogrenci@ods.edu.tr');
    const { request } = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'career', reason: 'Staj yeri hakkında danışmak istiyorum.' } });
    await h.goto(`/danisman/gorusme-talepleri/${request._id}`);
    await h.waitText('Belirtilmedi');
    await h.click('Reddet', 'button');
    await h.waitText('Talep reddedildi.');
    await h.waitText('Reddedildi');
    await h.goto('/danisman');
    await h.waitText('Bekleyen görüşme talebi bulunmuyor.');
  });

  await step('Var olmayan kayıt anlaşılır hata verir', async () => {
    await h.goto('/danisman/gorusmeler/000000000000000000000000');
    await h.waitText('Görüşme bulunamadı');
    await h.goto('/danisman/gorusme-talepleri/000000000000000000000000');
    await h.waitText('Görüşme talebi bulunamadı');
  });

  await step('Erişilebilirlik ihlali ve 375 px taşması yok', async () => {
    const bad = [];
    const S = await token('ogrenci@ods.edu.tr');
    const { request } = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'personal', reason: 'Uyum konusunda görüşmek istiyorum.' } });
    const paths = ['/danisman', `/danisman/gorusmeler/${todayTitleId}`, `/danisman/gorusme-talepleri/${request._id}`];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      for (const p of paths) {
        await h.goto(p);
        await settle();
        const o = await h.overflowX();
        if (o.scroll > o.width + 1) bad.push(`${p} ${width}px taşma: ${o.culprits.join(', ')}`);
        for (const v of await h.axe()) bad.push(`${p}: ${v.id} ${v.nodes[0]}`);
      }
      if (width === 375) { await h.goto('/danisman'); await settle(); await page.screenshot({ path: 'screenshots/p16-06-mobil.png', fullPage: true }); }
    }
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
