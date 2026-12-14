// Kalıcılık ve oturum: arayüzden yapılan değişiklik sayfa yenileme, çıkış/giriş ve sunucunun yeniden
// başlatılmasından sonra korunur; süresi dolan ya da bozulan oturum giriş sayfasına döner.
export const title = 'Kalıcılık, korumalı sayfalar ve oturum süresi';

const PHONE = '0532 111 22 33';

export default async function persistence({ page, h, step, stack }) {
  const PASSWORD = 'Demo1234';
  const token = () => page.evaluate(() => localStorage.getItem('ods_token'));
  const settle = () => page.waitForNetworkIdle({ idleTime: 400, timeout: 10000 }).catch(() => {});
  const atLogin = () => page.waitForFunction(() => location.pathname.startsWith('/giris'), { timeout: 15000 });
  const phoneShown = async () => {
    if (!new URL(page.url()).pathname.endsWith('/bilgi-formu')) await h.goto('/ogrenci/bilgi-formu');
    await page.waitForSelector('main input[inputmode=tel]');
    await page.waitForFunction((v) => document.querySelector('main input[inputmode=tel]').value === v, { timeout: 10000 }, PHONE);
  };

  await step('Oturumsuz ziyaretçi korumalı sayfalardan giriş sayfasına yönlendirilir', async () => {
    for (const path of ['/admin', '/danisman', '/ogrenci', '/ogrenci/gorusmeler']) {
      await h.goto(path);
      await atLogin();
    }
  });

  await step('Öğrenci telefonunu arayüzden günceller', async () => {
    await h.login('ogrenci@ods.edu.tr');
    await h.goto('/ogrenci/bilgi-formu');
    await page.waitForSelector('main input[inputmode=tel]');
    await page.click('main input[inputmode=tel]', { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type('main input[inputmode=tel]', PHONE);
    await h.click('Kaydet ve Çık', 'button');
    await page.waitForFunction(() => location.pathname === '/ogrenci', { timeout: 15000 });
  });

  await step('Sayfa yenilenince değer korunur', async () => {
    await page.reload({ waitUntil: 'networkidle0' });
    await phoneShown();
  });

  await step('Çıkış ve yeniden girişten sonra değer korunur', async () => {
    await h.logout();
    if (await token()) throw new Error('çıkışta belirteç silinmedi');
    await h.goto('/ogrenci');
    await atLogin();
    await h.login('ogrenci@ods.edu.tr');
    await phoneShown();
  });

  await step('Sunucu yeniden başlatılınca oturum sürer ve değer korunur', async () => {
    await stack.restartApi();
    await page.reload({ waitUntil: 'networkidle0' });
    await settle();
    await phoneShown();
    await h.shot('qa-15-kalicilik');
  });

  await step('Öğrenci yönetim ve danışman sayfalarına giremez', async () => {
    for (const path of ['/admin', '/admin/ogrenciler', '/danisman/ogrenciler']) {
      await h.goto(path);
      await page.waitForFunction(() => location.pathname === '/ogrenci', { timeout: 10000 });
    }
  });

  await step('Danışman, yeniden başlatmadan sonra yeni değeri ve değişiklik bildirimini görür', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.openBell();
    await h.waitText('profil bilgilerini güncelledi');
    await page.keyboard.press('Escape');
    await h.goto('/danisman/ogrenciler');
    await h.click('Ali Demir', 'tbody button');
    await h.waitText(PHONE);
  });

  await step('Bozulmuş belirteç oturumu kapatır', async () => {
    await page.evaluate(() => localStorage.setItem('ods_token', `${localStorage.getItem('ods_token').slice(0, -4)}abcd`));
    await page.reload({ waitUntil: 'networkidle0' });
    await atLogin();
    if (await token()) throw new Error('geçersiz belirteç silinmedi');
  });

  await step('Süresi dolan oturum sayfa içinde işlem yapılırken giriş sayfasına döner', async () => {
    await stack.restartApi({ JWT_EXPIRES_IN: '6s' });
    await h.login('ogrenci@ods.edu.tr', PASSWORD);
    await h.waitText('Danışman Bilgileri');
    await new Promise((r) => setTimeout(r, 7500));
    // Sayfa yenilenmeden yapılan ilk korumalı istek oturumu sonlandırır
    await page.click('button[aria-label^="Bildirimler"]');
    await atLogin();
    if (await token()) throw new Error('süresi dolan belirteç silinmedi');
    await stack.restartApi();
  });
}
