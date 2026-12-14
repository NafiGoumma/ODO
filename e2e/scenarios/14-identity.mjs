// P14: kimlik ve profil fotoğrafı — kabul senaryoları A (öğrenci), B (danışman), C (yönetim), D (fotoğrafsız),
// E (yetki) ve F (deneme etiketlerinin temizliği). Test görselleri tarayıcıda üretilen düz renkli şekillerdir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const title = 'Kimlik, profil fotoğrafları ve kurumsal görünüm (P14)';

const EMAIL = { student: 'ogrenci@ods.edu.tr', advisor: 'danisman@ods.edu.tr', advisor2: 'danisman2@ods.edu.tr', admin: 'bolumbaskani@ods.edu.tr', mate: 'ogrenci2@ods.edu.tr' };
const PASSWORD = 'Demo1234';

export default async function identity({ page, h, step, stack }) {
  const ids = {};
  const settle = () => page.waitForNetworkIdle({ idleTime: 400, timeout: 10000 }).catch(() => {});
  const pause = (ms = 500) => new Promise((r) => setTimeout(r, ms));
  const api = async (p, token, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(stack.apiUrl + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${p}: ${r.status} ${data.message}`);
    return data;
  };
  const tokenOf = async (email) => (await api('/auth/login', null, { email, password: PASSWORD, ...(email === EMAIL.admin && { role: 'admin' }) })).token;
  const files = {};
  const makeImage = async (name, hue, w, h2) => {
    const data = await page.evaluate((hu, width, height) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const g = c.getContext('2d');
      g.fillStyle = `hsl(${hu} 55% 45%)`;
      g.fillRect(0, 0, width, height);
      g.fillStyle = `hsl(${hu} 60% 80%)`;
      g.beginPath();
      g.arc(width / 2, height * 0.42, Math.min(width, height) * 0.2, 0, 7);
      g.fill();
      g.fillRect(width * 0.28, height * 0.68, width * 0.44, height * 0.32);
      return c.toDataURL('image/png').split(',')[1];
    }, hue, w, h2);
    files[name] = path.join(os.tmpdir(), `ods-e2e-${name}.png`);
    fs.writeFileSync(files[name], Buffer.from(data, 'base64'));
  };
  // Sayfadaki bir kullanıcının avatarı gerçek (yüklenmiş) fotoğraf mı?
  const photoOf = (id, scope = 'body') => page.waitForFunction((x, s) => [...document.querySelectorAll(`${s} img[data-avatar="${x}"]`)].some((i) => i.complete && i.naturalWidth > 0), { timeout: 15000 }, id, scope);
  const initialsOnly = async (id) => {
    await pause(900);
    const r = await page.evaluate((x) => ({ img: document.querySelectorAll(`img[data-avatar="${x}"]`).length, text: [...document.querySelectorAll(`span[data-avatar="${x}"]`)].map((e) => e.textContent) }), id);
    if (r.img || !r.text.length || !r.text[0].trim()) throw new Error(`baş harf görünümü bekleniyordu: ${JSON.stringify(r)}`);
    return r.text[0];
  };
  const noBroken = async (where) => {
    const broken = await page.$$eval('img', (all) => all.filter((i) => i.complete && i.naturalWidth === 0 && !i.dataset.testid).map((i) => i.src.slice(0, 80)));
    if (broken.length) throw new Error(`${where}: kırık görsel ${broken.join(', ')}`);
  };
  const openPhotoDialog = async () => {
    await page.click('button[aria-label="Hesap menüsü"]');
    await h.click('Profil fotoğrafı', 'header button');
    await page.waitForSelector('input[data-testid=foto-sec]');
  };
  const uploadVia = async (name, id) => {
    const input = await page.waitForSelector('input[data-testid=foto-sec]');
    await input.uploadFile(files[name]);
    await page.waitForSelector('canvas[data-testid=kirpma]');
    await h.click('Fotoğrafı kaydet', '[role=dialog] button');
    await h.waitText('Profil fotoğrafınız güncellendi');
    await photoOf(id, '[role=dialog]');
  };
  const closeDialog = async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 5000 });
  };

  await step('D: Fotoğrafı olmayan kullanıcılar baş harfleriyle görünür; kırık görsel yok', async () => {
    for (const k of ['student', 'advisor', 'advisor2', 'admin', 'mate']) ids[k] = (await api('/auth/me', await tokenOf(EMAIL[k]))).user._id;
    await h.login(EMAIL.student);
    await h.goto('/ogrenci/bilgi-formu');
    await page.waitForSelector('[data-testid=kimlik]');
    const text = await initialsOnly(ids.student);
    if (text !== 'AD') throw new Error(`baş harfler: ${text}`);
    // Danışman, öğrencinin Ana Sayfa’sındaki Danışman Bilgileri bölümünde görünür
    await h.goto('/ogrenci');
    await h.waitText('Danışman Bilgileri');
    await initialsOnly(ids.advisor);
    await noBroken('öğrenci paneli');
    for (const t of [['hue', 'student', 210, 900, 600], ['x', 'advisor', 20, 600, 800], ['x', 'admin', 130, 700, 700], ['x', 'mate', 280, 500, 500], ['x', 'student2', 330, 640, 640]]) await makeImage(t[1], t[2], t[3], t[4]);
    await h.shot('p14-01-fotografsiz');
  });

  await step('A1–5: Öğrenci fotoğraf seçer, kırpar, önizler, kaydeder; panelde ve profilde görünür', async () => {
    await h.goto('/ogrenci/bilgi-formu');
    await page.waitForSelector('[data-testid=kimlik]');
    await h.click('Profil fotoğrafı', '[data-testid=kimlik] button');
    const input = await page.waitForSelector('input[data-testid=foto-sec]');
    await input.uploadFile(files.student);
    await page.waitForSelector('canvas[data-testid=kirpma]');
    const sample = () => page.$eval('canvas[data-testid=kirpma]', (c) => c.toDataURL());
    const before = await sample();
    await page.$eval('[role=dialog] input[type=range]', (r) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(r, '2');
      r.dispatchEvent(new Event('input', { bubbles: true }));
      r.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await pause(200);
    const zoomed = await sample();
    await page.focus('canvas[data-testid=kirpma]');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await pause(200);
    if (before === zoomed || zoomed === (await sample())) throw new Error('yakınlaştırma veya kaydırma önizlemeyi değiştirmedi');
    const box = await (await page.$('canvas[data-testid=kirpma]')).boundingBox();
    await page.mouse.move(box.x + 140, box.y + 140);
    await page.mouse.down();
    await page.mouse.move(box.x + 100, box.y + 120, { steps: 5 });
    await page.mouse.up();
    await h.shot('p14-02-kirpma');
    await h.click('Fotoğrafı kaydet', '[role=dialog] button');
    await h.waitText('Profil fotoğrafınız güncellendi');
    await closeDialog();
    await photoOf(ids.student, '[data-testid=kimlik]');
    await photoOf(ids.student, 'header');
    await photoOf(ids.student, 'aside');
    await h.shot('p14-03-ogrenci-fotografli');
    await h.goto('/ogrenci/bilgi-formu');
    await photoOf(ids.student, '[data-testid=kimlik]');
    const natural = await page.$eval(`[data-testid=kimlik] img[data-avatar="${ids.student}"]`, (i) => `${i.naturalWidth}x${i.naturalHeight}`);
    if (natural !== '512x512') throw new Error(`büyük görsel: ${natural}`);
  });

  await step('A4: Fotoğraf değiştirilir ve kaldırılınca baş harflere dönülür', async () => {
    const src = () => page.$eval(`header img[data-avatar="${ids.student}"]`, (i) => i.src);
    const first = await src();
    await openPhotoDialog();
    await uploadVia('student2', ids.student);
    await closeDialog();
    await page.waitForFunction((x, old) => { const i = document.querySelector(`header img[data-avatar="${x}"]`); return i && i.src !== old; }, { timeout: 10000 }, ids.student, first);
    await openPhotoDialog();
    await h.click('Fotoğrafı kaldır', '[role=dialog] button');
    await h.click('Kaldır', '[role=dialog] button.btn-danger');
    await h.waitText('Profil fotoğrafınız kaldırıldı');
    await closeDialog();
    await initialsOnly(ids.student);
    await openPhotoDialog();
    await uploadVia('student', ids.student);
    await closeDialog();
  });

  await step('Adım 48: Bilgi Formu\'nda "Fotoğraf çek": kamera açılır, çekilir, yeniden çekilir, kırpılıp kaydedilir', async () => {
    await h.goto('/ogrenci/bilgi-formu');
    await page.waitForSelector('[data-testid=kimlik] [data-form-camera]');
    const old = await page.$eval(`header img[data-avatar="${ids.student}"]`, (i) => i.src);
    await page.click('[data-form-camera]');
    await page.waitForSelector('[data-camera] video');
    await page.waitForSelector('[data-shoot]:not([disabled])', { timeout: 15000 });
    await h.shot('p14-kamera');
    await page.click('[data-shoot]');
    await page.waitForSelector('canvas[data-testid=kirpma]');
    await h.click('Yeniden çek', '[role=dialog] button');
    await page.waitForSelector('[data-shoot]:not([disabled])', { timeout: 15000 });
    if (await page.$('canvas[data-testid=kirpma]')) throw new Error('yeniden çekmede kırpma duruyor');
    await page.click('[data-shoot]');
    await page.waitForSelector('canvas[data-testid=kirpma]');
    // Kamera kapandı mı (canlı görüntü kalmadı)
    if (await page.$('[data-camera]')) throw new Error('kamera açık kaldı');
    await h.click('Fotoğrafı kaydet', '[role=dialog] button');
    await h.waitText('Profil fotoğrafınız güncellendi');
    await closeDialog();
    await page.waitForFunction((x, o) => { const i = document.querySelector(`header img[data-avatar="${x}"]`); return i && i.src !== o; }, { timeout: 10000 }, ids.student, old);
    // Menüdeki pencerede de "Fotoğraf çek" var; önceki fotoğraf geri yüklenir
    await openPhotoDialog();
    await page.waitForSelector('[role=dialog] [data-open-camera]');
    await uploadVia('student', ids.student);
    await closeDialog();
  });

  await step('B1–4: Danışman kendi fotoğrafını yükler; öğrenci listesinde gerçek öğrenci fotoğrafları görünür', async () => {
    await h.login(EMAIL.advisor);
    await openPhotoDialog();
    await uploadVia('advisor', ids.advisor);
    await closeDialog();
    await photoOf(ids.advisor, 'header');
    await api('/photos/me', await tokenOf(EMAIL.mate), await page.evaluate(async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const out = {};
      for (const [k, side] of [['sm', 96], ['md', 256], ['lg', 512]]) {
        const c = document.createElement('canvas');
        c.width = c.height = side;
        c.getContext('2d').drawImage(bitmap, 0, 0, side, side);
        out[k] = c.toDataURL('image/jpeg', 0.85).split(',')[1];
      }
      return out;
    }, fs.readFileSync(files.mate).toString('base64')), 'PUT');
    await h.goto('/danisman/ogrenciler');
    await h.waitText('Ali Demir');
    await photoOf(ids.student, 'tbody');
    await photoOf(ids.mate, 'tbody');
    for (const t of ['Sınıf ve Öğretim', '233010001']) await h.waitText(t);
    await h.shot('p14-04-danisman-liste');
  });

  await step('B5–6: Danışman öğrenci penceresinde fotoğrafı, kimliği ve yetkili bilgileri görür', async () => {
    await h.click('Ali Demir', 'tbody button');
    await page.waitForSelector('[role=dialog] [data-testid=kimlik]');
    await photoOf(ids.student, '[role=dialog] [data-testid=kimlik]');
    for (const t of ['Ali Demir', 'Öğrenci numarası', '233010001', 'Fakülte', 'Bölüm', 'Sınıf', 'Kayıt durumu']) await h.waitText(t);
    await h.shot('p14-05-ogrenci-penceresi');
    await closeDialog();
    await h.goto('/danisman');
    await settle();
  });

  await step('A6–7: Öğrenci Ana Sayfa’da danışmanın gerçek fotoğrafını görür; bildirimde gönderen fotoğrafı', async () => {
    await api('/advising/meetings', await tokenOf(EMAIL.advisor), { studentIds: [ids.student], scheduledAt: new Date(Date.now() + 12 * 86400000).toISOString(), topic: 'academic' });
    await h.login(EMAIL.student);
    await photoOf(ids.student, '[aria-labelledby="bilgilerim"]');
    await photoOf(ids.advisor, '[aria-labelledby="danisman-bilgileri"]');
    const mail = await page.$eval('main a[href^="mailto:"]', (a) => a.getAttribute('href'));
    if (!mail.startsWith(`mailto:${EMAIL.advisor}`)) throw new Error(mail);
    await h.shot('p14-06-ana-sayfa');
    await h.openBell();
    await photoOf(ids.advisor, 'header ul');
    await h.shot('p14-07-bildirim');
    await page.keyboard.press('Escape');
  });

  await step('C: Yönetim kendi fotoğrafını yükler; yönetici sayfalarında kimlikler aynı fotoğrafla görünür', async () => {
    await h.login(EMAIL.admin);
    await openPhotoDialog();
    await uploadVia('admin', ids.admin);
    await closeDialog();
    await photoOf(ids.admin, 'header');
    await h.goto('/admin/ogrenciler');
    await page.type('input[type=search]', 'Ali Demir');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
    await photoOf(ids.student, 'tbody');
    await h.shot('p14-08-yonetim-ogrenciler');
    await h.click('Ali Demir', 'tbody a');
    await h.waitText('Öğrenci Detayları');
    await photoOf(ids.student, 'main [aria-label="Öğrenci bilgileri"]');
    await h.goto('/admin/danismanlar');
    await photoOf(ids.advisor, 'tbody');
    await noBroken('danışman listesi');
    await h.shot('p14-09-yonetim-danismanlar');
  });

  await step('E: Yetkisi olmayan danışman fotoğrafı göremez; kapsam dışı öğrenci açılamaz', async () => {
    await h.login(EMAIL.advisor2);
    const status = await page.evaluate(async (id) => {
      const headers = { Authorization: `Bearer ${localStorage.getItem('ods_token')}` };
      return [(await fetch(`/api/photos/${id}`, { headers })).status, (await fetch(`/api/danisman/students/${id}`, { headers })).status, (await fetch(`/api/photos/${id}`)).status];
    }, ids.student);
    if (status.join() !== '404,404,401') throw new Error(`durumlar: ${status}`);
  });

  const PAGES = {
    [EMAIL.student]: ['/ogrenci', '/ogrenci/bilgi-formu', '/ogrenci/bilgi-formu?adim=2', '/ogrenci/bilgi-formu?adim=3', '/ogrenci/bilgi-formu?adim=4', '/ogrenci/bilgi-formu?adim=5', '/ogrenci/bilgi-formu?adim=6', '/ogrenci/bilgi-formu?adim=7', '/ogrenci/gorusmeler', '/ogrenci/randevularim'],
    [EMAIL.advisor]: ['/danisman', '/danisman/ogrenciler', '/danisman/gorusmeler', '/danisman/burs', '/danisman/raporlar'],
    [EMAIL.admin]: ['/admin', '/admin/ogrenciler', '/admin/danismanlar', '/admin/universite', '/admin/raporlar', '/admin/denetim'],
  };

  await step('F: Hiçbir rolün hiçbir sayfasında "demo" / "test kullanıcısı" metni yok (giriş sayfası ve bildirimler dâhil)', async () => {
    const found = [];
    const scan = async (where) => {
      const hits = await page.evaluate(() => {
        const re = /demo|test user|test kullanıcı|deneme hesab/i;
        const texts = [document.title, document.body.innerText, ...[...document.querySelectorAll('[title],[aria-label],[placeholder],[alt],option')].flatMap((e) => [e.title, e.getAttribute('aria-label'), e.placeholder, e.alt, e.tagName === 'OPTION' ? e.textContent : ''])];
        // Parola ve e-posta değerleri taranmaz; yalnızca ekranda yazan metinler
        return texts.filter((t) => t && re.test(t)).map((t) => t.match(new RegExp(`.{0,40}(${re.source}).{0,40}`, 'i'))[0]);
      });
      if (hits.length) found.push(`${where}: ${hits.slice(0, 2).join(' | ')}`);
    };
    await page.evaluate(() => localStorage.clear());
    for (const p of ['/giris', '/giris?tur=ogrenci']) {
      await h.goto(p);
      await scan(p);
    }
    for (const [email, list] of Object.entries(PAGES)) {
      // Tur, bir kullanıcının yapabileceğinden çok daha hızlı sayfa açar ve önceki adımlarla birlikte dakikalık istek
      // sınırına (300) takılır. Sınır değiştirilmez; sayaçlar sunucu yeniden başlatılarak sıfırlanır.
      await stack.restartApi();
      await h.login(email);
      for (const p of list) {
        await h.goto(p);
        await settle();
        await scan(p);
        await noBroken(p);
      }
      await h.openBell();
      await pause(300);
      await scan(`${email} bildirimler`);
      await page.keyboard.press('Escape');
    }
    if (found.length) throw new Error(found.join(' ;; '));
  });

  await step('Erişilebilirlik ve 375 / 768 px yerleşim: kimlik ekranları', async () => {
    const bad = [];
    const check = { [EMAIL.student]: ['/ogrenci', '/ogrenci/bilgi-formu', '/ogrenci/bilgi-formu?adim=7'], [EMAIL.advisor]: ['/danisman/ogrenciler'], [EMAIL.admin]: ['/admin/ogrenciler', '/admin/danismanlar'] };
    for (const [width, height] of [[1366, 860], [768, 1024], [375, 812]]) {
      await page.setViewport({ width, height, isMobile: width < 500, hasTouch: width < 800 });
      for (const [email, list] of Object.entries(check)) {
        await h.login(email);
        for (const p of list) {
          await h.goto(p);
          await settle();
          await pause(500);
          const o = await h.overflowX();
          if (o.scroll > o.width) bad.push(`${width} ${p}: ${o.scroll} > ${o.width} (${o.culprits.join(', ')})`);
          if (width !== 768) {
            const v = await h.axe();
            if (v.length) bad.push(`${width} ${p}: ${v.map((x) => `${x.id} → ${x.nodes.join(' | ')}`).join(' ; ')}`);
          }
          if (width === 375) await h.shot(`p14-mobil-${email.split('@')[0]}-${list.indexOf(p)}`);
        }
        if (width === 375) {
          await openPhotoDialog();
          await pause(500);
          const o = await h.overflowX();
          if (o.scroll > o.width) bad.push(`375 foto penceresi ${email}: ${o.scroll}`);
          const v = await h.axe();
          if (v.length) bad.push(`375 foto penceresi: ${v.map((x) => x.id).join()}`);
          await closeDialog();
        }
      }
    }
    await page.setViewport({ width: 1366, height: 860 });
    for (const f of Object.values(files)) fs.rmSync(f, { force: true });
    if (bad.length) throw new Error(bad.join(' ;;; '));
  });
}
