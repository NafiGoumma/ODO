// Faz 6: Danışman "Görüşme Saatlerim"de haftalık saatlerini girer; öğrenci randevu isterken yalnızca bu saatleri görür;
// bölüm başkanı "Görüşme Saatleri"nde bölümün çizelgesini görür, PDF ve Excel indirir. 375 px'te taşma yok.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Danışman görüşme saatleri ve bölüm başkanı çıktısı';

export default async function officeHours({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-saat-'));
  const waitFile = async (re) => {
    for (let i = 0; i < 100; i++) {
      const name = fs.readdirSync(downloads).find((x) => re.test(x) && !x.endsWith('.crdownload'));
      if (name) return fs.readFileSync(path.join(downloads, name));
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`dosya inmedi: ${re}`);
  };
  const row = async (i, { day, from, to, mode, location }) => {
    const r = (await page.$$('[data-hours-row]'))[i];
    const [daySel, modeSel] = await r.$$('select');
    const [fromIn, toIn, locIn] = await r.$$('input');
    await daySel.select(String(day));
    await modeSel.select(mode);
    for (const [input, value] of [[fromIn, from], [toIn, to]]) {
      await input.evaluate((e, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
    }
    await locIn.click({ clickCount: 3 });
    await locIn.type(location);
  };
  // Kampüs takvimiyle bir sonraki Pazartesi ve Salı (yarından itibaren)
  const next = (weekday) => {
    for (let i = 1; i <= 14; i++) {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + i * 86400000));
      if (new Date(`${day}T12:00:00Z`).getUTCDay() === weekday) return day;
    }
    return null;
  };
  const advisorEmail = 'danisman@ods.edu.tr';

  await step('Danışman: menüden "Görüşme Saatlerim"; genel saatler uyarısı; iki aralık kaydedilir', async () => {
    await h.login(advisorEmail);
    await h.click('Görüşme Saatlerim', 'nav a');
    await page.waitForSelector('[data-hours-row]');
    if (!(await page.$('[data-general]'))) throw new Error('genel saatler uyarısı yok');
    // Varsayılan beş satırdan ilk ikisini düzenle, kalanları kaldır
    while ((await page.$$('[data-hours-row]')).length > 2) await page.$$eval('[data-hours-row]', (r) => r[r.length - 1].querySelector('button[aria-label^="Satırı kaldır"]').click());
    await row(0, { day: 1, from: '10:00', to: '11:00', mode: 'in_person', location: 'Oda 214' });
    await row(1, { day: 3, from: '14:00', to: '15:00', mode: 'online', location: 'Teams' });
    await h.click('Kaydet', 'button');
    await h.waitText('Görüşme saatleriniz kaydedildi');
    if (await page.$('[data-general]')) throw new Error('kaydettikten sonra hâlâ genel saatler');
    await h.shot('p39-01-gorusme-saatlerim');
  });

  await step('Çakışan saat kaydedilmez, anlaşılır hata', async () => {
    await h.click('Saat ekle', 'button');
    await page.waitForFunction(() => document.querySelectorAll('[data-hours-row]').length === 3);
    await row(2, { day: 1, from: '10:30', to: '12:00', mode: 'in_person', location: 'Oda 214' });
    await h.click('Kaydet', 'button');
    await h.waitText('çakışıyor');
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('[data-hours-row]');
    if ((await page.$$('[data-hours-row]')).length !== 2) throw new Error('çakışan satır kaydedilmiş');
  });

  await step('Öğrenci: Pazartesi yalnızca 10:00 ve 10:30, saat bilgisi görünür; Salı saat yok', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    // Demo öğrencinin danışmanı danisman@ (seed)
    const slots = (date) => page.evaluate(async (d) => (await (await fetch(`/api/advising/slots?date=${d}`, { headers: { Authorization: `Bearer ${localStorage.getItem('ods_token')}` } })).json()), date);
    const mon = await slots(next(1));
    if (!mon.slots.length || mon.slots.some((t) => t < '10:00' || t >= '11:00')) throw new Error(`Pazartesi saatleri: ${mon.slots}`);
    if (!mon.hours?.some((x) => x.location === 'Oda 214')) throw new Error('saat bilgisi yok');
    const tue = await slots(next(2));
    if (tue.slots.length || !/görüşme saati yok/.test(tue.message)) throw new Error(`Salı: ${JSON.stringify(tue)}`);
    await h.click('Randevularım', 'nav a');
    await settle();
  });

  await step('Bölüm başkanı: "Görüşme Saatleri" çizelgesi; PDF ve Excel iner', async () => {
    await h.logout();
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Görüşme Saatleri', 'nav a');
    await page.waitForSelector('[data-advisor-hours]');
    await h.waitText('Oda 214');
    await h.waitText('Danışmanın belirlediği');
    await h.click('PDF İndir', 'button');
    const pdf = await waitFile(/^gorusme-saatleri-.*\.pdf$/);
    if (!pdf.subarray(0, 5).toString().startsWith('%PDF')) throw new Error('PDF değil');
    await h.click('Excel İndir', 'button');
    const x = await waitFile(/^gorusme-saatleri-.*\.xlsx$/);
    if (x.subarray(0, 2).toString() !== 'PK') throw new Error('Excel değil');
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p39-02-bolum-cizelgesi');
  });

  await step('375 px: iki sayfada taşma yok, erişilebilirlik temiz', async () => {
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    let o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`başkan sayfası taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
    await h.logout();
    await h.login(advisorEmail);
    await page.setViewport({ width: 375, height: 800 });
    await h.goto('/danisman/gorusme-saatlerim');
    await page.waitForSelector('[data-hours-row]');
    o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`danışman sayfası taşma: ${o.culprits}`);
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p39-03-telefon');
    await page.setViewport({ width: 1366, height: 860 });
    fs.rmSync(downloads, { recursive: true, force: true });
  });
}
