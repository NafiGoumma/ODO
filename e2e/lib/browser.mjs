// Tarayıcı yardımcıları: giriş/çıkış, metin bekleme, metinle tıklama, ekran görüntüsü.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function launch({ width = 1366, height = 860 } = {}) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    // Adım 48: "Fotoğraf çek" denemesi için sahte kamera (izin sorulmadan verilir)
    args: ['--no-first-run', '--no-default-browser-check', `--window-size=${width},${height}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  // Testler internete bağlı kalmasın: dış yazı tipi sunucusu yanıt vermeyince sayfa "boşta" sayılmıyor.
  // Engellenen istekte tarayıcı yedek yazı tipini kullanır.
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // 4xx yanıtları beklenen durumlardır (ör. yetki testleri); yalnızca gerçek JS hatalarını say
    if (m.type() === 'error' && !/status of 4\d\d|ERR_BLOCKED_BY_CLIENT/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return { browser, page, errors };
}

export function helpers(page, base) {
  const text = () => page.evaluate(() => document.body.textContent);
  const h = {
    async goto(p) {
      await page.goto(base + p, { waitUntil: 'networkidle0' }).catch((e) => { throw new Error(`${p}: ${e.message}`); });
    },
    async waitText(t, timeout = 10000) {
      await page.waitForFunction((x) => document.body.textContent.includes(x), { timeout }, t);
    },
    async hasText(t) {
      return (await text()).includes(t);
    },
    // Görünen metni tam ya da içeren ilk elemana tıklar
    async click(t, selector = 'button, a, [role=tab], tr, li') {
      // Öğe asenkron yüklenebilir: 10 saniyeye kadar görünmesini bekle
      await page
        .waitForFunction(
          (x, sel) => [...document.querySelectorAll(sel)].some((e) => (e.offsetParent !== null || e.getClientRects().length) && e.textContent.includes(x)),
          { timeout: 10000 },
          t,
          selector,
        )
        .catch(() => {});
      const ok = await page.evaluate(
        (x, sel) => {
          const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || e.getClientRects().length);
          const el = els.find((e) => e.textContent.trim() === x) || els.find((e) => e.textContent.includes(x));
          if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          el.click();
          return true;
        },
        t,
        selector,
      );
      if (!ok) throw new Error(`Tıklanacak öğe bulunamadı: "${t}"`);
    },
    // Giriş sayfasında kullanıcı türünü seçip forma geçer (demo hesaplarda tür e-posta adından anlaşılır)
    async chooseRole(role) {
      await page.click(`label[data-role="${role}"]`);
      await h.click('Devam Et', 'button');
      await page.waitForSelector('input[type=email]');
    },
    async login(email, password = 'Demo1234') {
      await page.goto(`${base}/giris`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => localStorage.clear());
      await page.goto(`${base}/giris`, { waitUntil: 'networkidle0' });
      await h.chooseRole(/^ogrenci|@ogr[.]/.test(email) ? 'ogrenci' : /^danisman/.test(email) ? 'danisman' : 'admin');
      await page.type('input[type=email]', email);
      await page.type('input[type=password]', password);
      await Promise.all([page.waitForFunction(() => !location.pathname.startsWith('/giris'), { timeout: 15000 }), page.keyboard.press('Enter')]);
      await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000 }).catch(() => {});
    },
    async logout() {
      await h.click('Güvenli çıkış', 'button');
      await page.waitForFunction(() => location.pathname.startsWith('/giris'), { timeout: 10000 });
    },
    async me() {
      return page.evaluate(async () => {
        const r = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${localStorage.getItem('ods_token')}` } });
        return (await r.json()).user;
      });
    },
    async shot(name) {
      await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    },
    // Erişilebilirlik denetimi (axe-core, WCAG 2.1 AA): yalnızca "critical" ve "serious" ihlaller döner
    async axe() {
      const has = await page.evaluate(() => typeof window.axe !== 'undefined');
      if (!has) await page.addScriptTag({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'axe-core', 'axe.min.js') });
      return page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
        return r.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
      });
    },
    // Yatay taşma: belge genişliği görünür alanı aşıyor mu?
    async overflowX() {
      return page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const culprits = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1 && getComputedStyle(e).position !== 'fixed').slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`);
        return { scroll: document.documentElement.scrollWidth, width: w, culprits };
      });
    },
    async openBell() {
      await page.click('button[aria-label^="Bildirimler"]');
      await page.waitForFunction(() => document.body.textContent.includes('okunmamış') || document.body.textContent.includes('Hepsi okundu'));
    },
  };
  return h;
}
