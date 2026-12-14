// Öğrenci Ana Sayfa: menü, kimlik, bilgi formu uyarısı, danışman bilgileri ve yaklaşan randevular
import { removeAdvisor } from '../lib/records.mjs';

export const title = 'Öğrenci Ana Sayfa: form uyarısı, danışman ve yaklaşan randevular';

export default async function studentHome({ page, h, step, stack }) {
  const call = async (url, { token, method = 'GET', body } = {}) => {
    const r = await fetch(`${stack.apiUrl}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234' } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const cards = () => page.$$eval('[data-appointment]', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ')));
  const path = () => new URL(page.url()).pathname;
  let home;
  let D;

  await step('Giriş Ana Sayfa’ya açılır; menü, öğrenci ve danışman bilgileri gerçek kayıtlardan', async () => {
    D = await token('danisman@ods.edu.tr');
    const S = await token('ogrenci@ods.edu.tr');
    home = await call('/students/me/home', { token: S });
    await h.login('ogrenci@ods.edu.tr');
    if (path() !== '/ogrenci') throw new Error(`adres: ${path()}`);
    if (await h.hasText('Öğrenci Paneli')) throw new Error('eski alt başlık duruyor');
    const menu = await page.$$eval('nav a', (a) => [...new Set(a.map((x) => x.textContent.trim()))]);
    if (menu.join() !== 'Ana Sayfa,Randevularım,Görüşmelerim,Bilgi Formu,Belgelerim,KVKK ve Onaylarım') throw new Error(`menü: ${menu}`);
    const { student: s, advisor: a } = home;
    for (const t of ['Bilgilerim', s.name, `Öğrenci No: ${s.studentNo}`, 'Fakülte', s.faculty, 'Bölüm', s.department, 'Sınıf', `${s.classYear}. Sınıf`, 'Danışman Bilgileri', a.name, 'Danışmanınız', 'Telefon', a.phone, 'E-posta', a.email, 'Yaklaşan Randevular', 'Tümünü Gör']) await h.waitText(t);
    const links = await page.$$eval('main a[href^="mailto:"], main a[href^="tel:"]', (x) => x.map((e) => e.getAttribute('href')));
    if (links.join() !== `tel:${a.phone.replace(/\s/g, '')},mailto:${a.email}`) throw new Error(`bağlantılar: ${links}`);
    // Adım 49: GANO ve toplam AKTS öğrencinin kendi kartında; Bilgilerim solda, Danışman Bilgileri sağda, randevular altta
    if (typeof s.gpa === 'number') await h.waitText(s.gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    for (const t of typeof s.gpa === 'number' ? ['GANO', 'Toplam AKTS'] : []) await h.waitText(t);
    if (s.nationality) { await h.waitText('Uyruk'); await h.waitText(s.nationality); }
    const box = (id) => page.$eval(`#${id}`, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y }; });
    const [mine, adv, next] = [await box('bilgilerim'), await box('danisman-bilgileri'), await box('yaklasan-randevular')];
    if (!(mine.x < adv.x && Math.abs(mine.y - adv.y) < 2 && next.y > mine.y)) throw new Error(`yerleşim: ${JSON.stringify([mine, adv, next])}`);
    for (const t of ['Burs', 'Genel Bakış', 'Danışmanlık Geçmişi']) if (await page.$eval('main', (m, x) => m.innerText.includes(x), t)) throw new Error(`olmaması gereken: ${t}`);
    await settle();
    await h.shot('p22-01-ana-sayfa');
  });

  await step('Eksik (taslak) formda uyarı görünür ve Bilgi Formu sayfasına götürür', async () => {
    if (home.form.status !== 'complete') throw new Error(`örnek öğrencinin formu gönderilmiş olmalı: ${home.form.status}`);
    const E = await token('ogrenci2@ods.edu.tr');
    const draft = await call('/students/me/form', { token: E, method: 'PUT', body: { form: { personal: { gender: 'female' } } } });
    if (draft.status !== 'draft') throw new Error(draft.message || draft.status);
    await h.login('ogrenci2@ods.edu.tr');
    await page.waitForSelector('[data-form=incomplete]', { timeout: 10000 });
    for (const t of ['Bilgi Formunuz Eksik', 'Eksik', 'Bilgi Formunu Doldur', 'formunuzu doldurunuz.']) await h.waitText(t);
    await h.click('Bilgi Formunu Doldur', 'main a');
    await h.waitText('Öğrenci Bilgi Formu');
    if (path() !== '/ogrenci/bilgi-formu') throw new Error(`adres: ${path()}`);
    await h.login('ogrenci@ods.edu.tr');
  });

  await step('Randevu yoksa mesaj; planlanınca en yakın üçü sırayla görünür', async () => {
    const meetings = (await call('/advising/meetings', { token: D })).meetings;
    const ali = home.student._id;
    for (const m of meetings.filter((x) => x.status === 'scheduled' && x.studentIds.some((s) => s._id === ali))) await call(`/advising/meetings/${m._id}`, { token: D, method: 'PATCH', body: { status: 'cancelled' } });
    await h.goto('/ogrenci');
    await h.waitText('Yaklaşan randevunuz bulunmamaktadır.');
    for (const [days, name] of [[30, 'Dördüncü randevu'], [4, 'Danışman Görüşmesi'], [9, 'Akademik Danışmanlık'], [18, 'Staj planı']]) {
      await call('/advising/meetings', { token: D, method: 'POST', body: { studentIds: [ali], scheduledAt: new Date(Date.now() + days * 86400000).toISOString(), topic: 'academic', title: name } });
    }
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.querySelectorAll('[data-appointment]').length === 3, { timeout: 10000 });
    const list = await cards();
    const order = ['Danışman Görüşmesi', 'Akademik Danışmanlık', 'Staj planı'];
    if (!order.every((t, i) => list[i].includes(t) && list[i].includes(home.advisor.name) && /\d{2}\.\d{2}\.\d{4}/.test(list[i]) && /\d{2}:\d{2}/.test(list[i]))) throw new Error(list.join(' | '));
    if (list.join().includes('Dördüncü')) throw new Error('dördüncü randevu görünüyor');
    // Kalan süre: 4, 9 ve 18 gün sonraki randevular (birkaç saniye geçtiği için 23 saat ve üzeri de olabilir)
    const left = await page.$$eval('[data-remaining]', (x) => x.map((e) => e.textContent));
    if (![4, 9, 18].every((n, i) => left[i] === `${n} gün` || new RegExp(`^${n - 1} gün 23 saat$`).test(left[i]))) throw new Error(`kalan süre: ${left}`);
    if (!list.every((t) => t.includes('Kalan Süre'))) throw new Error('Kalan Süre başlığı yok');
    // Sayfa açıkken süre ilerler: saat 2 gün 3 saat ileri alınınca yeniden hesaplanır
    await page.evaluate(() => { const real = Date.now.bind(Date); window.__now = real; Date.now = () => real() + (2 * 1440 + 180) * 60000; });
    await page.waitForFunction(() => document.querySelector('[data-remaining]')?.textContent.startsWith('1 gün 2'), { timeout: 25000 });
    // Bir saatten az kalınca dakika yazar
    await page.evaluate(() => { Date.now = () => window.__now() + (4 * 1440 - 40) * 60000; });
    await page.waitForFunction(() => /^(39|40) dakika$/.test(document.querySelector('[data-remaining]')?.textContent), { timeout: 25000 });
    await page.evaluate(() => { Date.now = window.__now; window.dispatchEvent(new Event('focus')); });
    await page.waitForFunction(() => /^[34] gün/.test(document.querySelector('[data-remaining]')?.textContent), { timeout: 25000 });
    await h.shot('p22-02-randevular');
    await h.click('Tümünü Gör', 'main a');
    await h.waitText('Dördüncü randevu');
    if (path() !== '/ogrenci/randevularim') throw new Error(`adres: ${path()}`);
  });

  await step('Gönderilmiş formda uyarı yoktur', async () => {
    await h.goto('/ogrenci');
    await page.waitForSelector('[data-form=complete]', { timeout: 10000 });
    for (const t of ['Tamamlandı', 'Bilgi Formunu Görüntüle']) await h.waitText(t);
    if (await h.hasText('formunuzu doldurunuz.') || await h.hasText('Bilgi Formunu Doldur')) throw new Error('uyarı duruyor');
    await h.shot('p22-03-form-tamam');
  });

  await step('Formu başlamamış, danışmansız öğrenci için açıklayıcı durumlar', async () => {
    await removeAdvisor(stack, 'ogrenci3@ods.edu.tr');
    // Faz 4: ogrenci3 KVKK kararını henüz vermemiş demo öğrencisidir; bu adım için kapıdan geçirilir
    const t = (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ogrenci3@ods.edu.tr', password: 'Demo1234' }) })).json()).token;
    await fetch(`${stack.apiUrl}/consents/me`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ decisions: { aydinlatma: true, acik_riza_danismanlik: true, acik_riza_ozel_nitelikli: true, iletisim: true } }) });
    await h.login('ogrenci3@ods.edu.tr');
    for (const t of ['Henüz bir danışman atanmadı.', 'Yaklaşan randevunuz bulunmamaktadır.']) await h.waitText(t);
    await settle();
  });

  await step('Eski Danışmanım adresi ana sayfaya döner; 375 px taşma ve erişilebilirlik ihlali yok', async () => {
    await h.login('ogrenci@ods.edu.tr');
    await h.goto('/ogrenci/danisman');
    await h.waitText('Danışman Bilgileri');
    if (path() !== '/ogrenci') throw new Error(`adres: ${path()}`);
    await settle();
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await settle();
      const v = await h.axe();
      if (v.length) bad.push(`${width}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
      const o = await h.overflowX();
      if (o.scroll > o.width) bad.push(`${width}: taşma ${o.scroll}px (${o.culprits.join(', ')})`);
    }
    await h.shot('p22-04-mobil');
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;;; '));
  });
}
