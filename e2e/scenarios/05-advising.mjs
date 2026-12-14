// P5: görüşmeler
export const title = 'Görüşmeler (P5)';

export default async function advising({ page, h, step }) {
  const fill = (labelText, value) =>
    page.evaluate(
      (l, v) => {
        const field = [...(document.querySelector('[role=dialog]') || document).querySelectorAll('label, div')].find((x) => x.querySelector(':scope > .label')?.textContent.trim() === l);
        const el = field?.querySelector('input, textarea, select');
        if (!el) throw new Error(`alan yok: ${l}`);
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      },
      labelText,
      value,
    );
  const submitModal = (btn) => h.click(btn, '[role=dialog] button');

  await step('Danışman girişte ana sayfayı görür; menüde yalnızca istenen sayfalar vardır', async () => {
    await h.login('danisman@ods.edu.tr');
    for (const t of ['Anasayfa', 'Öğrenci Durumu', 'Yaklaşan Görüşmeler']) await h.waitText(t);
    if (await page.$('main table')) throw new Error('ana sayfada öğrenci tablosu var');
    await h.shot('p5-01-pano');
    const menu = await page.$$eval('nav a', (a) => [...new Set(a.map((x) => x.textContent.replace(/\d+$/, '').trim()))]);
    if (menu.join() !== 'Anasayfa,Öğrencilerim,Görüşmelerim,Görüşme Saatlerim,E-posta,Belgeler,Burs Talebi,Raporlarım') throw new Error(`menü: ${menu}`);
  });

  await step('Görüşme planlanır; ayrıntıdan özet ve özel not eklenir', async () => {
    await h.click('Görüşmelerim', 'nav a');
    await h.waitText('Görüşme Kayıtları');
    await h.click('Yeni Görüşme', 'button');
    await page.waitForSelector('[data-new-meeting] input[data-pick]');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + 8 * 86400000));
    await fill('Tarih', day.split('-').reverse().join('.'));
    await fill('Saat', '09:15');
    await fill('Konu', 'Staj sonrası değerlendirme');
    await h.click('Ali Demir', '[data-new-meeting] li label');
    await submitModal('Görüşme Oluştur');
    await h.waitText('Görüşme planlandı');
    await h.click('Staj sonrası değerlendirme', 'tbody td');
    await h.waitText('Görüşme Detayları');
    await h.click('Düzenle', 'button');
    await fill('Görüşülen konular', 'Staj raporu birlikte gözden geçirilecek.');
    await fill('Danışman notu', 'GIZLI-DANISMAN-NOTU');
    await submitModal('Kaydet');
    await h.waitText('Görüşme güncellendi.');
    await h.waitText('Staj raporu birlikte gözden geçirilecek.');
    await h.shot('p5-02-gorusmeler');
  });

  await step('Öğrenci penceresinde görüşme ve danışman geçmişi görünür', async () => {
    await h.goto('/danisman/ogrenciler');
    await h.click('Ali Demir', 'tbody button');
    for (const t of ['Görüşmeler', 'Staj sonrası değerlendirme', 'Danışman geçmişi']) await h.waitText(t);
    await page.keyboard.press('Escape');
  });

  await step('Öğrenci randevusunu ve geçmiş görüşmesini görür, özel notu görmez', async () => {
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    const hidden = async () => {
      if (await h.hasText('GIZLI-DANISMAN-NOTU')) throw new Error('özel not öğrenciye görünüyor');
      if (await h.hasText('Çalıştığı için ders saatleri önemli')) throw new Error('seed özel notu öğrenciye görünüyor');
      if (await h.hasText('Elif Şahin')) throw new Error('grup görüşmesindeki diğer öğrenci görünüyor');
    };
    await h.click('Randevularım', 'nav a');
    await h.waitText('Staj sonrası değerlendirme');
    await hidden();
    await h.click('Görüşmelerim', 'nav a');
    await h.waitText('Dönem başı ders seçimi');
    if (await h.hasText('Staj sonrası değerlendirme')) throw new Error('yapılmamış görüşme geçmişte');
    await h.click('Detaylar', 'main button');
    await h.waitText('Ders yükü ve staj planı konuşuldu.');
    await hidden();
    await h.shot('p5-04-ogrenci-gorusmeler');
    await page.keyboard.press('Escape');
  });

}
