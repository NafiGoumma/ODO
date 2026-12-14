// Sunum senaryosu: öğrenci → danışman (görüşme planlar) → öğrenci → üniversite yönetimi
export const title = 'Sunum akışı (öğrenci → danışman → görüşme → bildirim)';

export default async function demoFlow({ page, h, step }) {
  const NEW_PHONE = '0555 999 88 77';

  await step('Öğrenci giriş yapar; kimlik başlığı ve danışmanı görünür, deneme etiketi yoktur', async () => {
    await h.login('ogrenci@ods.edu.tr');
    if (!page.url().endsWith('/ogrenci')) throw new Error(`yanlış sayfa: ${page.url()}`);
    await h.waitText('Danışman Bilgileri');
    await page.waitForSelector('[aria-labelledby="bilgilerim"]');
    if (await h.hasText('Demo')) throw new Error('sayfada "Demo" metni var');
    await h.shot('01-ogrenci-profil');
  });

  await step('Öğrenci telefonunu değiştirip kaydeder', async () => {
    await h.click('Bilgi Formu', 'nav a');
    const phone = await page.waitForSelector('main input[inputmode=tel]');
    await phone.click({ clickCount: 3 });
    await phone.type(NEW_PHONE);
    await h.waitText('Kaydedilmemiş değişiklikler var');
    await h.click('Kaydet ve Çık', 'button');
    await page.waitForFunction(() => location.pathname === '/ogrenci', { timeout: 15000 });
    await h.shot('02-ogrenci-kaydetti');
  });

  await step('Danışman bildirimi ve güncel bilgiyi görür', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.openBell();
    await h.waitText('Ali Demir bilgi formunu güncelledi: öğrenci bilgisi');
    await h.shot('03-danisman-bildirim');
    await page.keyboard.press('Escape');
    await h.goto('/danisman/ogrenciler');
    await h.click('Ali Demir', 'tbody button');
    await h.waitText(NEW_PHONE);
    await h.waitText('Profil değişiklik geçmişi');
    await h.shot('04-danisman-ogrenci');
  });

  await step('Danışman öğrenciyle görüşme planlar', async () => {
    await page.keyboard.press('Escape');
    const status = await page.evaluate(async () => {
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('ods_token')}` };
      const mine = await (await fetch('/api/danisman/my-students/selection', { headers })).json();
      const body = { studentIds: [mine.students.find((s) => s.name === 'Ali Demir')._id], scheduledAt: new Date(Date.now() + 7 * 86400000).toISOString(), topic: 'academic', title: 'Sunum görüşmesi' };
      return (await fetch('/api/advising/meetings', { method: 'POST', headers, body: JSON.stringify(body) })).status;
    });
    if (status !== 201) throw new Error(`görüşme planlanamadı: ${status}`);
    await h.goto('/danisman/gorusmeler');
    await h.waitText('Sunum görüşmesi');
    await h.shot('05-danisman-gorusme');
  });

  await step('Öğrenci görüşmeyi bildirimde ve listesinde görür', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await h.openBell();
    await h.waitText('görüşme planladı');
    await h.shot('08-ogrenci-bildirim');
    await page.keyboard.press('Escape');
    await h.goto('/ogrenci/randevularim');
    await h.waitText('Sunum görüşmesi');
  });

  await step('Bölüm başkanı yönetici panelini açar', async () => {
    await page.keyboard.press('Escape');
    await h.logout();
    await h.login('bolumbaskani@ods.edu.tr');
    await h.waitText('Bölüm Başkanı');
    for (const t of ['Toplam Öğrenci', 'Toplam Danışman', 'Öğrenci Durumu', 'Son İşlemler']) await h.waitText(t);
    await h.shot('09-yonetim-panel');
  });

  await step('Çıkış/giriş sonrası oturumlar karışmaz', async () => {
    const me1 = await h.me();
    if (me1.email !== 'bolumbaskani@ods.edu.tr') throw new Error(`beklenen admin, gelen ${me1.email}`);
    await h.logout();
    await h.login('ogrenci3@ods.edu.tr');
    const me2 = await h.me();
    if (me2.email !== 'ogrenci3@ods.edu.tr') throw new Error(`beklenen ogrenci3, gelen ${me2.email}`);
    await h.goto('/admin');
    if (!page.url().endsWith('/ogrenci')) throw new Error(`öğrenci yönetim sayfasına girebildi: ${page.url()}`);
  });
}
