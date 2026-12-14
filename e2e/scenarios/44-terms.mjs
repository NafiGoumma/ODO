// Faz 10: Dönemler. Bölüm başkanı "Dönemler"de etkin ve planlı dönemi görür, ders kayıt haftasını düzeltir, onayla
// dönem geçişi yapar (etkin dönem kapanır, kapanmış dönemin tarihleri düzeltilemez); danışman "Görüşmelerim"de dönem
// süzgecini görür; öğrenciye "yeni dönem" bildirimi gider. Arşivdeki öğrenciler "Kayıt Durumu: Arşiv" ile görülür.
export const title = 'Dönemler: tarih düzeltme, ilerleme ve özet, erken geçiş koruması ve geri alma, Dönem Arşivi, dönem süzgeci';

export default async function terms({ page, h, step }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const status = (name) => page.$eval(`[data-term="${name}"]`, (e) => e.dataset.termStatus);
  let active;
  let next;

  await step('Bölüm başkanı: Dönemler → etkin ve planlı dönem; ders kayıt haftası düzeltilir', async () => {
    await h.login('bolumbaskani@ods.edu.tr');
    await h.click('Dönemler', 'nav a');
    await page.waitForSelector('[data-term-status="active"]');
    active = await page.$eval('[data-term-status="active"]', (e) => e.dataset.term);
    next = await page.$eval('[data-term-status="planned"]', (e) => e.dataset.term);
    await page.$eval('[data-term-status="active"] button', (b) => b.click());
    await page.waitForSelector('#donem');
    const inputs = await page.$$('#donem input[inputmode=numeric]');
    const start = await inputs[0].evaluate((e) => e.value);
    await inputs[1].click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    const [dd, mm, yy] = start.split('.');
    const plus = new Date(Date.UTC(Number(yy), Number(mm) - 1, Number(dd) + 9));
    await inputs[1].type(`${String(plus.getUTCDate()).padStart(2, '0')}.${String(plus.getUTCMonth() + 1).padStart(2, '0')}.${plus.getUTCFullYear()}`);
    await h.click('Kaydet', '[role=dialog] button');
    await h.waitText('Dönem tarihleri kaydedildi.');
    await h.shot('p43-01-donemler');
  });

  await step('Adım 52: etkin dönem kartı (hafta, kalan gün, ilerleme) ve dönem özeti', async () => {
    await page.waitForSelector('[data-active-term] [role=progressbar]');
    const week = await page.$eval('[data-week]', (e) => e.textContent);
    if (!/^\d+\. hafta/.test(week)) throw new Error(week);
    await page.waitForSelector('[data-active-term] [data-term-summary]');
    for (const t of ['Görüşme', 'Bilgi Formu', 'Belge', 'Mezun']) await h.waitText(t);
    await settle();
    await h.shot('p51-01-donem-karti');
  });

  await step('Adım 51: erken geçişte uyarı; dönem adı yazılmadan geçilemez; geçiş yapılır', async () => {
    await h.click(`${next} dönemine geç`, 'button');
    await h.waitText(`${next} dönemine geçilsin mi?`);
    await page.waitForSelector('[data-early-warning]');
    const go = () => page.$$eval('[role=dialog] button', (b) => b.find((x) => x.textContent.includes('Evet, geç')).disabled);
    if (!(await go())) throw new Error('ad yazılmadan geçiş düğmesi açık');
    await page.type('[data-type-name]', active);
    if (await go()) throw new Error('ad yazıldıktan sonra düğme kapalı');
    await new Promise((r) => setTimeout(r, 500)); // pencerenin açılış geçişi bitsin (renk karşıtlığı ölçümü)
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.click('Evet, geç', '[role=dialog] button');
    await h.waitText(`${active} kapandı, ${next} etkinleşti`);
    await settle();
    if ((await status(active)) !== 'closed' || (await status(next)) !== 'active') throw new Error('durumlar değişmedi');
    if (await page.$(`[data-term="${active}"] button`)) throw new Error('kapanmış dönemde düzeltme düğmesi var');
  });

  await step('Adım 51: geçiş geri alınır (eski dönem yeniden etkin), sonra yeniden yapılır', async () => {
    await page.waitForSelector('[data-undo]');
    await h.click('Geçişi geri al', '[data-undo] button');
    await h.click('Geçişi geri al', '[role=dialog] button');
    await h.waitText(`Geçiş geri alındı: ${active} yeniden etkin`);
    await settle();
    if ((await status(active)) !== 'active' || (await status(next)) !== 'planned' || (await page.$('[data-undo]'))) throw new Error('geri alınmadı');
    await h.click(`${next} dönemine geç`, 'button');
    await page.type('[data-type-name]', active);
    await h.click('Evet, geç', '[role=dialog] button');
    await h.waitText(`${active} kapandı, ${next} etkinleşti`);
  });

  await step('Adım 53 ve 57: Dönem Arşivi: özet, görüşmeler (tıklayınca tamamı), belgeler, mezunlar; Excel düğmesi; erişilebilirlik', async () => {
    await page.click(`[data-term="${active}"] [data-open-archive]`);
    await h.waitText(`${active} — Dönem Arşivi`);
    await page.waitForSelector('[data-archive-summary]');
    await page.waitForSelector('[data-archive-tab="meetings"]');
    await h.waitText('Görüşmenin tamamını');
    // Adım 57: tarihe tıklayınca görüşmenin tamamı
    if (await page.$('[data-open-meeting]')) {
      await page.click('[data-open-meeting]');
      await page.waitForSelector('[data-admin-meeting] dl, [data-admin-meeting] [data-no-content]');
      await h.waitText('Öğrenciler');
      await new Promise((r) => setTimeout(r, 400));
      const issues0 = await h.axe();
      if (issues0.length) throw new Error(JSON.stringify(issues0));
      await h.shot('p57-01-gorusme-tamami');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[data-admin-meeting]'));
    }
    await page.waitForSelector('[data-archive-excel]:not([disabled])');
    await settle();
    let issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.shot('p53-01-donem-arsivi');
    await h.click('Belgeler', '[role=tablist] button');
    await page.waitForSelector('[data-archive-tab="documents"]');
    await h.click('Mezunlar', '[role=tablist] button');
    await page.waitForSelector('[data-archive-tab="graduates"]');
    await settle();
    issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await page.setViewport({ width: 375, height: 800 });
    await settle();
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
    await h.click('Dönemler', 'main a');
    await page.waitForSelector('[data-term]');
  });

  await step('Adım 55–56: Yeni dönem ekle (Yaz): yıl sorulmaz, tarihler önerilir, ad tarihten; türe uymayan ay uyarısı; eklenir ve iptal edilir', async () => {
    await h.click('Yeni dönem ekle', 'button');
    await page.waitForSelector('[data-new-term]');
    if ((await page.$$('[data-new-term] select')).length !== 1) throw new Error('akademik yıl seçimi hâlâ var');
    await page.waitForSelector('[data-new-term-name]');
    if (!/^\d{4}-\d{4} Güz$/.test(await page.$eval('[data-new-term-name]', (e) => e.textContent))) throw new Error('Güz önerisi yok');
    await page.select('[data-new-term] select', 'yaz');
    await page.waitForFunction(() => /Yaz$/.test(document.querySelector('[data-new-term-name]')?.textContent || ''));
    const name = await page.$eval('[data-new-term-name]', (e) => e.textContent);
    const start = await page.$eval('[data-new-term] input[inputmode=numeric]', (e) => e.value);
    const year = Number(start.slice(-4));
    if (name !== `${year - 1}-${year} Yaz`) throw new Error(`ad tarihten değil: ${name} / ${start}`);
    // Türe uymayan ay: Yaz için Mart başlangıcı
    const first = await page.$('[data-new-term] input[inputmode=numeric]');
    await first.click({ clickCount: 3 });
    await first.type(`01.03.${year}`);
    await page.waitForSelector('[data-wrong-month]');
    if (!(await page.$eval('[role=dialog] .btn-primary', (b) => b.disabled))) throw new Error('uyumsuz ayda Ekle açık');
    await first.click({ clickCount: 3 });
    await first.type(start);
    await page.waitForFunction((n) => document.querySelector('[data-new-term-name]')?.textContent === n, {}, name);
    await new Promise((r) => setTimeout(r, 500));
    const issues = await h.axe();
    if (issues.length) throw new Error(JSON.stringify(issues));
    await h.click('Ekle', '[role=dialog] button');
    await h.waitText(`${name} eklendi (Planlandı).`);
    await page.waitForSelector(`[data-term="${name}"][data-term-status="planned"]`);
    await h.waitText('elle eklendi');
    await page.click(`[data-term="${name}"] [data-cancel-term]`);
    await page.type('[data-cancel-term-reason]', 'Yaz okulu açılmayacak');
    await h.click('Dönemi iptal et', '[role=dialog] button');
    await h.waitText(`${name} iptal edildi.`);
    await page.waitForSelector(`[data-term="${name}"][data-term-status="cancelled"]`);
    await h.waitText('İptal nedeni: Yaz okulu açılmayacak');
  });

  await step('Tüm Öğrenciler: "Kayıt Durumu: Arşiv" seçeneği var', async () => {
    await h.click('Tüm Öğrenciler', 'nav a');
    await page.waitForSelector('[data-matched]');
    const options = await page.$$eval('select option', (o) => o.map((x) => x.textContent));
    if (!options.includes('Arşiv')) throw new Error('Arşiv seçeneği yok');
  });

  await step('Danışman: Görüşmelerim dönem süzgeci; öğrenciye yeni dönem bildirimi; 375 px', async () => {
    await h.logout();
    await h.login('danisman@ods.edu.tr');
    await h.click('Görüşmelerim', 'nav a');
    await h.waitText('Dönem').catch(async (e) => { await h.shot('p43-hata-gorusmeler'); throw e; });
    const terms = await page.$$eval('label', (l) => [...(l.find((x) => x.querySelector(':scope > .label')?.textContent === 'Dönem')?.querySelectorAll('option') || [])].map((o) => o.textContent));
    if (!terms.includes('Tümü')) throw new Error(`dönem seçenekleri: ${terms}`);
    await h.logout();
    await h.login('ogrenci@ods.edu.tr');
    await h.openBell().catch(async (e) => { await h.shot('p43-hata-zil'); throw e; });
    await h.waitText(`Yeni dönem başladı (${next})`).catch(async (e) => { await h.shot('p43-hata-bildirim'); throw e; });
    await page.keyboard.press('Escape');
    await h.logout();
    await h.login('bolumbaskani@ods.edu.tr');
    await page.setViewport({ width: 375, height: 800 });
    await h.goto('/admin/donemler');
    await page.waitForSelector('[data-term]');
    const o = await h.overflowX();
    if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
    await page.setViewport({ width: 1366, height: 860 });
  });
}
