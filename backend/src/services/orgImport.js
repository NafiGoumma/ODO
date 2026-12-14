// Resmî akademik yapı verisinin (data/selcuk-org.json) güvenli içe aktarımı / güncellemesi.
//
// Güvenlik kuralları:
//  - Hiçbir kayıt silinmez ve hiçbir mevcut ilişki (üst birim, öğrenci, danışman) değiştirilmez.
//  - Eşleştirme sırası: resmî anahtar (externalKey) → aynı üst birim altında aynı ad (orgKey) ve uyumlu tür.
//  - Eşleşen birime yalnızca kaynak bilgisi yazılır; ad, tür veya üst birim farkı RAPORLANIR, kendiliğinden değiştirilmez.
//  - Daha önce içe aktarılıp artık kaynakta bulunmayan birim pasifleştirilmez, "kaynakta yok" olarak işaretlenir.
//  - apply=false (varsayılan) iken veritabanına hiçbir şey yazılmaz.
//  - Aynı veri ikinci kez uygulanırsa yeni kayıt oluşmaz.
const fs = require('fs');
const path = require('path');
const OrganizationUnit = require('../models/OrganizationUnit');
const org = require('./orgService');
const history = require('./historyService');
const { orgKey } = require('../utils/orgName');
const { TOP_LEVEL, ALLOWED_CHILDREN, UNIT_TYPES } = require('../dictionary/org');

const DEFAULT_FILE = path.join(__dirname, '..', '..', 'data', 'selcuk-org.json');
const sid = (v) => String(v?._id || v || '');

function loadDataset(file = DEFAULT_FILE) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  validateDataset(data);
  return data;
}

function validateDataset(data) {
  if (!data?.institution || !data.verifiedAt || !Array.isArray(data.units) || !data.units.length) {
    throw new Error('Veri dosyasında institution, verifiedAt ve units alanları zorunludur');
  }
  const keys = new Set();
  const walk = (nodes, parentType) => {
    for (const n of nodes) {
      if (!n.name || !n.unitType || !n.key) throw new Error(`Eksik birim kaydı: ${JSON.stringify(n).slice(0, 120)}`);
      if (!UNIT_TYPES[n.unitType]) throw new Error(`Bilinmeyen birim türü: ${n.unitType} (${n.name})`);
      if (!(ALLOWED_CHILDREN[parentType] || []).includes(n.unitType)) throw new Error(`${n.name}: ${n.unitType} türü ${parentType} altında olamaz`);
      if (!n.sourceUrls?.length) throw new Error(`${n.name}: kaynak adresi yok`);
      if (keys.has(n.key)) throw new Error(`Yinelenen anahtar: ${n.key}`);
      keys.add(n.key);
      walk(n.children || [], n.unitType);
    }
  };
  walk(data.units, 'university');
}

// Eski modelden gelen birimin türü kesin değildir (varsayılan faculty/department); bu yüzden uyumlu sayılır
const compatible = (existing, node, depth) =>
  existing.unitType === node.unitType ||
  (depth === 1 && TOP_LEVEL.includes(existing.unitType) && !existing.official) ||
  (!existing.official && existing.unitType === 'department' && node.unitType === 'discipline');

const sameList = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());

async function importDataset(data, { apply = false, actor } = {}) {
  validateDataset(data);
  const root = apply ? await org.ensureRoot() : await OrganizationUnit.findOne({ unitType: 'university' });
  const existing = await OrganizationUnit.find({});
  const byKey = new Map(existing.filter((u) => u.externalKey).map((u) => [u.externalKey, u]));
  const byParent = new Map();
  for (const u of existing) {
    const k = sid(u.parentUnitId);
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k).push(u);
  }
  const seen = new Set();
  const stats = {
    applied: apply, verifiedAt: data.verifiedAt, total: 0, created: 0, matched: 0, updated: 0,
    createdByType: {}, matchedUnits: [], nameDifferences: [], typeDifferences: [], parentDifferences: [], errors: [],
    missingFromSource: [], unverifiedExisting: [],
  };
  const entries = [];

  async function walk(nodes, parent, depth) {
    for (const n of nodes) {
      stats.total++;
      const siblings = parent ? byParent.get(sid(parent)) || [] : [];
      let unit = byKey.get(n.key);
      if (!unit) {
        const candidates = siblings.filter((s) => !seen.has(sid(s)) && orgKey(s.name) === orgKey(n.name) && compatible(s, n, depth));
        unit = candidates.find((s) => s.unitType === n.unitType && s.isActive) || candidates.find((s) => s.isActive) || candidates[0];
      }
      if (unit) {
        seen.add(sid(unit));
        stats.matched++;
        if (parent && sid(unit.parentUnitId) !== sid(parent) && !parent.isVirtual) {
          stats.parentDifferences.push({ name: unit.name, current: unit.path, official: `${parent.path} / ${n.name}` });
        }
        if (unit.name !== n.name) stats.nameDifferences.push({ current: unit.name, official: n.name, path: unit.path });
        if (unit.unitType !== n.unitType) stats.typeDifferences.push({ name: unit.name, current: unit.unitType, official: n.unitType });
        const changed = !unit.official || unit.externalKey !== n.key || !sameList(unit.sourceUrls, n.sourceUrls)
          || !sameList(unit.degreeLevels, n.degreeLevels) || Boolean(unit.missingFromSourceSince)
          || unit.verifiedAt?.toISOString().slice(0, 10) !== n.verifiedAt;
        if (changed) {
          stats.updated++;
          if (!unit.official) stats.matchedUnits.push(unit.path);
          if (apply) {
            const wasOfficial = unit.official;
            Object.assign(unit, {
              official: true, externalKey: n.key, sourceUrls: n.sourceUrls, verifiedAt: new Date(n.verifiedAt || data.verifiedAt),
              degreeLevels: n.degreeLevels, missingFromSourceSince: undefined,
            });
            await unit.save();
            if (!wasOfficial) entries.push({ entityType: 'OrganizationUnit', entityId: unit._id, entityName: unit.name, action: 'import_verify', reason: `Resmî veri ${data.verifiedAt}`, changes: [{ field: 'official', from: false, to: true }] });
          }
        }
      } else {
        stats.created++;
        stats.createdByType[n.unitType] = (stats.createdByType[n.unitType] || 0) + 1;
        if (apply) {
          try {
            unit = await org.createUnitUnchecked({
              name: n.name, unitType: n.unitType, parent, source: `Resmî veri ${data.verifiedAt}`,
              extra: { official: true, externalKey: n.key, sourceUrls: n.sourceUrls, verifiedAt: new Date(n.verifiedAt || data.verifiedAt), degreeLevels: n.degreeLevels },
            });
            seen.add(sid(unit));
            entries.push({ entityType: 'OrganizationUnit', entityId: unit._id, entityName: unit.name, action: 'import_create', reason: `Resmî veri ${data.verifiedAt}`, changes: [{ field: 'path', from: null, to: unit.path }] });
          } catch (e) {
            stats.created--;
            stats.createdByType[n.unitType]--;
            stats.errors.push(`${parent.path} / ${n.name}: ${e.message}`);
            continue;
          }
        } else unit = { isVirtual: true, _id: `virtual:${n.key}`, path: `${parent?.path || ''} / ${n.name}` };
      }
      await walk(n.children || [], unit, depth + 1);
    }
  }

  await walk(data.units, root || { isVirtual: true, _id: 'virtual:root', path: data.institution }, 1);

  for (const u of existing) {
    if (u.unitType === 'university' || seen.has(sid(u))) continue;
    if (u.official) {
      stats.missingFromSource.push(u.path);
      if (apply && !u.missingFromSourceSince) {
        u.missingFromSourceSince = new Date();
        await u.save();
        entries.push({ entityType: 'OrganizationUnit', entityId: u._id, entityName: u.name, action: 'import_missing', reason: `Resmî veri ${data.verifiedAt} içinde bulunamadı`, changes: [] , always: true });
      }
    } else stats.unverifiedExisting.push(u.path);
  }
  if (apply) {
    await OrganizationUnit.updateOne(
      { unitType: 'university' },
      { $set: { sourceMeta: { verifiedAt: data.verifiedAt, officialCounters: data.officialCounters || {}, sources: data.sources || [], importedAt: new Date() } } }
    );
    await history.recordMany(actor, entries);
  }
  return stats;
}

module.exports = { importDataset, loadDataset, validateDataset, DEFAULT_FILE };
