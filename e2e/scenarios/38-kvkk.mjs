// Faz 4: KVKK — herkese açık aydınlatma metni, "KVKK ve Onaylarım", rızanın geri alınması ve etkisi (öğrenci formu,
// danışman ve bölüm başkanı ekranları), dışa aktarma uyarıları, kapının erişilebilirliği.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const title = 'KVKK: tek onay, rıza vermeden devam, geri alma ve etkileri';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'package.json'));

export default async function kvkk({ page, h, step, stack }) {
  const { MongoClient } = require('mongodb');
  const client = await MongoClient.connect(stack.testUri);
  const users = client.db().collection('users');
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const token = async (email, role) => (await (await fetch(`${stack.apiUrl}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Demo1234', ...(role ? { role } : {}) }) })).json()).token;
  const a11y = async (where) => {
    const issues = await h.axe();
    if (issues.length) throw new Error(`${where}: ${JSON.stringify(issues)}`);
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`${where} taşma: ${o.culprits}`);
  };

  try {
    await step('Giriş sayfasından herkese açık aydınlatma metni açılır', async () => {
      await page.goto(`${stack.base}/giris`, { waitUntil: 'networkidle0' });
      await h.click('KVKK Aydınlatma Metni', 'a');
      await page.waitForFunction(() => location.pathname === '/kvkk-aydinlatma', { timeout: 10000 });
      for (const t of ['Veri sorumlusu', 'Haklarınız (KVKK m.11)', 'TASLAK', 'Açık Rıza: Sağlık ve Özel Durum Bilgileri']) await h.waitText(t);
    });

    await step('Öğrenci: menüden "KVKK ve Onaylarım"; tek onay, kapsadığı metinler, tarih; alt bilgide bağlantılar', async () => {
      await h.login('ogrenci@ods.edu.tr');
      await h.click('KVKK ve Onaylarım', 'nav a');
      await page.waitForSelector('[data-kvkk-page] [data-consent-row="bundle"]');
      if ((await page.$$('[data-consent-row]')).length !== 1) throw new Error('birden çok onay satırı');
      const state = await page.$eval('[data-consent-row="bundle"] [data-state]', (e) => e.textContent);
      // Adım 50: tek metin; ayrı ayrı metin durumu listesi yok
      if (state !== 'Verildi' || (await page.$$('[data-consent-part]')).length || (await page.$$('[data-kvkk-page] [data-combined-text]')).length !== 1) throw new Error(state);
      await h.click('Metni oku', '[data-combined-text] button');
      for (const t of ['Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni', 'Açık Rıza: Sağlık ve Özel Durum Bilgileri', 'Açık Rıza: Kişisel İletişim Bilgilerinin Kullanılması']) await h.waitText(t);
      await h.waitText('Karar Geçmişi');
      const footer = await page.$$eval('[data-kvkk-footer] a', (a) => a.map((x) => x.textContent));
      if (!footer.includes('KVKK Aydınlatma Metni') || !footer.includes('KVKK ve Onaylarım')) throw new Error(`alt bilgi: ${footer}`);
    });

    await step('Onay geri alınır: uyarı, onay, bütün açık rızalar geri alınır, sağlık cevapları silinir', async () => {
      await h.click('Onayımı geri al', '[data-consent-row="bundle"] button');
      await page.waitForSelector('[role="dialog"]');
      await h.waitText('SİLİNİR');
      await h.click('Onayımı geri al', '[role="dialog"] button');
      await h.waitText('cevaplarınız kayıtlarınızdan silindi');
      const state = await page.$eval('[data-consent-row="bundle"] [data-state]', (e) => e.textContent);
      if (state !== 'Verilmedi') throw new Error(state);
      const saved = (await users.findOne({ email: 'ogrenci@ods.edu.tr' })).consents;
      if (saved.aydinlatma?.granted !== true || ['acik_riza_danismanlik', 'acik_riza_ozel_nitelikli', 'iletisim'].some((t) => saved[t]?.granted !== false)) throw new Error(JSON.stringify(saved));
      // Karar geçmişinde her karar tek satır
      const rows = await page.$$eval('[data-history-row]', (r) => r.map((x) => x.children[1].textContent));
      if (rows[0] !== 'Onay geri alındı / verilmedi' || rows.length > 4) throw new Error(`geçmiş: ${rows}`);
      await h.shot('p38-01-geri-alindi');
    });

    await step('Bilgi Formu: sağlık soruları sorulmaz, yerine açıklama; formun başında KVKK notu', async () => {
      await h.goto('/ogrenci/bilgi-formu?adim=1');
      await page.waitForSelector('[data-no-special]');
      if (await h.hasText('Kan Grubunuz')) throw new Error('kan grubu sorusu duruyor');
      await page.waitForSelector('[data-kvkk-note]');
      await h.goto('/ogrenci/bilgi-formu?adim=6');
      await page.waitForSelector('[data-no-special]');
      if (await h.hasText('Şehit veya Gazi Yakını mısınız?')) throw new Error('özel durum sorusu duruyor');
    });

    await step('Danışman: onay geri alınınca form yerine açıklama ve listede işaret', async () => {
      await h.logout();
      await h.login('danisman@ods.edu.tr');
      await h.goto('/danisman/ogrenciler');
      await page.waitForSelector('tbody tr[data-student] [data-no-share]');
      await h.click('Ali Demir', 'tbody button');
      await page.waitForSelector('[data-no-consent]');
      if (await page.$('[data-form-view]')) throw new Error('form görünüyor');
      await h.shot('p38-02-danisman-paylasim-yok');
      await page.keyboard.press('Escape');
    });

    await step('Bölüm başkanı: öğrenci dosyasında açıklama, Raporlar\'da KVKK onay durumu, Excel penceresinde uyarı', async () => {
      await h.logout();
      await h.login('bolumbaskani@ods.edu.tr');
      await h.goto('/admin/ogrenciler');
      await page.type('input[type=search]', 'Ali Demir');
      await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
      await h.click('Ali Demir', 'tbody a');
      await page.waitForSelector('[data-no-consent]');
      await h.goto('/admin/ogrenciler');
      await page.waitForSelector('tbody tr[data-student]');
      await h.click('Excel’e Aktar', 'button');
      await page.waitForSelector('[data-export] [data-kvkk-export]');
      await page.keyboard.press('Escape');
      await h.goto('/admin/raporlar');
      await page.waitForSelector('[data-consent-report] [data-without-sharing]');
      const listed = await page.$eval('[data-without-sharing]', (e) => e.textContent);
      if (!listed.includes('Ali Demir') || !listed.includes('Rıza vermedi')) throw new Error(listed);
      await h.shot('p38-03-onay-raporu');
    });

    await step('Kapı ve "KVKK ve Onaylarım": erişilebilirlik ve 375 px', async () => {
      await h.logout();
      await users.updateOne({ email: 'ogrenci2@ods.edu.tr' }, { $unset: { consents: '' } });
      await page.setViewport({ width: 375, height: 800 });
      await h.login('ogrenci2@ods.edu.tr');
      await page.waitForSelector('[data-consent-gate]');
      await settle();
      await a11y('kapı');
      await h.shot('p38-04-kapi-telefon');
      // Açık rıza isteğe bağlıdır: rıza vermeden devam edilebilir
      await page.click('[data-consent-decline]');
      await page.waitForFunction(() => location.pathname === '/ogrenci' && !document.querySelector('[data-consent-gate]'), { timeout: 15000 });
      const saved = (await users.findOne({ email: 'ogrenci2@ods.edu.tr' })).consents;
      if (saved.aydinlatma?.granted !== true || ['acik_riza_danismanlik', 'acik_riza_ozel_nitelikli', 'iletisim'].some((t) => saved[t]?.granted !== false)) throw new Error(JSON.stringify(saved));
      await h.goto('/kvkk');
      await page.waitForSelector('[data-consent-row]');
      await settle();
      await a11y('KVKK ve Onaylarım');
      // Onay sonradan tek düğmeyle verilir
      await h.click('Onay ver', '[data-consent-row="bundle"] button');
      await h.waitText('Onayınız kaydedildi');
      if ((await page.$eval('[data-consent-row="bundle"] [data-state]', (e) => e.textContent)) !== 'Verildi') throw new Error('onay verilemedi');
      await page.setViewport({ width: 1366, height: 860 });
    });
  } finally {
    await client.close();
  }
}
