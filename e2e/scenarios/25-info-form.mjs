// Öğrenci Bilgi Formu: yedi adım, koşullu alanlar, sayaçlar, taslak, belge, özet, onay ve gönderme; danışman görünümü
export const title = 'Öğrenci Bilgi Formu: adımlar, koşullu alanlar, belge ve gönderme';

export default async function infoForm({ page, h, step, stack }) {
  const settle = () => page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => {});
  const choose = (group, text) => page.$$eval(`main [data-choice="${group}"] button`, (b, t) => b.find((x) => x.textContent.trim() === t).click(), text);
  const selectIn = (label, value) => page.$eval(`main select[aria-label="${label}"]`, (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  const typeIn = async (selector, value) => {
    await page.click(selector, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type(selector, value);
  };
  // Değeri React'in izlediği kurucuyla yazar (yeniden çizim sırasında düğüm değişse de seçici üzerinden bulunur)
  const fill = async (selector, value) => {
    await page.waitForSelector(selector);
    await page.$eval(selector, (el, v) => {
      Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await new Promise((r) => setTimeout(r, 40));
  };
  // Sayaç düğmesine tek tek basılır; devre dışıysa basılmaz (ekran her basışta güncellenir)
  const plus = async (name, times = 1) => {
    for (let i = 0; i < times; i++) {
      const sel = `main [data-counter="${name}"] button:last-child`;
      if (await page.$eval(sel, (b) => b.disabled)) return;
      await page.click(sel);
      await new Promise((r) => setTimeout(r, 60));
    }
  };
  const counter = (name) => page.$eval(`main [data-counter="${name}"] output`, (o) => Number(o.textContent));
  const next = async (n) => {
    await h.click('İleri →', 'button');
    await page.waitForFunction((x) => new URLSearchParams(location.search).get('adim') === String(x), { timeout: 15000 }, n);
    await settle();
  };
  const question = (label) => page.evaluate((l) => [...document.querySelectorAll('main [role=group]')].some((g) => g.getAttribute('aria-label') === l), label);

  await step('Form açılır: başlık, gizlilik notu, yedi adım ve hesaptan gelen bilgiler', async () => {
    await h.login('ogrenci2@ods.edu.tr');
    await h.click('Bilgi Formu', 'nav a');
    for (const t of ['Öğrenci Bilgi Formu', 'Lütfen aşağıdaki bilgileri eksiksiz ve doğru bir şekilde doldurunuz.', 'gizlilikle korunmaktadır', 'Formun İlerlemesi', '1 / 7', 'Başlanmadı', 'Elif Şahin', 'Hesabınızdan otomatik doldurulur', 'Kaydet ve Çık', 'İleri →']) await h.waitText(t);
    const steps = await page.$$eval('main ol li', (x) => x.map((e) => e.textContent.replace(/^\d/, '').trim()));
    if (steps.join() !== 'Öğrenci Bilgisi,Aile Bilgisi,Barınma Bilgisi,Maddi Durum,Sosyal Durum,Özel Durumlar,Belge ve Onay') throw new Error(`adımlar: ${steps}`);
    const readonly = await page.$$eval('main input[readonly]', (x) => x.map((e) => e.value));
    if (!readonly.includes('Elif Şahin') || !readonly.some((v) => /^\d{9}$/.test(v))) throw new Error(`hesap: ${readonly}`);
    if (await h.hasText('Spor') || await h.hasText('Yetenekler')) throw new Error('eski form bölümü duruyor');
    await h.shot('p25-01-ogrenci-bilgisi');
  });

  await step('1. adım: seçim düğmeleri ve tarih; İleri taslağı kaydeder', async () => {
    await selectIn('Doğum yeri', 'Konya');
    const date = await page.$('main input[inputmode=numeric]');
    await date.type('12.04.2005');
    for (const name of ['Cinsiyet', 'Öğrenim türü', 'E-posta adresi']) {
      const field = await page.$eval(`main input[aria-label="${name}"]`, (e) => ({ value: e.value, readOnly: e.readOnly }));
      if (!field.readOnly || !field.value || field.value.includes('kayıtlı değil')) throw new Error(`${name}: ${JSON.stringify(field)}`);
    }
    await typeIn('main input[inputmode=tel]', '0555 123 45 67');
    await typeIn('main textarea', 'Selçuklu, Konya');
    await choose('health', 'Hayır');
    await choose('disability', 'Var (raporlu)');
    await selectIn('Kan grubu', 'ab_pos');
    await fill('main input[aria-label="T.C. kimlik numarası"]', '10000001234');
    await fill('main input[aria-label="Önceki mezun olunan okul"]', 'Meram Lisesi');
    await fill('main input[aria-label="Engel oranı"]', '45');
    await fill('main input[aria-label="Engel türü"]', 'görme');
    if ((await page.$$eval('main select[aria-label="Kan grubu"] option', (o) => o.map((x) => x.textContent))).join() !== 'Seçiniz,A Rh+,A Rh-,B Rh+,B Rh-,AB Rh+,AB Rh-,0 Rh+,0 Rh-,Bilmiyorum') throw new Error('kan grubu seçenekleri');
    if ((await page.$$eval('main [data-choice=disability] button', (b) => b.map((x) => x.textContent))).join() !== 'Yok,Var (raporlu),Var (raporsuz)') throw new Error('engel seçenekleri');
    await h.waitText('Kaydedilmemiş değişiklikler var');
    await next(2);
    await h.waitText('Son kayıt:');
    await h.waitText('Taslak');
  });

  await step('2. adım: vefat eden ebeveynde engel ve "birlikte mi" sorusu gizlenir; kardeş sayaçları sınırlı', async () => {
    await typeIn('main input[placeholder="Anne Adı Soyadı"]', 'Ayşe Şahin');
    await choose('mother-alive', 'Evet');
    await selectIn('Anne eğitim durumu', 'high_school');
    await choose('mother-disability', 'Yok');
    await typeIn('main input[placeholder="Baba Adı Soyadı"]', 'Veli Şahin');
    await choose('father-alive', 'Hayır');
    await selectIn('Baba eğitim durumu', 'bachelor');
    if (await page.$('main [data-choice=father-disability]')) throw new Error('vefat edenin engel sorusu görünüyor');
    if (await question('Anne ve Babanız Birlikte mi Yaşıyor?')) throw new Error('birlikte mi sorusu görünüyor');
    await page.waitForSelector('main [data-choice=pre-death]'); // yalnızca biri vefat ettiyse sorulan zorunlu soru
    await choose('pre-death', 'Boşanmışlardı');
    await choose('father-alive', 'Evet');
    await page.waitForFunction(() => !document.querySelector('main [data-choice=pre-death]'));
    await page.waitForSelector('main [data-choice=father-disability]');
    await choose('father-disability', 'Yok');
    for (const [who, phone] of [['Anne', '0555 111 11 11'], ['Baba', '0555 222 22 22']]) {
      await fill(`main input[aria-label="${who} mesleği"]`, 'Memur');
      await fill(`main input[aria-label="${who} telefon numarası"]`, phone);
      await fill(`main input[aria-label="${who} iş yerinin adı"]`, 'Belediye');
      await fill(`main input[aria-label="${who} aylık geliri"]`, '20000');
    }
    // Seçim yapıldıktan sonra ok, yine BÜTÜN seçenekleri gösterir; silmeden başka seçenek seçilebilir
    const job = 'main input[aria-label="Anne mesleği"]';
    const OPTIONS = 'main [role=listbox]:not([hidden]) [role=option]';
    const options = () => page.$$eval(OPTIONS, (x) => x.map((o) => o.textContent));
    const toggle = () => page.$eval(job, (e) => e.parentElement.querySelector('[data-combo-toggle]').click());
    const value = () => page.$eval(job, (e) => e.value);
    await toggle();
    if ((await options()).length !== 10) throw new Error(`liste: ${await options()}`);
    await page.$$eval(OPTIONS, (x) => x.find((o) => o.textContent === 'Esnaf').click());
    if ((await value()) !== 'Esnaf') throw new Error('seçilmedi');
    await toggle();
    if ((await options()).length !== 10) throw new Error('seçimden sonra liste eksik');
    await page.keyboard.press('Escape');
    if ((await options()).length) throw new Error('liste kapanmadı');
    await page.click(job, { clickCount: 3 });
    await page.keyboard.type('Mem');
    if ((await options()).join() !== 'Memur') throw new Error(`yazınca daralmadı: ${await options()}`);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    if ((await value()) !== 'Memur') throw new Error('klavyeyle seçim');
    await choose('mother-insured', 'Var');
    await choose('father-insured', 'Yok');
    await fill('main textarea[aria-label="Ailenin ev adresi"]', 'Karatay, Konya');
    await fill('main input[aria-label="Ailenin telefon numarası"]', '0332 000 00 00');
    await choose('assets', 'Araba');
    await choose('together', 'Hayır');
    await selectIn('Ailenin yaşadığı il', 'Ankara');
    await page.waitForSelector('main select[aria-label="Aile durumu"]');
    await selectIn('Aile durumu', 'divorced');
    await plus('Kardeş sayısı', 2);
    await plus('Üniversitede Okuyan', 5);
    if ((await counter('Üniversitede Okuyan')) !== 2) throw new Error('okuyan kardeş toplamı kardeş sayısını geçti');
    if (!(await page.$eval('main [data-counter="Lisede Okuyan"] button:last-child', (b) => b.disabled))) throw new Error('sınır dolunca artır açık');
    await plus('Gelirden yararlanan kişi', 3);
    if ((await counter('Gelirden yararlanan kişi')) !== 4) throw new Error('kişi sayısı');
    await h.shot('p25-02-aile');
    await next(3);
  });

  await step('3. adım: kira alanları yalnızca gerektiğinde', async () => {
    await choose('student-housing', 'Aile Yanında');
    if (await question('Aylık Kira / Yurt Ücreti')) throw new Error('aile yanında kira soruldu');
    await choose('student-housing', 'KYK Yurdu');
    await page.waitForSelector('main input[aria-label="Aylık kira / yurt ücreti"]');
    await page.type('main input[aria-label="Aylık kira / yurt ücreti"]', '1200');
    await choose('family-house', 'Aileye Ait');
    if (await question('Ailenizin Aylık Kira Gideri')) throw new Error('aileye ait evde kira soruldu');
    await next(4);
  });

  await step('4. adım: gelir dilimleri; çalışma ve burs ayrıntısı koşullu', async () => {
    const bands = await page.$$eval('main [data-choice=income] button', (b) => b.map((x) => x.textContent));
    if (bands.length !== 4 || !bands[0].includes('28.075,50') || !bands[1].includes('42.113,25') || !bands[3].includes('56.151') || !bands[3].includes('ve üzeri')) throw new Error(`dilimler: ${bands}`);
    await choose('income', bands[1]);
    await h.waitText('kişi başına düşen gelir hesabında kullanılacaktır');
    await plus('Gelir getiren kişi', 1);
    await choose('family-supports', 'Kısmen');
    await page.type('main input[aria-label="Aylık gider"]', '6000');
    await choose('works', 'Evet');
    await page.waitForSelector('main select[aria-label="Çalışma türü"]');
    await choose('works', 'Hayır');
    if (await page.$('main select[aria-label="Çalışma türü"]')) throw new Error('çalışma türü gizlenmedi');
    await choose('scholarship', 'Evet');
    await selectIn('Burs kurumu 1', 'other');
    await page.waitForSelector('main input[aria-label="Burs veren kurumun adı 1"]');
    await page.type('main input[aria-label="Burs veren kurumun adı 1"]', 'Konya Vakfı');
    await choose('scholarship-type-0', 'Karşılıksız');
    await page.type('main input[aria-label="Aylık burs tutarı 1"]', '2500');
    // İkinci burs: kurum kurum, tutarıyla; satır kaldırılabilir
    await h.click('Başka burs ekle', 'main button');
    await selectIn('Burs kurumu 2', 'kyk');
    await choose('scholarship-type-1', 'Geri Ödemeli');
    await page.type('main input[aria-label="Aylık burs tutarı 2"]', '3000');
    if ((await page.$$('main [data-scholarships] input[aria-label^="Aylık burs tutarı"]')).length !== 2) throw new Error('iki burs satırı yok');
    // Son satırın "Bu bursu kaldır" düğmesi (ilk satır korunur)
    await page.evaluate(() => [...document.querySelectorAll('main button')].filter((b) => b.textContent.includes('Bu bursu kaldır')).at(-1).click());
    if ((await page.$$('main [data-scholarships] input[aria-label^="Aylık burs tutarı"]')).length !== 1) throw new Error('burs satırı kaldırılmadı');
    await h.click('Başka burs ekle', 'main button');
    await selectIn('Burs kurumu 2', 'kyk');
    await choose('scholarship-type-1', 'Geri Ödemeli');
    await page.type('main input[aria-label="Aylık burs tutarı 2"]', '3000');
    await h.shot('p25-03-maddi');
    await next(5);
  });

  await step('5–6. adımlar: vefat ve boşanma düğmeleri aile adımıyla aynı; özel durumlar', async () => {
    const pressed = (name) => page.$eval(`main [data-choice="${name}"] button[aria-pressed=true]`, (e) => e.textContent.trim());
    if ((await pressed('divorced')) !== 'Evet') throw new Error('boşanma bilgisi aile adımından gelmedi');
    if ((await pressed('deceased')) !== 'Hayır') throw new Error('vefat bilgisi');
    // Burada da cevaplanır: "Evet" denince kimin vefat ettiği sorulur, "Hayır"a dönünce soru kalkar
    await choose('deceased', 'Evet');
    await page.waitForSelector('main [data-choice="who-died"]');
    await choose('who-died', 'Babam');
    await page.waitForSelector('main [data-choice="pre-death-again"]');
    await choose('deceased', 'Hayır');
    await page.waitForFunction(() => !document.querySelector('main [data-choice="who-died"]'));
    if ((await pressed('divorced')) !== 'Evet') throw new Error('boşanma cevabı kayboldu');
    await choose('care', 'Hayır');
    await choose('disabled-member', 'Hayır');
    await choose('chronic', 'Hayır');
    await next(6);
    await h.waitText('Yıldızlı iki soru zorunludur');
    await choose('state-care', 'Hayır');
    await choose('martyr', 'Hayır');
    await h.waitText('Var (raporlu)');
    await choose('disaster', 'Evet');
    await next(7);
  });

  await step('7. adım: eksikler (fotoğraf), belge ekleme, özet ve Düzenle', async () => {
    await h.waitText('Fotoğraf yüklenmedi.');
    await page.waitForSelector('main [data-missing]');
    if (!(await page.$eval('main [data-missing]', (e) => e.textContent)).includes('Fotoğraf')) throw new Error('fotoğraf eksik yazmıyor');
    for (const t of ['Cevaplarınızın Özeti', 'Konya', 'Var (raporlu)', 'Boşanmış', 'KYK Yurdu', 'Konya Vakfı', 'KVKK Aydınlatma Metni', 'Okundu ve onaylandı']) await h.waitText(t);
    if (!(await page.$eval('button.btn-primary:last-child', (b) => b.disabled))) throw new Error('beyan olmadan gönderilebiliyor');
    await selectIn('Belge türü', 'income');
    const input = await page.$('main input[type=file]');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const file = path.join(os.tmpdir(), `gelir-${Date.now()}.pdf`);
    fs.writeFileSync(file, '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF');
    await input.uploadFile(file);
    await h.click('Belgeyi Ekle', 'button');
    await page.waitForSelector('main [data-document]', { timeout: 10000 });
    fs.rmSync(file, { force: true });
    await h.shot('p25-04-onay');
    await page.$$eval('main [data-form-view] button', (b) => b.find((x) => x.textContent === 'Düzenle').click());
    // 1. adımın adresinde adım numarası yazılmaz
    await page.waitForFunction(() => location.pathname === '/ogrenci/bilgi-formu' && !new URLSearchParams(location.search).get('adim'), { timeout: 10000 });
    await h.waitText('1 / 7');
  });

  await step('Fotoğraf yüklenip beyan verilince form tamamlanır; Ana Sayfa ve danışman görür', async () => {
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      const out = {};
      for (const [k, side] of [['sm', 96], ['md', 256], ['lg', 512]]) {
        c.width = c.height = side;
        const g = c.getContext('2d');
        g.fillStyle = '#5b7db1';
        g.fillRect(0, 0, side, side);
        out[k] = c.toDataURL('image/jpeg', 0.85).split(',')[1];
      }
      const res = await fetch('/api/photos/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('ods_token')}` }, body: JSON.stringify(out) });
      if (!res.ok) throw new Error(`fotoğraf: ${res.status}`);
    });
    await h.goto('/ogrenci/bilgi-formu?adim=7');
    await h.waitText('Fotoğrafınız yüklendi.');
    if (await page.$('main [data-missing]')) throw new Error(`eksik kaldı: ${await page.$eval('main [data-missing]', (e) => e.textContent)}`);
    await page.click('main input[type=checkbox]');
    await h.click('Formu Tamamla', 'button');
    await h.waitText('Bilgi formunuz tamamlandı ve danışmanınıza iletildi.');
    await page.waitForSelector('[data-form-status=submitted]');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'odo-form-'));
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await h.click('Formu PDF olarak indir', 'main button');
    let own;
    for (let i = 0; i < 60 && !own; i++) {
      await new Promise((r) => setTimeout(r, 250));
      own = fs.readdirSync(folder).find((x) => /^bilgi-formu-.*.pdf$/.test(x));
    }
    if (!own || fs.readFileSync(path.join(folder, own)).subarray(0, 5).toString() !== '%PDF-') throw new Error('öğrenci PDF’i inmedi');
    fs.rmSync(folder, { recursive: true, force: true });
    await h.goto('/ogrenci');
    await page.waitForSelector('[data-form=complete]', { timeout: 10000 });
    await h.login('danisman@ods.edu.tr');
    await h.openBell();
    await h.waitText('Elif Şahin öğrenci bilgi formunu tamamladı.');
    await page.keyboard.press('Escape');
    await h.goto('/danisman/ogrenciler');
    await h.click('Elif Şahin', 'tbody button');
    for (const t of ['Öğrenci Bilgi Formu', 'Var (raporlu)', 'Konya Vakfı', 'Gelir Belgesi', 'Uyruğu']) await h.waitText(t);
    await page.waitForFunction(() => document.querySelector('[role=dialog] [data-form-state]')?.textContent === 'Gönderildi', { timeout: 10000 });
    await h.shot('p25-05-danisman');
    await page.keyboard.press('Escape');
  });

  await step('375 px taşma ve erişilebilirlik ihlali yok (bütün adımlar)', async () => {
    await h.login('ogrenci2@ods.edu.tr');
    const bad = [];
    for (const width of [1366, 375]) {
      await page.setViewport({ width, height: 860 });
      for (let n = 1; n <= 7; n++) {
        await h.goto(`/ogrenci/bilgi-formu?adim=${n}`);
        await settle();
        const v = await h.axe();
        if (v.length) bad.push(`${width} adım ${n}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
        const o = await h.overflowX();
        if (o.scroll > o.width) bad.push(`${width} adım ${n}: taşma ${o.scroll}px (${o.culprits.join(', ')})`);
      }
      if (width === 375) await h.shot('p25-06-mobil');
    }
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;;; '));
  });
}
