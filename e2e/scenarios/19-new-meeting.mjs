// Yeni Görüşme Oluştur: iki bölümlü form, arama ve süzgeçlerle öğrenci seçimi, grup görüşmesi
export const title = 'Yeni Görüşme: bilgiler, öğrenci seçimi ve oluşturma';

export default async function newMeeting({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const wait = (selector, text) => page.waitForFunction((s, t) => document.querySelector(s)?.textContent === t, { timeout: 10000, polling: 200 }, selector, text);
  const set = (selector, value) => page.$eval(selector, (el, v) => {
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, value);
  const field = (labelText) => page.evaluate((l) => {
    const el = [...document.querySelectorAll('[data-new-meeting] label')].find((x) => x.querySelector(':scope > .label')?.textContent === l).querySelector('input, select, textarea');
    el.dataset.field = l;
    return `[data-field="${l}"]`;
  }, labelText);
  const submit = () => h.click('Görüşme Oluştur', '[data-new-meeting] button[type=submit]');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + 9 * 86400000));
  const trDay = day.split('-').reverse().join('.');
  let all;

  const openForm = async () => {
    await h.click('Yeni Görüşme', 'button');
    await page.waitForSelector('[data-new-meeting] input[data-pick]');
  };

  await step('Form iki bölümden oluşur; istenen metinler ve süzgeçler görünür', async () => {
    const T = (await call('/auth/login', { method: 'POST', body: { email: 'danisman@ods.edu.tr', password: 'Demo1234' } })).token;
    all = (await call('/danisman/my-students/selection', { token: T })).students;
    await h.login('danisman@ods.edu.tr');
    await h.click('Görüşmelerim', 'nav a');
    await openForm();
    for (const t of ['Yeni Görüşme Oluştur', 'Yeni bir öğrenci görüşmesi planlayın.', 'Danışman', '1. Görüşme Bilgileri', '2. Katılacak Öğrenciler', 'Öğrenci Seçimi', 'Bir veya birden fazla', 'Filtrelere uyan öğrenciler listelenir.', 'Filtreleri Temizle', 'Öğrenci Listesi', 'Tümünü Seç (', 'Seçilen Öğrenciler', 'Henüz öğrenci seçilmedi.', 'İptal', 'Görüşme Oluştur']) await h.waitText(t);
    const placeholders = await page.$$eval('[data-new-meeting] [placeholder], [data-new-meeting] option', (e) => e.map((x) => x.getAttribute('placeholder') || x.textContent));
    for (const t of ['Görüşme tarihini seçiniz', 'Görüşme saatini seçiniz', 'Görüşme konusunu giriniz...', 'Görüşmenin içeriği veya amacı hakkında açıklama yazınız...', 'Öğrenci adı, soyadı veya öğrenci no ile ara...']) if (!placeholders.includes(t)) throw new Error(`yok: ${t}`);
    const labels = await page.$$eval('[data-new-meeting] label > .label', (e) => e.map((x) => x.textContent));
    if (JSON.stringify(labels) !== JSON.stringify(['Tarih', 'Saat', 'Görüşme şekli', 'Konu', 'Açıklama', 'Sınıf', 'Öğretim Türü', 'Kayıt Durumu', 'Bilgi Formu'])) throw new Error(`alanlar: ${labels}`);
    await wait('[data-list-range]', `1–${Math.min(5, all.length)} / ${all.length} öğrenci`);
    await settle();
    await h.shot('p19-01-form');
  });

  await step('Eksik bilgiyle görüşme oluşmaz', async () => {
    await submit();
    await h.waitText('Görüşme tarihini seçiniz.');
    await set(await field('Tarih'), trDay);
    await submit();
    await h.waitText('Görüşme saatini seçiniz.');
    await set(await field('Saat'), '10:45');
    await submit();
    await h.waitText('Görüşme konusunu giriniz.');
    await set(await field('Konu'), 'Dönem planlama toplantısı');
    await submit();
    await h.waitText('En az bir öğrenci seçiniz.');
  });

  await step('Seçim sayfalar arasında korunur; arama ve süzgeçler listeyi daraltır; kişi çıkarılabilir', async () => {
    await page.click(`[data-new-meeting] input[data-pick="${all[0]._id}"]`);
    await wait('[data-chosen-count]', '1 Öğrenci');
    await page.click('[aria-label="Öğrenci sayfaları"] button[aria-label="Sonraki sayfa"]');
    await page.waitForSelector(`[data-new-meeting] input[data-pick="${all[5]._id}"]`);
    await page.click(`[data-new-meeting] input[data-pick="${all[5]._id}"]`);
    await wait('[data-chosen-count]', '2 Öğrenci');
    await page.click('[aria-label="Öğrenci sayfaları"] button[aria-label="Önceki sayfa"]');
    await page.waitForSelector(`[data-new-meeting] input[data-pick="${all[0]._id}"]:checked`);
    await set('[data-new-meeting] input[aria-label="Öğrenci ara"]', all[0].studentNo);
    await wait('[data-list-count]', '1 öğrenci');
    await h.click('Filtreleri Temizle', '[data-new-meeting] button');
    await wait('[data-list-count]', `${all.length} öğrenci`);
    await page.click(`[data-new-meeting] button[aria-label="${all[5].name} seçimden çıkar"]`);
    await wait('[data-chosen-count]', '1 Öğrenci');
  });

  await step('"Tümünü Seç" / "Filtreye Uyan Tüm Öğrencileri Seç" bütün sayfaları seçer', async () => {
    await set(await field('Bilgi Formu'), 'incomplete');
    const open = all.filter((s) => s.form === 'incomplete');
    await wait('[data-list-count]', `${open.length} öğrenci`);
    await h.waitText(`Filtreye Uyan Tüm Öğrencileri Seç (${open.length})`);
    await page.click('[data-select-filtered]');
    const expected = new Set([all[0]._id, ...open.map((s) => s._id)]).size;
    await wait('[data-chosen-count]', `${expected} Öğrenci`);
    await page.click('[data-select-filtered]');
    await wait('[data-chosen-count]', `${expected - open.length} Öğrenci`);
    await h.click('Filtreleri Temizle', '[data-new-meeting] button');
    await wait('[data-list-count]', `${all.length} öğrenci`);
    await page.click('[data-select-filtered]');
    await wait('[data-chosen-count]', `${all.length} Öğrenci`);
    await h.shot('p19-02-secim');
  });

  await step('Görüşme Oluştur: tek grup kaydı "Yaklaşan" olarak tabloda ve ayrıntıda tüm öğrenciler', async () => {
    await set(await field('Açıklama'), 'Bahar dönemi planı konuşulacak.');
    await submit();
    await h.waitText('Görüşme planlandı');
    await h.waitText('Dönem planlama toplantısı');
    const row = await page.$$eval('tbody tr', (trs) => trs.find((t) => t.textContent.includes('Dönem planlama toplantısı'))?.textContent);
    for (const t of [trDay, '10:45', `+${all.length - 1}`, 'Danışman', 'Yaklaşan']) if (!row.includes(t)) throw new Error(`satır: ${t} yok (${row})`);
    await h.click('Dönem planlama toplantısı', 'tbody td');
    await h.waitText('Katılan öğrenciler');
    for (const s of all) await h.waitText(s.name);
    await h.waitText('Bahar dönemi planı konuşulacak.');
    await h.shot('p19-03-ayrinti');
  });

  await step('Dolu saate ikinci görüşme açıklamalı hata verir; İptal formu kapatır', async () => {
    await h.click('Görüşmelerim', 'nav a');
    await openForm();
    await set(await field('Tarih'), trDay);
    await set(await field('Saat'), '11:00');
    await set(await field('Konu'), 'Çakışan görüşme');
    await page.click(`[data-new-meeting] input[data-pick="${all[0]._id}"]`);
    await submit();
    await h.waitText('Bu zamanda başka bir görüşmeniz var');
    await h.click('İptal', '[data-new-meeting] button');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
  });

  await step('Erişilebilirlik ihlali yok; 375 px genişlikte form taşmaz', async () => {
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      await h.goto('/danisman/gorusmeler');
      await page.waitForSelector('tbody tr');
      await openForm();
      await settle();
      const over = await page.$eval('[role=dialog]', (e) => [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right + 1).slice(0, 3).map((x) => x.tagName + '.' + String(x.className).slice(0, 30)));
      if (over.length) bad.push(`${width}: taşan ${over}`);
      for (const v of await h.axe()) bad.push(`${width}: ${v.id} ${v.nodes[0]}`);
      await h.shot(`p19-04-${width}`);
      await page.keyboard.press('Escape');
    }
    if (bad.length) throw new Error(bad.join(' | '));
  });
}
