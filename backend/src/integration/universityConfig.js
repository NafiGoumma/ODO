// Üniversite bağlantı ayarları (Faz 2): panelden kaydedilen değer (SystemSetting "university") .env değerinin önüne
// geçer; .env başlangıç ve yedek değerdir ("Varsayılana dön" panel değerini kaldırır).
// Sağlayıcı (UNIVERSITY_PROVIDER) panelden değişmez: aynı veritabanında iki kaynağın verisi karışmasın diye .env'de kalır.
//
// Güvenlik: bağlantı açıkken bütün girişler bu adrese şifre gönderilerek doğrulanır. Bu yüzden panelden yalnızca
// İZİN VERİLEN sunuculara (UNIVERSITY_ALLOWED_HOSTS ve .env'deki UNIVERSITY_API_URL'nin sunucusu) adres verilebilir;
// geliştirmede ayrıca bu bilgisayar (localhost). Üretimde yalnızca https; özel / iç ağ adresleri reddedilir (SSRF).
const dns = require('dns').promises;
const net = require('net');
const AppError = require('../utils/AppError');
const settings = require('../services/settingsService');

const KEY = 'university';
const TIMEOUT = { min: 1000, max: 30000, default: 10000 };
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const isProduction = () => process.env.NODE_ENV === 'production';

const parseHour = (v) => {
  if (v === 'off') return 'off';
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
};

function fromEnv() {
  const timeout = Number(process.env.UNIVERSITY_API_TIMEOUT_MS);
  return {
    baseUrl: String(process.env.UNIVERSITY_API_URL || '').replace(/\/+$/, ''),
    apiKey: process.env.UNIVERSITY_API_KEY || '',
    timeoutMs: Number.isInteger(timeout) && timeout >= TIMEOUT.min && timeout <= TIMEOUT.max ? timeout : TIMEOUT.default,
    syncHour: parseHour(process.env.UNIVERSITY_SYNC_HOUR ?? '3') ?? 3,
  };
}

// Geçerli ayar: alan alan, panel değeri varsa o, yoksa .env
function current() {
  const env = fromEnv();
  const saved = settings.value(KEY);
  return {
    provider: process.env.UNIVERSITY_PROVIDER === 'selcuk' ? 'selcuk' : 'deneme',
    baseUrl: saved.baseUrl || env.baseUrl,
    apiKey: settings.hasSecret(KEY, 'apiKey') ? settings.secret(KEY, 'apiKey') || '' : env.apiKey,
    timeoutMs: saved.timeoutMs ?? env.timeoutMs,
    syncHour: saved.syncHour ?? env.syncHour,
    source: {
      baseUrl: saved.baseUrl ? 'panel' : 'env',
      apiKey: settings.hasSecret(KEY, 'apiKey') ? 'panel' : 'env',
      timeoutMs: saved.timeoutMs !== undefined ? 'panel' : 'env',
      syncHour: saved.syncHour !== undefined ? 'panel' : 'env',
    },
  };
}

function allowedHosts() {
  const list = String(process.env.UNIVERSITY_ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  try {
    const envHost = new URL(process.env.UNIVERSITY_API_URL).hostname.toLowerCase();
    if (envHost && !list.includes(envHost)) list.push(envHost);
  } catch { /* .env'de adres yok */ }
  return list;
}

// Özel, iç ağ, döngü ve bağlantı-yerel adresler (bulut meta veri adresi 169.254.169.254 dâhil)
const PRIVATE = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]]) PRIVATE.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]]) PRIVATE.addSubnet(a, p, 'ipv6');
const isPrivate = (ip) => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return PRIVATE.check(mapped[1], 'ipv4');
  return PRIVATE.check(ip, net.isIP(ip) === 6 ? 'ipv6' : 'ipv4');
};

const bad = (message) => new AppError(message, 400);

// Adresi doğrular ve sade biçimine getirir (sondaki / kaldırılır). production: üretim kuralları (test için seçilebilir).
async function normalizeBaseUrl(raw, { production = isProduction() } = {}) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw bad('Geçerli bir adres yazın (ör. https://tf.selcuk.edu.tr/testapi)');
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const loopback = LOOPBACK.has(host) || LOOPBACK.has(url.hostname.toLowerCase());
  if (url.username || url.password) throw bad('Adreste kullanıcı adı veya şifre bulunamaz');
  if (url.search || url.hash) throw bad('Adreste ? veya # ile başlayan ek bulunamaz');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && !production)) {
    throw bad(production ? 'Adres https:// ile başlamalı' : 'Adres https:// ile başlamalı (http yalnızca bu bilgisayardaki deneme servisi için)');
  }
  if (!(allowedHosts().includes(host) || (loopback && !production))) {
    const list = allowedHosts();
    throw bad(`Bu sunucuya izin verilmiyor: ${host}. İzin verilen sunucular: ${list.length ? list.join(', ') : '(tanımlı değil)'}. Liste sunucudaki UNIVERSITY_ALLOWED_HOSTS ayarındadır.`);
  }
  if (production) {
    const addresses = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw bad(`${host} adresi çözümlenemedi`); })).map((a) => a.address);
    if (!addresses.length || addresses.some(isPrivate)) throw bad('Adres iç ağa ya da bu sunucuya işaret ediyor; yalnızca üniversitenin dışarıya açık servisi kullanılabilir');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

module.exports = { KEY, TIMEOUT, current, fromEnv, allowedHosts, normalizeBaseUrl, parseHour, isPrivate };
