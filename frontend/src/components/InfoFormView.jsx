// Öğrenci Bilgi Formu'nun salt okunur görünümü: öğrencinin "Belge ve Onay" adımındaki özet, danışmanın öğrenci penceresi
// ve yöneticinin öğrenci dosyası (yalnızca güncel aydınlatma metni onaylanmışsa; sunucu alan politikası).
import { useDictionary } from '../api/dictionary';

const yes = (v) => (v === true ? 'Evet' : v === false ? 'Hayır' : '');
const tl = (n) => (n === undefined || n === null || n === '' ? '' : `${Number(n).toLocaleString('tr-TR')} TL`);
const join = (list, sep = ' · ') => list.filter((x) => x !== undefined && x !== null && x !== '').join(sep);

// Formdaki cevaplardan bölümler: [adım, başlık, [[alan, değer]]]
export function formSections(form = {}, d = {}, account = {}) {
  const o = (key, code) => (code ? d[key]?.[code] || '' : '');
  const p = form.personal || {};
  const f = form.family || {};
  const h = form.housing || {};
  const m = form.financial || {};
  const s = form.social || {};
  const x = form.special || {};
  const sib = f.siblings || {};
  const parent = (v = {}) => join([v.name, v.alive === false ? 'Vefat etmiş' : v.alive === true ? 'Hayatta' : '', o('education', v.education), v.occupation]);
  const dead = [f.mother?.alive, f.father?.alive].some((v) => v === false);
  return [
    [1, 'Öğrenci Bilgisi', [
      ['Ad Soyad', account.name], ['Okul Numarası', account.studentNo], ['Bölüm', account.department], ['Sınıf', account.classYear ? `${account.classYear}. Sınıf` : ''],
      ['Doğum Yeri', p.birthPlace], ['Doğum Tarihi', p.birthDate ? String(p.birthDate).slice(0, 10).split('-').reverse().join('.') : ''], ['Cinsiyet', o('gender', p.gender)], ['Öğrenim Türü', o('educationType', p.educationType)],
      ['Telefon', p.phone], ['E-posta', p.email], ['Adres', p.address], ['Kronik Hastalık', p.health ? join(['Evet', p.healthDetail]) : yes(p.health)], ['Engel Durumu', join([o('disability', p.disability), p.disabilityRate ? `%${p.disabilityRate}` : '', p.disabilityType])], ['Kan Grubu', o('bloodType', p.bloodType)],
      ['T.C. Kimlik No', p.tcNo], ['Önceki Mezun Olduğu Okul', p.previousSchool],
    ]],
    [2, 'Aile Bilgisi', [
      ['Anne', parent(f.mother)], ['Annenin Engel Durumu', o('disability', f.mother?.disability)], ['Anne Telefonu', f.mother?.phone],
      ['Baba', parent(f.father)], ['Babanın Engel Durumu', o('disability', f.father?.disability)], ['Baba Telefonu', f.father?.phone],
      ['Anne ve Baba Birlikte mi?', f.together === false ? join(['Hayır', o('separation', f.separation)]) : yes(f.together)],
      ['Vefattan Önce Anne ve Baba', o('preDeathSeparation', f.preDeathSeparation)],
      ['Kardeş Sayısı', sib.total], ['Üniversitede / Lisede / İlköğretimde', sib.total ? `${sib.university || 0} / ${sib.highSchool || 0} / ${sib.primary || 0}` : ''],
      ['Gelirden Yararlanan Kişi Sayısı', f.supported], ['Ailenin Yaşadığı İl', f.city],
      ['Ailenin Ev Adresi', f.address], ['Ailenin Telefonu', f.homePhone], ['Ailenin Sahip Oldukları', (f.assets || []).map((c) => o('assets', c)).join(', ')],
      ['Kent Dışında Okuyan Kardeş', sib.university ? sib.universityOutside || 0 : ''],
      ...[['Anne', f.mother], ['Baba', f.father]].flatMap(([who, x]) => (x?.alive === false ? [[`${who}: Vefat Yılı`, x.deathYear]] : [
        [`${who}: İş Yeri`, x?.workplace], [`${who}: Aylık Geliri`, tl(x?.income)], [`${who}: Sosyal Güvence`, x?.insured === undefined ? '' : x.insured ? 'Var' : 'Yok'],
      ])),
    ]],
    [3, 'Barınma Bilgisi', [
      ['Konaklama Türü', o('studentHousing', h.student)], ['Aylık Kira / Yurt Ücreti', tl(h.studentCost)],
      ['Ailenin Evi', o('familyHouse', h.family)], ['Ailenin Aylık Kira Gideri', tl(h.familyRent)],
    ]],
    [4, 'Maddi Durum', [
      ['Ailenin Aylık Net Geliri', o('incomeBandsAll', m.incomeBand)], ['Gelir Getiren Kişi Sayısı', m.earners],
      ['Giderleri Aile mi Karşılıyor?', o('familySupports', m.familySupports)], ['Aylık Gider', tl(m.expenses)],
      ['Çalışıyor mu?', m.works ? join(['Evet', o('workType', m.workType), tl(m.studentIncome)]) : yes(m.works)],
      ['Burs', m.hasScholarship ? ((m.scholarships?.length ? m.scholarships : [{ institution: m.institution, institutionOther: m.institutionOther, type: m.scholarshipType, amount: m.scholarshipAmount }])
        .map((r) => join([r.institution === 'other' ? r.institutionOther : o('institution', r.institution), o('scholarshipType', r.type), tl(r.amount)])).join('\n')) : yes(m.hasScholarship)],
    ]],
    [5, 'Sosyal Durum', [
      ['Anne veya Babadan Biri Vefat Etti mi?', f.mother || f.father ? (dead ? 'Evet' : 'Hayır') : ''],
      ['Anne ve Baba Boşanmış mı?', f.together === false ? (f.separation === 'divorced' ? 'Evet' : 'Hayır') : f.together === true ? 'Hayır' : ''],
      ['Ailede Bakıma Muhtaç Birey', yes(s.careDependent)], ['Ailede Engelli Birey', yes(s.disabledMember)], ['Engelli Kardeş', yes(s.disabledSibling)], ['Ailede Kronik Hastalığı Olan Birey', yes(s.chronicIllness)],
    ]],
    [6, 'Özel Durumlar', [
      ['Devlet Koruması Altında Yetişti', yes(x.stateCare)], ['Şehit veya Gazi Yakını', yes(x.martyrVeteran)],
      ['Son Bir Yılda Doğal Afetten Etkilendi', yes(x.disaster)], ['Millî Sporcu', yes(x.nationalAthlete)], ['Kendi Engel Durumu', o('disability', p.disability)],
    ]],
  ];
}

export default function InfoFormView({ form, account, onEdit, documents = [], onOpenDocument }) {
  const dict = useDictionary();
  const d = dict?.infoForm;
  if (!form) return <p className="text-sm text-muted">Öğrenci henüz bilgi formunu doldurmadı.</p>;
  return (
    <div className="space-y-4" data-form-view>
      {formSections(form, d, account).map(([step, title, rows]) => (
        <section key={step} className="overflow-hidden rounded-2xl border border-line" aria-label={title}>
          <div className="flex items-center justify-between gap-2 border-b border-line bg-soft px-4 py-2">
            <h3 className="text-sm font-bold text-ink">{step}. {title}</h3>
            {onEdit && <button type="button" className="btn-ghost btn-sm" onClick={() => onEdit(step)}>Düzenle</button>}
          </div>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-2">
            {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([name, value]) => (
              <div key={name} className="min-w-0"><dt className="text-xs text-muted">{name}</dt><dd className="whitespace-pre-line break-words text-sm font-bold text-ink">{String(value)}</dd></div>
            ))}
          </dl>
        </section>
      ))}
      {onOpenDocument && (
        <section className="overflow-hidden rounded-2xl border border-line" aria-label="Belgeler">
          <h3 className="border-b border-line bg-soft px-4 py-2.5 text-sm font-bold text-ink">Belgeler</h3>
          {!documents.length ? <p className="px-4 py-3 text-sm text-muted">Belge eklenmedi.</p> : (
            <ul className="divide-y divide-line">
              {documents.map((doc) => (
                <li key={doc._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="min-w-0 break-all text-ink">{d?.documentKind?.[doc.kind]} · {doc.filename}</span>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => onOpenDocument(doc)}>Görüntüle</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
