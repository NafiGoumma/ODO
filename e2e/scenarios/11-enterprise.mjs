// P11: resmî akademik yapı yüklü örnek veriyle yönetici ve danışman sayfaları
export const title = 'Resmî yapıyla yönetici ve danışman sayfaları (P11)';

export default async function enterprise({ page, h, step, stack }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 400, timeout: 15000 }).catch(() => {});
  stack.reseed({ SEED_OFFICIAL_ORG: '1' });

  await step('Yönetici Ana Sayfa ve danışman listesi', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.goto('/admin');
    for (const t of ['Toplam Öğrenci', 'Öğrenci Durumu', 'Son İşlemler']) await h.waitText(t);
    await settle();
    await h.shot('p11-11-yonetim-merkezi');
    await h.goto('/admin/danismanlar');
    await h.waitText('Sistemdeki danışmanları ve öğrenci dağılımını görüntüleyin.');
    await settle();
    await h.shot('p11-12-danismanlar');
  });

  await step('Yönetici ekranlarında kalıcı silme düğmesi yok', async () => {
    for (const p of ['/admin', '/admin/ogrenciler', '/admin/danismanlar', '/admin/denetim']) {
      await h.goto(p);
      await settle();
      const bad = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => `${b.textContent} ${b.getAttribute('aria-label') || ''}`).filter((t) => /(^|\s)(sil|silinsin|kalıcı)(\s|$)/i.test(t)));
      if (bad.length) throw new Error(`${p}: ${bad.join(' | ')}`);
    }
  });

  await step('Danışman öğrenci listesi resmî yapıyla açılır', async () => {
    await h.login('danisman@ods.edu.tr');
    await h.waitText('Öğrenci Durumu');
    await h.goto('/danisman/ogrenciler');
    await h.waitText('Mezun Olabilir mi?');
    await settle();
    await h.shot('p11-16-danisman-ogrencilerim');
  });

  await step('Resmî veriyle yeni ekranlarda erişilebilirlik ihlali ve 375 px taşması yok', async () => {
    const bad = [];
    for (const [email, pages] of [['bolumbaskani@ods.edu.tr', ['/admin', '/admin/ogrenciler', '/admin/danismanlar']], ['danisman@ods.edu.tr', ['/danisman', '/danisman/ogrenciler']], ['ogrenci@ods.edu.tr', ['/ogrenci/bilgi-formu?adim=4']]]) {
      await h.login(email);
      for (const p of pages) {
        await h.goto(p);
        await settle();
        const v = await h.axe();
        if (v.length) bad.push(`${p}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
        await page.setViewport({ width: 375, height: 800 });
        await settle();
        const o = await h.overflowX();
        if (o.scroll > o.width) bad.push(`${p}: 375 px taşma ${o.scroll}px (${o.culprits.join(', ')})`);
        await page.setViewport({ width: 1366, height: 860 });
      }
    }
    if (bad.length) throw new Error(bad.join(' ;;; '));
  });
}
