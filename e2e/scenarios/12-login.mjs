// P12: giriş sayfası. Kullanıcı türü seçimi, türe özel form, rol uyuşmazlığı, klavye, görseller ve ekran boyutları.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const title = 'Giriş sayfası: kullanıcı türü seçimi, güvenlik ve uyumluluk (P12)';

const BRAND_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'public', 'brand');
const ROLES = [
  { id: 'ogrenci', title: 'Öğrenci', form: 'Öğrenci Girişi', email: 'ogrenci@ods.edu.tr', home: '/ogrenci' },
  { id: 'danisman', title: 'Danışman', form: 'Danışman Girişi', email: 'danisman@ods.edu.tr', home: '/danisman' },
  { id: 'admin', title: 'Yönetici', form: 'Yönetici Girişi', email: 'bolumbaskani@ods.edu.tr', home: '/admin' },
];
const PASSWORD = 'Demo1234';

export default async function loginPage({ page, h, step, stack }) {
  const url = (p) => `${stack.base}${p}`;
  const fresh = async () => {
    await page.goto(url('/giris'), { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(url('/giris'), { waitUntil: 'networkidle0' });
    await page.waitForSelector('input[name=tur]');
  };
  const checked = () => page.$$eval('input[name=tur]', (all) => all.filter((x) => x.checked).map((x) => x.value));
  const continueDisabled = () => page.$$eval('button', (b) => b.find((x) => x.textContent.includes('Devam Et'))?.disabled);
  const token = () => page.evaluate(() => localStorage.getItem('ods_token'));
  const submitForm = async (email, password) => {
    await page.type('input[type=email]', email);
    await page.type('#giris-sifre', password);
    await h.click('Giriş Yap', 'form button');
  };
  const audit = async (where) => {
    await new Promise((r) => setTimeout(r, 600)); // adım geçiş animasyonu biter
    const v = await h.axe();
    if (v.length) throw new Error(`${where}: ${v.map((x) => `${x.impact} ${x.id} → ${x.nodes.join(' | ')}`).join(' ;; ')}`);
  };

  await step('Açılış: başlık, karşılama iletisi, üç kullanıcı türü; seçim yokken ilerlenemez', async () => {
    await fresh();
    for (const t of ['Selçuk Üniversitesi', 'Öğrenci Danışmanlık Otomasyonu', 'Üniversite bilgi ve danışmanlık sistemine hoş geldiniz.', 'Öğrenci hesabınızla sisteme giriş yapın.', 'Danışman hesabınızla öğrenci işlemlerinize erişin.', 'Yönetim hesabınızla idari işlemlerinizi yönetin.']) await h.waitText(t);
    const values = await page.$$eval('input[name=tur]', (all) => all.map((x) => x.value));
    if (values.join() !== 'ogrenci,danisman,admin') throw new Error(`türler: ${values}`);
    if ((await checked()).length) throw new Error('başlangıçta bir tür seçili');
    if (!(await continueDisabled())) throw new Error('seçim yokken "Devam Et" etkin');
    if (await page.$('input[type=password]')) throw new Error('seçim yapılmadan şifre alanı görünüyor');
    await audit('seçim adımı');
    await h.shot('p12-01-secim');
  });

  await step('Resmî logo ve yerleşke fotoğrafı: dosya varsa yüklenir, yoksa kırık görsel görünmez', async () => {
    await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000 }).catch(() => {});
    for (const [file, id] of [['selcuk-logo.svg', 'resmi-logo'], ['kampus.jpg', 'kampus-foto']]) {
      const exists = fs.existsSync(path.join(BRAND_DIR, file));
      const img = await page.evaluate((x) => {
        const e = document.querySelector(`[data-testid="${x}"]`);
        return e ? { complete: e.complete, width: e.naturalWidth } : null;
      }, id);
      if (exists && !(img && img.complete && img.width > 0)) throw new Error(`${file} klasörde var ama sayfada yüklenmedi`);
      if (!exists && img) throw new Error(`${file} yok ama sayfada görsel öğesi duruyor`);
      console.log(`      ${file}: ${exists ? `yüklendi (${img.width} px)` : 'HENÜZ KONMADI (görselsiz görünüm doğrulandı)'}`);
    }
  });

  await step('Üç tür: kart seçilir, tek seçim olur, türe özel form açılır, "Geri Dön" seçimi korur', async () => {
    await fresh();
    for (const r of ROLES) {
      await page.click(`label[data-role="${r.id}"]`);
      const c = await checked();
      if (c.join() !== r.id) throw new Error(`seçili: ${c}`);
      if (await continueDisabled()) throw new Error('"Devam Et" etkinleşmedi');
      await h.shot(`p12-02-secili-${r.id}`);
      await h.click('Devam Et', 'button');
      await page.waitForSelector('input[type=email]');
      for (const t of [r.form, 'E-posta adresi', 'Şifre', 'Giriş Yap', 'Geri Dön']) await h.waitText(t);
      if (await h.hasText('Şifremi Unuttum')) throw new Error('desteklenmeyen şifre kurtarma bağlantısı var');
      const focus = await page.evaluate(() => document.activeElement?.type);
      if (focus !== 'email') throw new Error(`odak e-posta alanında değil: ${focus}`);
      if (r.id === 'danisman') await audit('form adımı');
      await h.shot(`p12-03-form-${r.id}`);
      await h.click('Geri Dön', 'button');
      await page.waitForSelector('input[name=tur]');
      if ((await checked()).join() !== r.id) throw new Error('geri dönünce seçim kayboldu');
      if (await page.$('input[type=password]')) throw new Error('geri dönünce form kapanmadı');
    }
  });

  await step('Tarayıcının geri düğmesi seçim ekranına döner; şifre alanı temizlenir', async () => {
    await fresh();
    await h.chooseRole('ogrenci');
    await page.type('#giris-sifre', 'gecici-deger');
    await page.goBack();
    await page.waitForSelector('input[name=tur]');
    await h.click('Devam Et', 'button');
    await page.waitForSelector('#giris-sifre');
    if (await page.$eval('#giris-sifre', (e) => e.value)) throw new Error('şifre alanı dolu kaldı');
  });

  await step('Klavye: Tab ile kartlara gelinir, ok tuşuyla değişir, Enter ile ilerlenir', async () => {
    await fresh();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.name === 'tur')) break;
    }
    if (!(await page.evaluate(() => document.activeElement?.name === 'tur'))) throw new Error('klavye odağı kartlara gelmedi');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    if ((await checked()).join() !== 'danisman') throw new Error(`ok tuşu: ${await checked()}`);
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).boxShadow);
    if (!ring || ring === 'none') throw new Error('odaktaki kartta görünür çerçeve yok');
    await h.shot('p12-04-klavye');
    await page.keyboard.press('Enter');
    await page.waitForSelector('input[type=email]');
    await h.waitText('Danışman Girişi');
  });

  await step('Şifre göster / gizle', async () => {
    await page.type('#giris-sifre', 'ornek-metin');
    const type = () => page.$eval('#giris-sifre', (e) => e.type);
    if ((await type()) !== 'password') throw new Error('şifre baştan açık');
    await page.click('button[aria-label="Şifreyi göster"]');
    if ((await type()) !== 'text') throw new Error('gösterilmedi');
    await page.click('button[aria-label="Şifreyi gizle"]');
    if ((await type()) !== 'password') throw new Error('gizlenmedi');
  });

  await step('İmleç: hiçbir durumda kırmızı "yasak" imleci yok; üzerine gelme, odak ve bekleme durumları doğru', async () => {
    const look = (selector) => page.$eval(selector, (e) => ({ cursor: getComputedStyle(e).cursor, disabled: e.disabled, bg: getComputedStyle(e).backgroundColor }));
    const forbidden = () => page.$$eval('main *', (all) => all.filter((e) => getComputedStyle(e).cursor === 'not-allowed').map((e) => e.outerHTML.slice(0, 80)));
    await fresh();
    let b = await look('main form > button');
    if (b.cursor !== 'default' || !b.disabled) throw new Error(`seçimsiz "Devam Et": ${JSON.stringify(b)}`);
    if ((await forbidden()).length) throw new Error(`seçim adımında yasak imleci: ${await forbidden()}`);
    await page.click('label[data-role="ogrenci"]');
    b = await look('main form > button');
    if (b.cursor !== 'pointer' || b.disabled) throw new Error(`seçimli "Devam Et": ${JSON.stringify(b)}`);
    await h.click('Devam Et', 'button');
    await page.waitForSelector('input[type=email]');
    const submit = 'main form button[type=submit]';
    // Alanlar boşken ve doluyken
    for (const state of ['boş', 'dolu']) {
      if (state === 'dolu') {
        await page.type('input[type=email]', 'ogrenci@ods.edu.tr');
        await page.type('#giris-sifre', 'yanlis-parola-1');
      }
      await page.mouse.move(1, 1);
      await new Promise((r) => setTimeout(r, 250));
      const rest = await look(submit);
      await page.hover(submit);
      await new Promise((r) => setTimeout(r, 250));
      const over = await look(submit);
      if (over.cursor !== 'pointer' || over.disabled) throw new Error(`${state}: ${JSON.stringify(over)}`);
      if (over.bg === rest.bg) throw new Error(`${state}: üzerine gelme rengi değişmiyor`);
      if ((await forbidden()).length) throw new Error(`${state}: yasak imleci`);
    }
    await h.shot('p12-09-imlec');
    // Klavye odağı görünür ve Enter ile gönderilir
    await page.focus('#giris-sifre');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => ({ text: document.activeElement.textContent.trim(), outline: getComputedStyle(document.activeElement).outlineStyle }));
    if (focus.text !== 'Giriş Yap' || focus.outline === 'none') throw new Error(`odak: ${JSON.stringify(focus)}`);
    // Bekleme durumu: düğme kapalı, kum saati imleci, tek istek
    let requests = 0;
    await page.setRequestInterception(true);
    const hold = async (r) => {
      if (r.url().endsWith('/api/auth/login')) {
        requests++;
        await new Promise((x) => setTimeout(x, 1200));
      }
      r.continue();
    };
    page.on('request', hold);
    try {
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('main form button[type=submit]').disabled, { timeout: 5000 });
      const busy = await look(submit);
      if (busy.cursor !== 'wait') throw new Error(`bekleme imleci: ${busy.cursor}`);
      await page.keyboard.press('Enter');
      await h.waitText('E-posta veya şifre hatalı');
      if (requests !== 1) throw new Error(`${requests} istek gönderildi`);
    } finally {
      page.off('request', hold);
      await page.setRequestInterception(false);
    }
  });

  await step('Boş alanlar uyarılır; tarayıcının otomatik doldurduğu bilgilerle ilk tıklamada giriş yapılır', async () => {
    await fresh();
    await h.chooseRole('ogrenci');
    await h.click('Giriş Yap', 'form button');
    await h.waitText('E-posta ve şifre zorunludur');
    if (await token()) throw new Error('token yazıldı');
    await page.type('input[type=email]', 'ogrenci@ods.edu.tr');
    await h.click('Giriş Yap', 'form button');
    await h.waitText('E-posta ve şifre zorunludur');
    if (!(await page.evaluate(() => document.activeElement.type === 'password'))) throw new Error('odak boş alana gitmedi');
    await fresh();
    await h.chooseRole('ogrenci');
    // Otomatik doldurma benzetimi: değerler yazılır, hiçbir olay tetiklenmez
    await page.evaluate((mail, pass) => {
      document.querySelector('input[type=email]').value = mail;
      document.querySelector('#giris-sifre').value = pass;
    }, 'ogrenci@ods.edu.tr', PASSWORD);
    await page.click('main form button[type=submit]');
    await page.waitForFunction(() => location.pathname === '/ogrenci', { timeout: 15000 });
  });

  await step('Hatalı bilgiler: hata gösterilir, oturum açılmaz', async () => {
    await fresh();
    await h.chooseRole('ogrenci');
    await submitForm('ogrenci@ods.edu.tr', 'yanlis-parola-1');
    await h.waitText('E-posta veya şifre hatalı');
    if (await token()) throw new Error('token yazıldı');
    if (!page.url().includes('/giris')) throw new Error(page.url());
    await h.shot('p12-05-hatali');
  });

  await step('Tür uyuşmazlığı: doğru şifreyle bile oturum açılmaz', async () => {
    for (const [selected, account] of [['admin', 'ogrenci@ods.edu.tr'], ['ogrenci', 'danisman@ods.edu.tr'], ['admin', 'danisman@ods.edu.tr'], ['danisman', 'ogrenci@ods.edu.tr']]) {
      await fresh();
      await h.chooseRole(selected);
      await submitForm(account, PASSWORD);
      await h.waitText('Bu hesap seçtiğiniz kullanıcı türüne ait değil');
      if (await token()) throw new Error(`${selected}/${account}: token yazıldı`);
      if (!page.url().includes('/giris')) throw new Error(page.url());
      if (selected === 'admin') await h.shot('p12-06-uyusmazlik');
    }
    await page.goto(url('/admin'), { waitUntil: 'networkidle0' });
    if (!page.url().includes('/giris')) throw new Error(`oturumsuz yönetim sayfası açıldı: ${page.url()}`);
  });

  await step('Üç rol başarıyla girer, kendi paneline yönlenir; oturum açıkken /giris panele döner; çıkış çalışır', async () => {
    for (const r of ROLES) {
      await fresh();
      await h.chooseRole(r.id);
      await submitForm(r.email, PASSWORD);
      await page.waitForFunction((x) => location.pathname === x, { timeout: 15000 }, r.home);
      const me = await h.me();
      if (me.role !== r.id) throw new Error(`${r.email}: ${me.role}`);
      await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000 }).catch(() => {});
      await page.goto(url('/giris'), { waitUntil: 'networkidle0' });
      await page.waitForFunction((x) => location.pathname === x, { timeout: 10000 }, r.home);
      await h.shot(`p12-07-panel-${r.id}`);
      await h.logout();
      await page.waitForSelector('input[name=tur]');
    }
  });

  await step('Masaüstü, dizüstü, tablet ve mobil: yerleşim doğru, yatay kaydırma yok', async () => {
    const bad = [];
    for (const [name, width, height] of [['genis', 1920, 1080], ['dizustu', 1366, 768], ['tablet', 768, 1024], ['mobil', 375, 812]]) {
      await page.setViewport({ width, height, isMobile: width < 500, hasTouch: width < 800 });
      for (const [adim, p] of [['secim', '/giris'], ['form', '/giris?tur=ogrenci']]) {
        await fresh();
        if (adim === 'form') await page.goto(url(p), { waitUntil: 'networkidle0' });
        await new Promise((r) => setTimeout(r, 600));
        const o = await h.overflowX();
        if (o.scroll > o.width) bad.push(`${name}/${adim}: ${o.scroll} > ${o.width} (${o.culprits.join(', ')})`);
        const box = await page.evaluate(() => {
          const a = document.querySelector('[data-testid="kampus"]').getBoundingClientRect();
          const m = document.querySelector('main').getBoundingClientRect();
          return { aw: a.width, ah: a.height, ar: a.right, ab: a.bottom, ml: m.left, mt: m.top, w: document.documentElement.clientWidth };
        });
        if (width >= 1024) {
          const share = box.aw / box.w;
          if (share < 0.44 || share > 0.5 || box.ml < box.ar - 1) bad.push(`${name}: görsel sütun oranı ${share.toFixed(2)}`);
        } else if (box.mt < box.ab - 1 || box.aw < box.w - 1 || box.ah > height * 0.35) {
          bad.push(`${name}: üst görsel şeridi beklenen gibi değil (${Math.round(box.aw)}×${Math.round(box.ah)})`);
        }
        await h.shot(`p12-08-${name}-${adim}`);
        if (name === 'mobil') await audit(`mobil ${adim}`);
      }
    }
    await page.setViewport({ width: 1366, height: 860 });
    if (bad.length) throw new Error(bad.join(' ;; '));
  });
}
