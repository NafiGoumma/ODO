// Yönetici Ana Sayfa: dört sayı ve son beş yönetim işlemi. Hepsi veritabanından okunur.
// "Son İşlemler" denetim kaydından üretilir: görüntülemeler ve öğrencinin kendi form işlemleri listeye girmez;
// gerekçe metni, alan adı ve değer gösterilmez. Kayıt yalnızca işlem başarıyla bitince yazıldığı için
// yarım kalan işlem listede görünmez.
const mongoose = require('mongoose');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const AuditLog = require('../models/AuditLog');
const { scopeFilter } = require('../policies/scope');

const T = mongoose.trusted;
const RECENT = 5;
const ROLE = { admin: 'Yönetici', danisman: 'Danışman', ogrenci: 'Öğrenci' };

async function stats(admin) {
  const scope = { ...scopeFilter(admin), isActive: T({ $ne: false }) };
  const [studentIds, advisors] = await Promise.all([
    User.find({ ...scope, role: 'ogrenci' }).distinct('_id'),
    User.countDocuments({ ...scope, role: 'danisman' }),
  ]);
  // Danışman sayfalarıyla aynı tanım: Bilgi Formu gönderilmişse tamamlanmıştır; profili olmayan eksiktir
  const formComplete = await StudentProfile.countDocuments({ student: T({ $in: studentIds }), 'form.submittedAt': T({ $ne: null }) });
  return { students: studentIds.length, advisors, formComplete, formMissing: studentIds.length - formComplete };
}

const EXPORT_TITLE = { xlsx: 'Excel’e Aktarıldı', pdf: 'PDF Olarak Aktarıldı', csv: 'CSV Olarak Aktarıldı' };
const exported = (text) => (log) => ({ title: EXPORT_TITLE[log.meta?.format] || 'Dışa Aktarıldı', text });
const about = (name, text) => (name ? `${name} – ${text}` : text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1));
const person = (role) => (role === 'ogrenci' ? 'Öğrenci' : 'Kullanıcı');

// İşlem kodu → başlık ve açıklama. Listede olmayan kodlar Ana Sayfa'da gösterilmez.
const DESCRIBE = {
  'advisor.assign': (log, name) => {
    const { advisorId, previousAdvisorId } = log.meta || {};
    // Danışmanı değişmeyen kayıt işlem sayılmaz
    if (previousAdvisorId !== undefined && String(previousAdvisorId || '') === String(advisorId || '')) return null;
    const title = !advisorId ? 'Danışman Ataması Kaldırıldı' : previousAdvisorId ? 'Danışman Değiştirildi' : 'Danışman Ataması Yapıldı';
    return { title, text: about(name, 'danışman ataması') };
  },
  'advisor.bulk': (log) => {
    const { count, mode } = log.meta || {};
    return mode === 'unassign'
      ? { title: 'Toplu Danışman Ataması Kaldırıldı', text: `${count} öğrenci danışmansız kaldı` }
      : { title: 'Toplu Danışman Atama', text: `${count} öğrenci danışmanlara atandı` };
  },
  'advisor.undo': (log) => ({
    title: log.meta?.mode === 'redo' ? 'Geri Alma Geri Alındı' : 'Danışman Değişikliği Geri Alındı',
    text: `${log.meta?.count} öğrencinin danışmanı önceki hâline döndürüldü`,
  }),
  'user.create': (log, name) => ({ title: log.meta?.role === 'ogrenci' ? 'Yeni Öğrenci Eklendi' : 'Yeni Kullanıcı Eklendi', text: about(name, `${(ROLE[log.meta?.role] || 'kullanıcı').toLocaleLowerCase('tr-TR')} kaydı açıldı`) }),
  'user.update': (log, name) => ({ title: `${person(log.meta?.role)} Bilgisi Güncellendi`, text: about(name, 'kayıt bilgisi değiştirildi') }),
  'user.role_change': (log, name) => ({ title: `${person(log.meta?.role)} Bilgisi Güncellendi`, text: about(name, 'rol veya birim değiştirildi') }),
  'user.status': (log, name) => ({ title: 'Kayıt Durumu Değiştirildi', text: about(name, (User.LIFECYCLE[log.meta?.status] || 'durum güncellendi').toLocaleLowerCase('tr-TR')) }),
  'import.students': (log) => ({ title: 'Öğrenci İçe Aktarıldı', text: `${log.meta?.count ?? 0} öğrenci eklendi` }),
  'import.academic': (log) => ({ title: 'Akademik Veri İçe Aktarıldı', text: `${log.meta?.count ?? 0} kayıt işlendi` }),
  'export.students': exported('Öğrenci listesi dışa aktarıldı'),
  'export.forms': exported('Öğrenci formları dışa aktarıldı'),
  'export.meetings': exported('Görüşme kayıtları dışa aktarıldı'),
  'export.scholarship': exported('Burs listesi dışa aktarıldı'),
  'export.report': (log) => {
    const kind = log.meta?.kind && log.meta.kind !== 'summary' ? log.meta.kind : 'Yönetim';
    return exported(`${kind.endsWith('Raporu') ? kind : `${kind} raporu`} dışa aktarıldı`)(log);
  },
  'export.term_report': exported('Dönem danışmanlık raporu indirildi'),
  'org.status': () => ({ title: 'Akademik Birim Güncellendi', text: 'Birim durumu değiştirildi' }),
  'org.move': () => ({ title: 'Akademik Birim Güncellendi', text: 'Birim taşındı' }),
  'org.merge': () => ({ title: 'Akademik Birim Güncellendi', text: 'Birimler birleştirildi' }),
  'assignment.create': (log, name) => ({ title: 'Yönetim Görevi Verildi', text: about(name, 'görevlendirme yapıldı') }),
  'assignment.end': (log, name) => ({ title: 'Yönetim Görevi Sonlandırıldı', text: about(name, 'görevlendirme sona erdi') }),
  'sensitive.grant': (log, name) => ({ title: 'Yetki Güncellendi', text: about(name, 'veri erişim yetkisi değiştirildi') }),
  'settings.update': () => ({ title: 'Genel Ayarlar Güncellendi', text: 'Burs puanlama ayarları değiştirildi' }),
  'university.sync': (log) => ({ title: 'Üniversite Sistemiyle Eşitlendi', text: { success: 'Eşitleme tamamlandı', partial: 'Eşitleme uyarılarla tamamlandı', failed: 'Eşitleme başarısız oldu' }[log.meta?.status] || 'Eşitleme yapıldı' }),
};

// Arayüzdeki simge için işlem türü; dışa aktarmada dosya biçimi
const kindOf = (log) => {
  if (log.action === 'advisor.assign') return 'advisor';
  if (log.action.startsWith('advisor.')) return log.action.slice('advisor.'.length);
  if (log.action.startsWith('export.')) return ['xlsx', 'pdf'].includes(log.meta?.format) ? log.meta.format : 'export';
  return log.action.split('.')[0];
};

// Yalnızca bölümle ilgili işlemler: yöneticinin kendi yaptıkları ve bölümündeki kişiler üzerinde yapılanlar
async function recentActivity(admin) {
  const members = await User.find(scopeFilter(admin)).distinct('_id');
  const logs = await AuditLog.find({ action: T({ $in: Object.keys(DESCRIBE) }), $or: [{ actor: admin._id }, { targetType: 'User', targetId: T({ $in: members }) }] })
    .sort({ at: -1, _id: -1 }).limit(RECENT * 10).select('action targetType targetId meta at').lean();
  const ids = [...new Set(logs.filter((l) => l.targetType === 'User' && l.targetId).map((l) => String(l.targetId)))];
  const names = new Map((await User.find({ _id: T({ $in: ids }) }).select('name').lean()).map((u) => [String(u._id), u.name]));
  const items = [];
  for (const log of logs) {
    const item = DESCRIBE[log.action](log, log.targetType === 'User' ? names.get(String(log.targetId)) : undefined);
    if (item) items.push({ id: String(log._id), at: log.at, kind: kindOf(log), ...item });
    if (items.length === RECENT) break;
  }
  return items;
}

async function home(admin) {
  const [counts, activity] = await Promise.all([stats(admin), recentActivity(admin)]);
  return { stats: counts, activity };
}

module.exports = { home };
