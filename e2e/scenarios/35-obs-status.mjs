// Faz 1 (Selçuk test API v2.1): okul türü süzgeci, OBS öğrenim durumunun ekranda gösterimi.
// Yığın deneme üniversite servisiyle çalışır; Selçuk'tan gelecek değerler test veritabanına doğrudan yazılır
// (okul türü, "AKTİF-BEKLEMELİ" ve tanınmayan bir OBS durumu). Senaryodan sonra veri yeniden yüklenir.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const title = 'Selçuk API v2.1: okul türü ve OBS öğrenim durumu';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'package.json'));

export default async function obsStatus({ page, h, step, stack }) {
  const { MongoClient } = require('mongodb');
  const client = await MongoClient.connect(stack.testUri);
  const col = (n) => client.db().collection(n);
  const settle = () => page.waitForNetworkIdle({ idleTime: 600, timeout: 10000 }).catch(() => {});
  const filterLabels = () => page.$$eval('section[aria-label="Arama ve süzgeçler"] label .label', (els) => els.map((e) => e.textContent.trim()));
  const names = () => page.$$eval('tbody tr[data-student] td:nth-child(2) button', (els) => els.map((e) => e.textContent.trim()));
  const choose = async (labelText, value) => {
    await page.evaluate((l, v) => {
      const el = [...document.querySelectorAll('section[aria-label="Arama ve süzgeçler"] label')].find((x) => x.querySelector('.label').textContent === l).querySelector('select');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, labelText, value);
    await settle();
  };
  const openStudent = async (name) => {
    await h.click(name, 'tbody button');
    await page.waitForSelector('[data-testid="kimlik"]');
    await settle();
  };

  try {
    await step('Okul türü bilgisi yokken süzgeç görünmez; mezuniyet sütunu deneme servisinde görünür', async () => {
      await h.login('danisman@ods.edu.tr');
      await h.goto('/danisman/ogrenciler');
      await page.waitForSelector('tbody tr[data-student]');
      if ((await filterLabels()).includes('Okul Türü')) throw new Error('okul türü süzgeci boşken görünüyor');
      const heads = await page.$$eval('thead th', (th) => th.map((x) => x.textContent.trim()));
      if (!heads.includes('Mezun Olabilir mi?')) throw new Error(`sütunlar: ${heads}`);
    });

    await step('Üniversiteden okul türü gelince süzgeç çıkar ve doğru öğrencileri gösterir', async () => {
      const ali = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });
      const busra = await col('users').findOne({ name: 'Büşra Demir' });
      await col('users').updateOne({ _id: ali._id }, { $set: { schoolType: 'MTOK' } });
      await col('users').updateOne({ _id: busra._id }, { $set: { schoolType: 'GOK' } });
      await col('academicsnapshots').updateMany({ student: ali._id }, { $set: { enrollmentStatus: 'active', obsStatus: 'AKTİF-BEKLEMELİ' } });
      await col('academicsnapshots').updateMany({ student: busra._id }, { $set: { enrollmentStatus: 'other', obsStatus: 'YATAY GEÇİŞ' } });
      await page.reload();
      await page.waitForSelector('tbody tr[data-student]');
      if (!(await filterLabels()).includes('Okul Türü')) throw new Error(`süzgeçler: ${await filterLabels()}`);
      await choose('Okul Türü', 'MTOK');
      await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-student]').length === 1, { timeout: 10000 });
      if (JSON.stringify(await names()) !== JSON.stringify(['Ali Demir'])) throw new Error(`satırlar: ${await names()}`);
      if (!page.url().includes('schoolType=MTOK')) throw new Error(`adres: ${page.url()}`);
      await choose('Okul Türü', 'GOK');
      await page.waitForFunction(() => [...document.querySelectorAll('tbody tr[data-student] button')].some((b) => b.textContent.trim() === 'Büşra Demir'), { timeout: 10000 });
      if ((await names()).includes('Ali Demir')) throw new Error('GOK süzgecinde MTOK öğrencisi');
      await h.click('Filtreleri Temizle', 'button');
      await settle();
    });

    await step('Öğrenci penceresi: okul türü ve "Aktif · Beklemeli"', async () => {
      await openStudent('Ali Demir');
      const card = await page.$eval('[data-testid="kimlik"]', (e) => e.textContent);
      if (!card.includes('Okul türü') || !card.includes('Mesleki ve Teknik Ortaöğretim (MTOK)')) throw new Error(`kart: ${card}`);
      if (!card.includes('Aktif · Beklemeli')) throw new Error(`durum: ${card}`);
      await h.shot('p35-01-beklemeli');
      await page.keyboard.press('Escape');
      await settle();
    });

    await step('Tanınmayan OBS durumu "Bilinmiyor (OBS: …)" olarak görünür; İngilizce kod görünmez', async () => {
      await openStudent('Büşra Demir');
      await h.waitText('Bilinmiyor (OBS: YATAY GEÇİŞ)');
      const text = await page.$eval('body', (b) => b.textContent);
      if (/\bother\b/.test(text)) throw new Error('kod ekranda: other');
      await page.keyboard.press('Escape');
      await settle();
    });

    await step('Erişilebilirlik ve 375 px (süzgeçler ve öğrenci penceresi)', async () => {
      await page.setViewport({ width: 375, height: 800 });
      await h.goto('/danisman/ogrenciler');
      await page.waitForSelector('tbody tr[data-student]');
      let issues = await h.axe();
      if (issues.length) throw new Error(JSON.stringify(issues));
      let o = await h.overflowX();
      if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
      await openStudent('Ali Demir');
      issues = await h.axe();
      if (issues.length) throw new Error(JSON.stringify(issues));
      o = await h.overflowX();
      if (o.scroll > o.width + 1) throw new Error(`taşma: ${o.culprits}`);
      await h.shot('p35-02-telefon');
      await page.setViewport({ width: 1366, height: 860 });
    });
  } finally {
    await client.close();
  }
}
