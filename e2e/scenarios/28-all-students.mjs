// Yönetici "Tüm Öğrenciler": süzgeçler, tablo, satır menüsü, öğrenci dosyası, seçim, Excel ve danışman değiştirme
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Yönetici Tüm Öğrenciler';

export default async function allStudents({ page, h, step, stack }) {
  const call = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${data.message || ''}`);
    return data;
  };
  const token = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Demo1234', ...(email === 'bolumbaskani@ods.edu.tr' && { role: 'admin' }) } })).token;
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const rows = () => page.$$eval('tbody tr[data-student]', (trs) => trs.map((tr) => ({ id: tr.dataset.student, cells: [...tr.cells].map((c) => c.textContent.trim()) })));
  const matched = () => page.$eval('[data-matched]', (e) => Number(e.textContent.replace(/\D/g, '')));
  const waitMatched = async (n) => page.waitForFunction((x) => Number(document.querySelector('[data-matched]')?.textContent.replace(/\D/g, '')) === x, { timeout: 10000 }, n);
  const choose = async (text, value) => {
    await page.evaluate((l) => {
      document.querySelectorAll('[data-pick]').forEach((e) => e.removeAttribute('data-pick'));
      [...document.querySelectorAll('form label')].find((x) => x.querySelector(':scope > .label')?.textContent === l).querySelector('select').dataset.pick = 'x';
    }, text);
    await page.select('[data-pick]', value);
  };
  const selectedCount = () => page.$eval('[data-selected]', (e) => Number(e.textContent.replace(/\D/g, '')));
  const menu = async (id, item) => {
    await page.click(`tr[data-student="${id}"] button[aria-haspopup]`);
    await page.waitForSelector('[data-row-menu]');
    await h.click(item, '[data-row-menu] button');
  };
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ods-excel-'));
  let T;
  let all;
  let advisors;

  await step('Sayfa menüden açılır: toplam, arama, dört süzgeç ve birleştirilmiş sütunlar', async () => {
    T = await token('bolumbaskani@ods.edu.tr');
    all = (await call('/admin/directory', { token: T })).total;
    advisors = (await call('/admin/directory/options', { token: T })).advisors;
    await h.login('bolumbaskani@ods.edu.tr');
    if (await h.hasText('Öğrenci Arama')) throw new Error('eski sayfa menüde duruyor');
    await h.click('Tüm Öğrenciler', 'nav a');
    await page.waitForSelector('tbody tr[data-student]');
    await settle();
    for (const t of ['Sistemde kayıtlı tüm öğrencileri görüntüleyin ve yönetin.', 'Öğrenci Ara', 'Filtreler', 'Filtreleri temizle', 'Filtreleri Uygula', 'Öğrenci Listesi']) await h.waitText(t);
    const labels = await page.$$eval('form fieldset .label', (els) => els.map((e) => e.textContent));
    if (labels.join() !== 'Sınıf,Danışman,Bilgi Formu,Kayıt Durumu,Engel Durumu,Kan Grubu') throw new Error(`süzgeçler: ${labels}`);
    const head = await page.$$eval('thead th', (els) => els.map((e) => e.textContent.trim()));
    if (head.join('|') !== '|Öğrenci|Bölüm ve Sınıf|Danışman|Bilgi Formu|Kayıt|İşlemler') throw new Error(`sütunlar: ${head}`);
    // Birleştirilen sütunlarda numara, bölüm ve sınıf kaybolmaz
    const one = (await call('/admin/directory', { token: T })).students[0];
    const cells = (await rows()).find((r) => r.id === one._id).cells;
    if (!cells[1].includes(one.studentNo) || !cells[2].includes(one.department.name) || !cells[2].includes(`${one.classYear}. Sınıf`)) throw new Error(`satır: ${cells.join(' | ')}`);
    if ((await rows()).length !== 10 || (await matched()) !== all || !(await page.$eval('[data-total]', (e) => e.textContent)).includes(String(all))) throw new Error('sayılar tutmuyor');
    const bad = await page.$$eval('button', (b) => b.map((x) => x.textContent).filter((t) => /(^|\s)(sil|kalıcı)(\s|$)/i.test(t)));
    if (bad.length) throw new Error(`silme düğmesi: ${bad}`);
    const wide = await page.$eval('[aria-label="Öğrenci tablosu"]', (e) => e.scrollWidth - e.clientWidth);
    if (wide > 1) throw new Error(`tablo 1366 px ekranda ${wide} px taşıyor`);
    // Adım 54: uyruk "Sınıf" hücresinde
    if (one.nationality && !cells[2].includes(`Uyruk: ${one.nationality}`)) throw new Error(`uyruk yok: ${cells[2]}`);
        await h.shot('p28-01-liste');
  });

  await step('Süzgeçler “Filtreleri Uygula” ile uygulanır; arama ile birleşir ve temizlenir', async () => {
    const one = advisors.find((a) => a.active);
    const own = (await call(`/admin/directory?advisor=${one._id}`, { token: T })).matched;
    const choices = await page.$$eval('form option', (o) => o.map((x) => x.textContent));
    if (choices.includes('Atanmamış')) throw new Error('"Atanmamış" süzgeci duruyor');
    await choose('Danışman', one._id);
    await settle();
    if ((await matched()) !== all) throw new Error('uygulamadan süzdü');
    await h.click('Filtreleri Uygula', 'form button');
    await waitMatched(own);
    const shown = await rows();
    if (!shown.every((r) => r.cells[3].replace(/^Danışman: /, '') === one.name)) throw new Error('başka danışmanın öğrencisi listede');
    await page.type('input[type=search]', 'zzqq');
    await h.waitText('Öğrenci bulunamadı');
    await h.click('Filtreleri temizle', 'form button');
    await waitMatched(all);
    if ((await page.$eval('input[type=search]', (e) => e.value)) !== '') throw new Error('arama temizlenmedi');
    await page.type('input[type=search]', 'ali');
    const found = (await call('/admin/directory?q=ali', { token: T })).matched;
    await waitMatched(found);
    await h.click('Filtreleri temizle', 'form button');
    await waitMatched(all);
    await settle();
  });

  await step('Satır menüsü: form önizlemesi ve öğrenci dosyası; geri dönünce seçim korunur', async () => {
    const complete = (await call('/admin/directory?form=complete&limit=50', { token: T })).students.find((s) => s.advisor);
    await page.type('input[type=search]', complete.studentNo);
    await waitMatched(1);
    await settle();
    await page.click(`tr[data-student="${complete._id}"] input[type=checkbox]`);
    await menu(complete._id, 'Bilgi Formunu Görüntüle');
    await page.waitForSelector('[role=dialog] iframe[data-preview]', { timeout: 15000 });
    await h.waitText('Yazdır');
    await settle();
    await h.shot('p28-02-form');
    await h.click('Kapat', '[role=dialog] button');
    await menu(complete._id, 'Öğrenci Detaylarını Görüntüle');
    await h.waitText('Öğrenci Detayları');
    // Adım 57: öğrenci dosyasında görüşmeler bölümü
    await page.waitForSelector('[data-student-meetings] ul, [data-student-meetings] p.text-sm');
    await h.waitText('Danışman Geçmişi');
    await page.waitForSelector('[data-form-view]');
    await settle();
    await h.shot('p28-03-detay');
    await h.click('Tüm Öğrenciler', 'main a');
    await page.waitForSelector('[data-selected]');
    if ((await selectedCount()) !== 1 || (await page.$eval('input[type=search]', (e) => e.value)) !== complete.studentNo) throw new Error('seçim ya da arama korunmadı');
    await h.click('Seçimi temizle', 'main button');
    await h.click('Filtreleri temizle', 'form button');
    await waitMatched(all);
  });

  await step('Eksik formda tamamlanmayan alanlar yazılır', async () => {
    const missing = (await call('/admin/directory?form=incomplete', { token: T })).students[0];
    await page.type('input[type=search]', missing.studentNo);
    await waitMatched(1);
    await settle();
    await menu(missing._id, 'Bilgi Formunu Görüntüle');
    await page.waitForSelector('[role=dialog] iframe[data-preview="incomplete"]', { timeout: 15000 });
    await h.waitText('Bu form eksiktir.');
    await h.click('Yazdır', '[role=dialog] button');
    await page.waitForSelector('[data-incomplete-warning]');
    await h.click('Vazgeç', '[role=dialog] button');
    await settle();
    await h.shot('p28-04-eksik');
    await h.click('Kapat', '[role=dialog] button');
    await h.click('Filtreleri temizle', 'form button');
    await waitMatched(all);
    await settle();
  });

  await step('Seçim sayfalar arasında korunur; "Tüm Öğrencileri Seç" bütün sayfaları seçer', async () => {
    const boxes = await page.$$('tbody input[type=checkbox]');
    await boxes[0].click();
    await boxes[1].click();
    await h.click('Sonraki sayfa', 'main button').catch(() => page.click('button[aria-label="Sonraki sayfa"]'));
    await h.waitText('Sayfa 2 /');
    await settle();
    await (await page.$('tbody input[type=checkbox]')).click();
    if ((await selectedCount()) !== 3) throw new Error(`seçili: ${await selectedCount()}`);
    await h.click('Seçimi temizle', 'main button');
    if (await page.$('[data-select-matching]')) throw new Error('süzgeç yokken "Filtrelenen" düğmesi görünüyor');
    await h.click(`Tüm Öğrencileri Seç (${all})`, 'main button');
    await page.waitForFunction((n) => Number(document.querySelector('[data-selected]')?.textContent) === n, { timeout: 10000 }, all);
    await h.click('Seçimi temizle', 'main button');
  });

  await step('Excel penceresi seçilen sütunlarla dosya indirir', async () => {
    const client = await page.createCDPSession();
    await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await h.click('Excel’e Aktar', 'section[aria-label="Öğrenci Listesi"] button');
    await page.waitForSelector('[data-export]');
    for (const t of ['Hangi öğrencileri dışa aktarmak istiyorsunuz?', 'Seçilen Öğrenciler', 'Filtrelenen Tüm Öğrenciler', 'Tüm Öğrenciler', 'Excel’de Bulunacak Sütunlar', 'Kayıt Durumu']) await h.waitText(t);
    if (!(await page.$eval('input[name=scope][value=selected]', (e) => e.disabled))) throw new Error('seçim yokken seçilenler açık');
    await page.click('input[data-column=department]');
    await settle();
    await h.shot('p28-05-excel');
    await h.click('Excel Dosyasını Oluştur', '[role=dialog] button');
    await h.waitText(`Excel dosyası oluşturuldu: ${all} öğrenci`);
    const end = Date.now() + 10000;
    while (!fs.readdirSync(folder).some((f) => f.endsWith('.xlsx')) && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
    if (!fs.readdirSync(folder).some((f) => /^ogrenciler-.*\.xlsx$/.test(f))) throw new Error(`dosya yok: ${fs.readdirSync(folder)}`);
  });

  await step('Danışman değiştirme yok: toplu işlemlerde yalnızca Excel', async () => {
    const boxes = await page.$$('tbody input[type=checkbox]');
    await boxes[0].click();
    const bulk = await page.$$eval('section[aria-label="Toplu işlemler"] button', (b) => b.map((x) => x.textContent.trim()));
    if (bulk.some((t) => /Danışman/.test(t)) || !bulk.includes('Excel’e Aktar')) throw new Error(`toplu işlemler: ${bulk}`);
    await h.click('Seçimi temizle', 'main button');
    if (await h.hasText('Danışman Değiştir')) throw new Error('Danışman Değiştir hâlâ görünüyor');
  });

  await step('375 px taşma yok; erişilebilirlik ihlali yok; hata durumunda yeniden dene', async () => {
    await h.goto('/admin/ogrenciler');
    await page.waitForSelector('tbody tr[data-student]');
    await settle();
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await h.shot('p28-07-telefon');
    await page.setViewport({ width: 1366, height: 860 });
    // Liste alınamazsa hata yazılır; "Tekrar dene" ile gelir
    let blocked = true;
    await page.setRequestInterception(true);
    page.on('request', (r) => (blocked && /\/api\/admin\/directory\?/.test(r.url()) ? r.abort('blockedbyclient') : r.continue()));
    await h.goto('/admin/ogrenciler');
    await h.waitText('Liste alınamadı.');
    blocked = false;
    await h.click('Tekrar dene', 'main button');
    await page.waitForSelector('tbody tr[data-student]');
    fs.rmSync(folder, { recursive: true, force: true });
  });
}
