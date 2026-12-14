// Profil değişiklik tarihçesi: hangi alan, hangi değerden hangi değere (alan politikası sunucuda uygulanır).
import { useDictionary } from '../api/dictionary';
import { formatDate } from './ui';

const GROUP_OF = {
  housingType: 'housingType', familyHouseStatus: 'familyHouseStatus', 'parentInfo.fatherEmployment': 'employmentStatus', 'parentInfo.motherEmployment': 'employmentStatus',
  'parentInfo.fatherEducation': 'educationLevel', 'parentInfo.motherEducation': 'educationLevel',
};

function show(value, path, P) {
  if (value === null || value === undefined || value === '') return 'boş';
  if (value === true) return 'Evet';
  if (value === false) return 'Hayır';
  if (GROUP_OF[path]) return P?.[GROUP_OF[path]]?.[value] || value;
  if (path === 'interests') return ['sports', 'cultural', 'tech', 'activities'].flatMap((g) => (value[g] || []).map((c) => P?.[g]?.[c] || c)).concat(value.sportsOther || []).join(', ') || 'boş';
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'object' ? v.title || v.language || '' : v)).filter(Boolean).join(', ') || 'boş';
  if (typeof value === 'object') return Object.values(value).filter((v) => typeof v !== 'object').join(', ') || 'boş';
  return String(value);
}

export default function ProfileChanges({ changes = [] }) {
  const dict = useDictionary();
  if (!changes.length) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-line">
      <h3 className="border-b border-line bg-soft px-4 py-2.5 text-sm font-bold text-ink">Profil değişiklik geçmişi</h3>
      <ul className="divide-y divide-line text-sm">
        {changes.map((c) => (
          <li key={c._id} className="px-4 py-2">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-body">{c.fields.join(', ')}</span>
              <span className="text-xs text-muted">{formatDate(c.createdAt)}</span>
            </div>
            {c.changes?.length > 0 && (
              <details className="mt-1 text-xs">
                <summary className="cursor-pointer font-bold text-ink underline">Eski ve yeni değerler</summary>
                <ul className="mt-1 space-y-0.5">
                  {c.changes.map((d, i) => (
                    <li key={i} className="text-body">
                      <span className="text-muted">{d.field}:</span>{' '}
                      {d.path?.startsWith('specialStatus') ? <em>değer saklanmaz</em> : <>{show(d.from, d.path, dict?.profile)} → <strong>{show(d.to, d.path, dict?.profile)}</strong></>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
