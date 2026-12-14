// Danışmanın öğrenci penceresinde kimlik kartı: kimin kaydına bakıldığı ilk bakışta anlaşılır.
// Yalnızca sunucunun bu role gönderdiği alanlar gösterilir.
import { enrollmentText, label, useDictionary } from '../../api/dictionary';
import Avatar from './Avatar';

export default function StudentIdentity({ student, profile, academic }) {
  const dict = useDictionary();
  const latest = academic?.[0];
  const status = student.lifecycle?.status || (student.isActive === false ? 'inactive' : 'active');
  const enrollment = latest?.enrollmentStatus ? enrollmentText(dict, latest) : label(dict?.lifecycle, status);
  const facts = [
    ['Öğrenci numarası', student.studentNo],
    ['Fakülte', student.faculty?.name],
    ['Bölüm', student.department?.name],
    student.programUnit?.name && ['Program', student.programUnit.name],
    ['Sınıf', student.classYear ? `${student.classYear}. sınıf` : '—'],
    ['Kayıt durumu', enrollment],
    ['Uyruğu', student.nationality],
    student.schoolType && ['Okul türü', label(dict?.students?.schoolType, student.schoolType)],
    latest?.gpa !== undefined && latest?.gpa !== null && ['GANO (genel ortalama)', `${latest.gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${latest.term})`],
    latest?.ectsCompleted !== undefined && latest?.ectsCompleted !== null && ['Toplam AKTS', latest.ectsCompleted.toLocaleString('tr-TR')],
    profile?.phone && ['Telefon', profile.phone],
    ['E-posta', student.email],
  ].filter(Boolean);
  return (
    <section className="rounded-2xl border border-line p-4" data-testid="kimlik">
      <div className="flex flex-col items-center text-center">
        <Avatar userId={student._id} name={student.name} size="xl" alt={`${student.name} profil fotoğrafı`} />
        <h3 className="mt-2 text-lg font-extrabold leading-tight text-ink">{student.name}</h3>
        <p className="text-xs text-muted">Öğrenci</p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t border-line pt-3 lg:grid-cols-1">
        {facts.map(([name, value]) => (
          <div key={name} className="min-w-0">
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="break-words text-sm font-bold text-ink">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
