// P7 (Faz 4 ile güncellendi): KVKK kapısı, öğrenci dosyasının görünürlüğü ve denetim kaydı
export const title = 'KVKK aydınlatma onayı, öğrenci dosyası, denetim kaydı (P7)';

export default async function privacy({ page, h, step }) {
  await step('KVKK kararı vermemiş öğrenci girişte tek onaylı kapıyı görür; onaylamadan geçemez; onaydan sonra ana sayfa açılır', async () => {
    await h.login('ogrenci3@ods.edu.tr');
    await page.waitForSelector('[data-consent-gate]');
    for (const t of ['KVKK Bilgilendirme ve Onay', 'Metinler taslaktır', 'KVKK Aydınlatma ve Açık Rıza Metni', 'Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni', 'Açık Rıza: Sağlık ve Özel Durum Bilgileri', 'Açık rıza vermeden devam et']) await h.waitText(t);
    if (await page.$('aside nav')) throw new Error('kapıda menü görünüyor');
    // Adım 50: dört metin tek metin (tek açılır kutu, alt başlıklar)
    if ((await page.$$('[data-consent-gate] [data-combined-text]')).length !== 1 || (await page.$$('[data-consent-gate] [aria-expanded]')).length !== 1) throw new Error('metinler tek metin değil');
    // Adım 45: tek onay — bir onay kutusu, ayrı ayrı rıza seçimi yok
    if ((await page.$$('[data-consent-gate] input')).length !== 1) throw new Error('kapıda birden çok seçim var');
    const disabled = () => page.$eval('[data-consent-gate] .btn-primary', (b) => b.disabled);
    if (!(await disabled())) throw new Error('onaylanmadan kaydedilebiliyor');
    await page.click('[data-consent-check]');
    if (await disabled()) throw new Error('onaydan sonra düğme kapalı');
    await h.shot('p7-01-kvkk-kapisi');
    await h.click('Onayla ve devam et', '[data-consent-gate] button');
    await page.waitForSelector('aside nav', { timeout: 15000 });
    if (!page.url().endsWith('/ogrenci')) throw new Error(`karardan sonra: ${page.url()}`);
    await h.goto('/ogrenci/bilgi-formu?adim=7');
    await h.waitText('Okundu ve onaylandı');
  });

  await step('Bölüm başkanı öğrenci dosyasında formu görür; belgeler gösterilmez', async () => {
    await h.logout();
    await h.login('bolumbaskani@ods.edu.tr');
    await h.waitText('Bölüm Başkanı');
    await h.goto('/admin/ogrenciler');
    await page.type('input[type=search]', 'Ali Demir');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
    await h.click('Ali Demir', 'tbody a');
    await h.waitText('Öğrenci Detayları');
    await page.waitForSelector('[data-form-view]');
    await h.waitText('2. Aile Bilgisi');
    if (await page.$('[aria-label="Belgeler"]')) throw new Error('belgeler yönetime gösteriliyor');
    await h.shot('p7-02-ogrenci-dosyasi');
  });

  await step('İşlem Geçmişi yalnızca önemli işlemleri listeler; görüntülemeler sayfada yoktur', async () => {
    await h.click('İşlem Geçmişi', 'nav a');
    await h.waitText('Henüz işlem bulunmuyor.');
    if (await h.hasText('Öğrenci profili görüntülendi')) throw new Error('görüntüleme listeleniyor');
    await h.shot('p7-03-denetim');
  });

}
