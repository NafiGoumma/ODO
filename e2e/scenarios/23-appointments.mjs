// Randevularım: sayılar, süzgeçler, yeni randevu talebi (boş saatler), ayrıntı ve iptal
export const title = 'Randevularım: randevu talebi, durum süzgeçleri, ayrıntı ve iptal';

export default async function appointments({ page, h, step, stack }) {
  const call = async (url, { token, method = 'GET', body } = {}) => {
    const r = await fetch(`${stack.apiUrl}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234' } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const ymd = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + n * 86400000));
  const nextDay = (test, from = 3) => { let n = from; while (!test(new Date(`${ymd(n)}T12:00:00Z`).getUTCDay())) n++; return ymd(n); };
  const trDate = (v) => v.split('-').reverse().join('.');
  const stats = () => page.$$eval('main [data-stat] dd', (x) => x.map((e) => Number(e.textContent)));
  const cards = () => page.$$eval('main [data-appointment]', (x) => x.map((e) => ({ status: e.dataset.appointment, text: e.innerText.replace(/\s+/g, ' ') })));
  const filter = async (name) => {
    await h.click(name, '[aria-label="Randevu durumu"] button');
    await page.waitForFunction((n) => document.querySelector('[aria-label="Randevu durumu"] [aria-pressed=true]').textContent === n, { timeout: 5000 }, name);
    return cards();
  };
  const openCard = (subject) => page.$$eval('main [data-appointment]', (x, s) => x.find((e) => e.querySelector('h2').textContent === s).querySelector('button').click(), subject);
  const dialogText = () => page.$eval('[role=dialog]', (e) => e.innerText);
  const closed = () => page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 10000 });
  const typeDate = async (value) => {
    const input = await page.$('[role=dialog] input[inputmode=numeric]');
    await input.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await input.type(trDate(value));
  };
  const monday = nextDay((w) => w === 1);
  let D;
  let S;

  await step('Menüden açılır: başlık, Randevu Al, sayılar ve beş süzgeç', async () => {
    D = await token('danisman@ods.edu.tr');
    S = await token('ogrenci@ods.edu.tr');
    // Bilinen başlangıç: bekleyen talep kalmasın, bir yaklaşan ve bir geçmiş randevu olsun
    const ali = (await call('/students/me/home', { token: S })).student._id;
    for (const r of (await call('/advising/meeting-requests?status=pending', { token: S })).requests) await call(`/advising/meeting-requests/${r._id}/cancel`, { token: S, method: 'POST' });
    for (const m of (await call('/advising/meetings', { token: D })).meetings.filter((x) => x.status === 'scheduled')) await call(`/advising/meetings/${m._id}`, { token: D, method: 'PATCH', body: { status: 'cancelled' } });
    await call('/advising/meetings', { token: D, method: 'POST', body: { studentIds: [ali], scheduledAt: new Date(`${nextDay((w) => w === 3)}T14:00:00+03:00`).toISOString(), topic: 'academic', title: 'Akademik Danışmanlık' } });
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Randevularım', 'nav a');
    for (const t of ['Randevu ve görüşme taleplerinizi buradan takip edebilirsiniz.', 'Randevu Al', 'Toplam', 'Yaklaşan', 'Beklemede', 'Akademik Danışmanlık', 'Detaylar', 'Danışman: ']) await h.waitText(t);
    const chips = await page.$$eval('[aria-label="Randevu durumu"] button', (b) => b.map((x) => x.textContent));
    if (chips.join() !== 'Tümü,Beklemede,Onaylandı,Geçmiş,İptal Edildi') throw new Error(`süzgeçler: ${chips}`);
    const { counts, items } = await call('/advising/appointments', { token: S });
    if ((await stats()).join() !== [counts.total, counts.upcoming, counts.pending].join() || counts.upcoming !== 1 || counts.pending !== 0) throw new Error(`sayılar: ${await stats()}`);
    if ((await cards()).length !== items.length) throw new Error('liste eksik');
    if (await page.$('main input, main select')) throw new Error('arama ya da ek süzgeç var');
    // Kalan Süre yalnızca onaylanmış, yaklaşan randevuda yazar
    const shown = await cards();
    if (shown.some((x) => x.text.includes('Kalan Süre') !== (x.status === 'approved'))) throw new Error(`kalan süre: ${shown.map((x) => x.status)}`);
    const left = await page.$$eval('main [data-remaining]', (x) => x.map((e) => e.textContent));
    if (left.length !== 1 || !/^(\d+ gün( \d+ saat)?|\d+ saat( \d+ dakika)?|\d+ dakika)$/.test(left[0])) throw new Error(`kalan süre: ${left}`);
    await page.evaluate(() => { window.__now = Date.now.bind(Date); const at = window.__now(); Date.now = () => at + 400 * 86400000; window.dispatchEvent(new Event('focus')); });
    await page.waitForFunction(() => document.querySelector('main [data-remaining]')?.textContent === 'Randevu saati geldi', { timeout: 20000 });
    await page.evaluate(() => { Date.now = window.__now; window.dispatchEvent(new Event('focus')); });
    await page.waitForFunction((t) => document.querySelector('main [data-remaining]')?.textContent.split(' ')[0] === t, { timeout: 20000 }, left[0].split(' ')[0]);
    await settle();
    await h.shot('p23-01-randevularim');
  });

  await step('Yeni talep penceresi yalnızca boş saatleri gösterir', async () => {
    await h.click('Randevu Al', 'main button');
    for (const t of ['Yeni Randevu Talebi', 'Danışmanınızdan yeni bir görüşme talep ediniz.', 'Görüşme Konusu', 'Açıklama', 'Randevu Talebi Gönder', 'Önce tarih seçin']) await h.waitText(t);
    if (!(await page.$eval('[role=dialog] select', (s) => s.disabled))) throw new Error('tarih seçilmeden saat açık');
    await typeDate(nextDay((w) => w === 6));
    await h.waitText('Hafta sonu randevu alınamaz');
    const wednesday = nextDay((w) => w === 3);
    await typeDate(wednesday);
    await h.waitText('uygun saat');
    const times = await page.$$eval('[role=dialog] select option', (o) => o.map((x) => x.value).filter(Boolean));
    if (times.includes('14:00') || !times.includes('13:30') || !times.includes('09:00')) throw new Error(`saatler: ${times}`);
    await h.shot('p23-02-talep-penceresi');
  });

  await step('Talep gönderilir: Beklemede görünür, danışmana ulaşır', async () => {
    await typeDate(monday);
    await page.waitForFunction(() => [...document.querySelectorAll('[role=dialog] select option')].some((o) => o.value === '11:30'), { timeout: 10000 });
    await page.select('[role=dialog] select', '11:30');
    await page.type('[role=dialog] input[role=combobox]', 'Bireysel Görüşme');
    await page.type('[role=dialog] textarea', 'Ders programı hakkında konuşmak istiyorum.');
    await h.click('Randevu Talebi Gönder', '[role=dialog] button');
    await h.waitText('Randevu talebiniz danışmanınıza gönderildi.');
    await closed();
    await page.waitForFunction(() => document.querySelector('[data-stat=pending] dd').textContent === '1', { timeout: 10000 });
    const card = (await cards()).find((x) => x.text.includes('Bireysel Görüşme'));
    if (card?.status !== 'pending' || !card.text.includes('Beklemede') || !card.text.includes(trDate(monday)) || !card.text.includes('11:30') || !card.text.includes('Detaylar')) throw new Error(JSON.stringify(card));
    const home = await call('/advising/home', { token: D });
    if (!home.requests.some((r) => r.subject === 'Bireysel Görüşme')) throw new Error('danışmana ulaşmadı');
    await h.click('Randevu Al', 'main button');
    await h.waitText('Bekleyen bir görüşme talebiniz var.');
    if (!(await page.$eval('[role=dialog] button[type=submit]', (b) => b.disabled))) throw new Error('ikinci talep açık');
    await h.click('Vazgeç', '[role=dialog] button');
    await closed();
  });

  await step('Süzgeçler yalnızca seçilen durumu gösterir', async () => {
    for (const [name, status] of [['Beklemede', 'pending'], ['Onaylandı', 'approved'], ['İptal Edildi', 'cancelled']]) {
      const list = await filter(name);
      if (!list.length || list.some((x) => x.status !== status)) throw new Error(`${name}: ${list.map((x) => x.status)}`);
    }
    const past = await filter('Geçmiş');
    if (past.some((x) => x.status !== 'past')) throw new Error('geçmiş süzgeci');
    await filter('Tümü');
  });

  await step('Talep ayrıntısı ve onaylı iptal', async () => {
    await openCard('Bireysel Görüşme');
    for (const t of ['Talep Detayları', 'Talebiniz danışmanınızın yanıtını bekliyor.', 'İstenen tarih', 'Ders programı hakkında konuşmak istiyorum.']) await h.waitText(t);
    await h.shot('p23-03-talep-ayrintisi');
    await h.click('Talebi İptal Et', '[role=dialog] button');
    await h.waitText('Talebiniz iptal edilsin mi?');
    await h.click('Vazgeç', '[role=dialog] button');
    await h.click('Talebi İptal Et', '[role=dialog] button');
    await h.click('Evet, iptal et', '[role=dialog] button');
    await h.waitText('Talebiniz iptal edildi.');
    await closed();
    await page.waitForFunction(() => document.querySelector('[data-stat=pending] dd').textContent === '0', { timeout: 10000 });
    const card = (await cards()).find((x) => x.text.includes('Bireysel Görüşme'));
    if (card.status !== 'cancelled') throw new Error(card.status);
    await openCard('Bireysel Görüşme');
    await h.waitText('Bu talebi siz iptal ettiniz.');
    if ((await dialogText()).includes('Talebi İptal Et')) throw new Error('iptal düğmesi duruyor');
    await h.click('Kapat', '[role=dialog] button');
    await closed();
  });

  await step('Danışmanın onayı ve iptali sayfaya yansır', async () => {
    const proposedAt = new Date(`${monday}T15:00:00+03:00`).toISOString();
    const { request } = await call('/advising/meeting-requests', { token: S, method: 'POST', body: { subject: 'Staj görüşmesi', proposedAt } });
    const { meeting } = await call(`/advising/meeting-requests/${request._id}/approve`, { token: D, method: 'POST', body: { scheduledAt: proposedAt, note: 'Odama bekliyorum' } });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => [...document.querySelectorAll('[data-appointment=approved] h2')].some((x) => x.textContent === 'Staj görüşmesi'), { timeout: 10000 });
    await openCard('Staj görüşmesi');
    for (const t of ['Randevu Detayları', 'Randevunuz onaylandı.', 'Süre ve kanal', 'Danışmanınızın notu', 'Odama bekliyorum']) await h.waitText(t);
    await h.click('Kapat', '[role=dialog] button');
    await closed();
    await call(`/advising/meetings/${meeting._id}`, { token: D, method: 'PATCH', body: { status: 'cancelled' } });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => [...document.querySelectorAll('[data-appointment=cancelled] h2')].some((x) => x.textContent === 'Staj görüşmesi'), { timeout: 10000 });
  });

  await step('375 px taşma ve erişilebilirlik ihlali yok (sayfa ve pencere)', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await settle();
      for (const where of ['sayfa', 'pencere']) {
        if (where === 'pencere') {
          await h.click('Randevu Al', 'main button');
          await h.waitText('Yeni Randevu Talebi');
          await settle();
        }
        const v = await h.axe();
        if (v.length) bad.push(`${width} ${where}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
        const o = await h.overflowX();
        if (o.scroll > o.width) bad.push(`${width} ${where}: taşma ${o.scroll}px (${o.culprits.join(', ')})`);
        if (width === 375) await h.shot(`p23-mobil-${where}`);
      }
      await page.keyboard.press('Escape');
      await closed();
    }
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;;; '));
  });

  await step('Danışman iptal edilen talebi doğru durumuyla görür; öğrenci olmayan sayfaya giremez', async () => {
    const mine = (await call('/advising/meeting-requests?status=cancelled', { token: D })).requests;
    await h.login('danisman@ods.edu.tr');
    await h.goto(`/danisman/gorusme-talepleri/${mine.find((r) => r.subject === 'Bireysel Görüşme')._id}`);
    for (const t of ['Görüşme Talebi', 'Bireysel Görüşme', 'İptal Edildi']) await h.waitText(t);
    if (await h.hasText('Onayla ve görüşme oluştur')) throw new Error('iptal edilen talep onaylanabiliyor');
    await h.goto('/ogrenci/randevularim');
    if (new URL(page.url()).pathname !== '/danisman') throw new Error(`adres: ${page.url()}`);
  });
}
