// Görüşmelerim (öğrenci): özet kartlar, tarih aralığı (Uygula / Temizle), geçmiş kartları ve ayrıntı
import { addPastMeetings } from '../lib/records.mjs';

export const title = 'Öğrenci Görüşmelerim: geçmiş, tarih aralığı ve ayrıntı';

export default async function studentMeetings({ page, h, step, stack }) {
  const call = async (url, { token, method = 'GET', body } = {}) => {
    const r = await fetch(`${stack.apiUrl}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234' } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const cards = () => page.$$eval('main [data-meeting] h3', (x) => x.map((e) => e.textContent));
  const stat = (key) => page.$eval(`main [data-stat=${key}] dd`, (e) => e.textContent);
  const type = async (index, value) => {
    const input = (await page.$$('main form input'))[index];
    await input.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    if (value) await input.type(value);
  };
  const shown = (n, total) => page.waitForFunction((t) => document.querySelector('main [data-shown]')?.textContent === t, { timeout: 10000 }, `Gösterilen: ${n} / ${total} görüşme`);
  let D;
  let ali;

  await step('Henüz görüşme yoksa açıklayıcı mesaj', async () => {
    D = await token('danisman@ods.edu.tr');
    ali = (await call('/students/me/home', { token: await token('ogrenci@ods.edu.tr') })).student._id;
    for (const m of (await call(`/advising/meetings?studentId=${ali}`, { token: D })).meetings) await call(`/advising/meetings/${m._id}`, { token: D, method: 'PATCH', body: { status: 'cancelled' } });
    await h.login('ogrenci@ods.edu.tr');
    await h.click('Görüşmelerim', 'nav a');
    await h.waitText('Henüz gerçekleştirilmiş bir görüşmeniz bulunmamaktadır.');
    if ((await stat('total')) !== '0' || (await stat('last')) !== '—') throw new Error('boş sayılar');
  });

  await step('Yapılan görüşmeler görünür: sayılar, kartlar ve gösterilen sayısı', async () => {
    const add = async (when, name, extra = {}) => {
      const [id] = await addPastMeetings(stack, 'danisman@ods.edu.tr', [{ studentIds: [ali], scheduledAt: new Date(`${when}+03:00`), title: name }]);
      await call(`/advising/meetings/${id}`, { token: D, method: 'PATCH', body: { status: 'done', summary: `${name}: ders yükü konuşuldu.`, privateNote: 'GIZLI-NOT', ...extra } });
    };
    await add('2026-11-20T10:00:00', 'Akademik Danışmanlık');
    await add('2026-11-12T13:30:00', 'Ders Seçimi Hakkında');
    await add('2026-10-05T09:00:00', 'Staj Görüşmesi', { shared: false });
    await call('/advising/meetings', { token: D, method: 'POST', body: { studentIds: [ali], scheduledAt: new Date(Date.now() + 9 * 86400000).toISOString(), topic: 'academic', title: 'Gelecek randevu' } });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await shown(3, 3);
    for (const t of ['Danışmanınız ile gerçekleştirdiğiniz görüşmelerin geçmişini görüntüleyebilirsiniz.', 'Toplam Görüşme', 'Son Görüşme', 'Tarih Aralığı', 'Başlangıç Tarihi', 'Bitiş Tarihi', 'Temizle', 'Uygula', 'Görüşme Geçmişi', 'Gerçekleşti', 'Danışman: ', '13:30', '12.11.2026', 'Detaylar']) await h.waitText(t);
    if ((await cards()).join() !== 'Akademik Danışmanlık,Ders Seçimi Hakkında,Staj Görüşmesi') throw new Error(`kartlar: ${await cards()}`);
    if ((await stat('total')) !== '3' || (await stat('last')) !== '20.11.2026') throw new Error(`sayılar: ${await stat('total')} ${await stat('last')}`);
    if (await h.hasText('Gelecek randevu')) throw new Error('gelecek randevu geçmişte');
    if (await page.$('main select, main input[type=search]')) throw new Error('ek süzgeç var');
    await settle();
    await h.shot('p24-01-gorusmelerim');
  });

  await step('Tarih aralığı yalnızca Uygula ile süzer; Temizle hepsini geri getirir', async () => {
    await type(0, '01.11.2026');
    await type(1, '30.11.2026');
    if ((await cards()).length !== 3) throw new Error('Uygula’dan önce süzüldü');
    await h.click('Uygula', 'main button');
    await shown(2, 3);
    if ((await stat('total')) !== '3') throw new Error('toplam değişti');
    if (!page.url().includes('baslangic=2026-11-01')) throw new Error(page.url());
    await page.reload({ waitUntil: 'networkidle0' });
    await shown(2, 3);
    await type(0, '01.01.2025');
    await type(1, '31.12.2025');
    await h.click('Uygula', 'main button');
    await h.waitText('Seçilen tarih aralığında görüşme bulunmuyor.');
    await type(1, '01.01.2024');
    await h.waitText('Başlangıç tarihi bitiş tarihinden sonra olamaz.');
    if (!(await page.$eval('main form button[type=submit]', (b) => b.disabled))) throw new Error('ters aralık uygulanabiliyor');
    await h.click('Temizle', 'main button');
    await shown(3, 3);
    if (await page.$$eval('main form input', (x) => x.some((i) => i.value))) throw new Error('alanlar temizlenmedi');
  });

  await step('Ayrıntı: konu, tarih, saat, danışman ve paylaşılan özet; özel not yok', async () => {
    const open = (name) => page.$$eval('main [data-meeting]', (x, n) => x.find((e) => e.querySelector('h3').textContent === n).querySelector('button').click(), name);
    await open('Akademik Danışmanlık');
    for (const t of ['Görüşme Detayları', 'Konu', '20.11.2026', '10:00', 'Dr. Öğr. Üyesi Mehmet Yılmaz', 'Görüşülen konular', 'Akademik Danışmanlık: ders yükü konuşuldu.']) await h.waitText(t);
    if (await h.hasText('GIZLI-NOT')) throw new Error('özel not görünüyor');
    await h.shot('p24-02-ayrinti');
    await h.click('Kapat', '[role=dialog] button');
    await open('Staj Görüşmesi');
    await h.waitText('Bu görüşme için sizinle paylaşılan bir özet yok.');
    if (await h.hasText('Staj Görüşmesi: ders yükü konuşuldu.')) throw new Error('paylaşılmayan özet görünüyor');
    await h.click('Kapat', '[role=dialog] button');
  });

  await step('375 px taşma ve erişilebilirlik ihlali yok; başka rol sayfaya giremez', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await settle();
      const v = await h.axe();
      if (v.length) bad.push(`${width}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
      const o = await h.overflowX();
      if (o.scroll > o.width) bad.push(`${width}: taşma ${o.scroll}px (${o.culprits.join(', ')})`);
    }
    await h.shot('p24-03-mobil');
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;;; '));
    await h.login('danisman@ods.edu.tr');
    await h.goto('/ogrenci/gorusmeler');
    if (new URL(page.url()).pathname !== '/danisman') throw new Error(`adres: ${page.url()}`);
  });
}
