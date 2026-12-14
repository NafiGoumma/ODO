// Bölümün puanlama ayarını okur ve kaydeder. Kayıt yoksa varsayılan geçerlidir.
const ScoringSetting = require('../models/ScoringSetting');
const { MIN_NET_WAGE, DEFAULT_WEIGHTS, CRITERIA } = require('../config/scholarship');

const defaults = () => ({ netWage: MIN_NET_WAGE, weights: { ...DEFAULT_WEIGHTS } });
const pick = (weights) => Object.fromEntries(CRITERIA.map((c) => [c, weights[c]]));

async function of(departmentId) {
  const saved = departmentId ? await ScoringSetting.findOne({ department: departmentId }).lean() : null;
  return saved ? { netWage: saved.netWage, weights: pick(saved.weights), updatedAt: saved.updatedAt, updatedBy: saved.updatedByName } : defaults();
}

async function save(actor, departmentId, { netWage, weights }) {
  return ScoringSetting.findOneAndUpdate(
    { department: departmentId },
    { $set: { netWage, weights: pick(weights), updatedBy: actor._id, updatedByName: actor.name } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );
}

module.exports = { of, save, defaults };
