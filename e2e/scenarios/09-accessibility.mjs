// P9: erişilebilirlik (axe-core: critical/serious = 0), 375 px'te yatay taşma yok, klavye ile pencere
export const title = 'Erişilebilirlik, 375 px uyumluluk ve klavye kullanımı (P9)';

const PAGES = {
  admin: ['/admin', '/admin/ogrenciler', '/admin/danismanlar', '/admin/universite', '/admin/raporlar', '/admin/denetim'],
  danisman: ['/danisman', '/danisman/ogrenciler', '/danisman/gorusmeler', '/danisman/burs', '/danisman/raporlar'],
  ogrenci: ['/ogrenci', '/ogrenci/bilgi-formu', '/ogrenci/bilgi-formu?adim=2', '/ogrenci/bilgi-formu?adim=3', '/ogrenci/bilgi-formu?adim=4', '/ogrenci/bilgi-formu?adim=5', '/ogrenci/bilgi-formu?adim=6', '/ogrenci/bilgi-formu?adim=7', '/ogrenci/gorusmeler', '/ogrenci/randevularim'],
};
const ACCOUNTS = { admin: 'bolumbaskani@ods.edu.tr', danisman: 'danisman@ods.edu.tr', ogrenci: 'ogrenci@ods.edu.tr' };

export default async function accessibility({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 300, timeout: 8000 }).catch(() => {});
  const audit = async (where) => {
    const v = await h.axe();
    if (v.length) throw new Error(`${where}: ${v.map((x) => `${x.impact} ${x.id} (${x.help}) → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
  };

  await step('Giriş sayfası: kritik/ciddi erişilebilirlik ihlali yok', async () => {
    await h.goto('/giris');
    await audit('/giris');
  });

  for (const role of Object.keys(PAGES)) {
    await step(`${role}: tüm ana sayfalarda kritik/ciddi ihlal yok`, async () => {
      await h.login(ACCOUNTS[role]);
      for (const p of PAGES[role]) {
        await h.goto(p);
        await settle();
        await audit(p);
      }
    });
  }

  await step('Klavye: pencere Escape ile kapanır, odak açan düğmeye döner', async () => {
    await h.login('danisman@ods.edu.tr');
    await h.goto('/danisman/gorusmeler');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Yeni Görüşme')), { timeout: 10000 });
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Yeni Görüşme')).focus());
    await page.keyboard.press('Enter');
    await page.waitForSelector('[role=dialog]');
    // Tab odak tuzağı: 40 kez Tab → odak hâlâ pencerenin içinde
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => document.querySelector('[role=dialog]').contains(document.activeElement)))) throw new Error('odak pencereden kaçtı');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
    const back = await page.evaluate(() => document.activeElement?.textContent.includes('Yeni Görüşme'));
    if (!back) throw new Error('odak açan düğmeye dönmedi');
  });

  await step('375 px: ana sayfalarda yatay kaydırma yok', async () => {
    await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
    const bad = [];
    for (const role of Object.keys(PAGES)) {
      await h.login(ACCOUNTS[role]);
      for (const p of PAGES[role]) {
        await h.goto(p);
        await settle();
        const o = await h.overflowX();
        if (p === '/admin' || p === '/danisman' || p === '/ogrenci') await h.shot(`p9-mobil-${role}`);
        if (o.scroll > o.width) bad.push(`${p}: ${o.scroll}px > ${o.width}px (${o.culprits.join(', ')})`);
      }
    }
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;; '));
  });
}
