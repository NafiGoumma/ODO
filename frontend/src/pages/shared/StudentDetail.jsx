// Öğrenci dosyası: solda kimlik, danışman ve danışman geçmişi; sağda Bilgi Formu. Tek sayfadır; sunucu her role
// yalnızca görebileceği veriyi gönderir. Şu an yönetici kullanır.
import { useCallback, useEffect, useState } from 'react';
import FormPreview from '../../components/FormPreview';
import Icon from '../../components/icons';
import { useLocation, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Avatar, Spinner } from '../../components/ui';
import InfoFormView from '../../components/InfoFormView';
import { BackLink, Notice, State } from '../../components/design';
import { campusDate, campusTime } from '../advisor/campus';
import AdminMeetingDialog from '../../components/AdminMeetingDialog';

export const FORM_STATUS = { complete: 'Tamamlandı', incomplete: 'Eksik' };
const STEPS = { 1: 'Öğrenci Bilgisi', 2: 'Aile Bilgisi', 3: 'Barınma Bilgisi', 4: 'Maddi Durum', 5: 'Sosyal Durum', 6: 'Özel Durumlar', 7: 'Belge ve Onay' };
export const FormState = ({ status }) => <State icon={status === 'complete' ? 'checkCircle' : 'alert'} warn={status !== 'complete'}>{FORM_STATUS[status]}</State>;

// Eksik formda tamamlanmayan alanlar adım adım yazılır; cevaplar yalnızca sunucu gönderdiyse gösterilir
export function FormSection({ data }) {
  const { form, student, consent } = data;
  const steps = [...new Set(form.missing.map((m) => m.step))];
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <FormState status={form.status} />
        <span>{form.submittedAt ? `Gönderilme tarihi: ${campusDate(form.submittedAt)}` : form.started ? 'Taslak: henüz gönderilmedi' : 'Öğrenci formu doldurmaya başlamadı'}</span>
      </p>
      {form.status === 'incomplete' && (
        <Notice data-missing>
          {steps.length ? (
            <>
              <p className="font-bold">Tamamlanmayan alanlar</p>
              <ul className="mt-1 space-y-0.5">
                {steps.map((step) => <li key={step}><b>{STEPS[step]}:</b> {form.missing.filter((m) => m.step === step).map((m) => m.label).join(', ')}</li>)}
              </ul>
            </>
          ) : <p>Zorunlu alanlar doldurulmuş; form henüz gönderilmemiş.</p>}
        </Notice>
      )}
      {consent?.sharing === false && (
        <p className="rounded-2xl border border-line bg-soft p-3 text-sm text-body" data-no-consent><b className="text-ink">Form cevapları paylaşılmıyor.</b> Öğrenci, Bilgi Formu cevaplarının danışmanı ve bölüm başkanıyla paylaşılmasına açık rıza vermedi (KVKK); yalnızca form durumu gösterilir.</p>
      )}
      {consent?.sharing && consent.special === false && <p className="rounded-2xl bg-soft px-3 py-2 text-xs text-body" data-no-special>Öğrenci sağlık ve özel durum bilgileri için açık rıza vermedi; bu cevaplar gösterilmez.</p>}
      {form.answers && (
        <InfoFormView form={form.answers} account={{ name: student.name, studentNo: student.studentNo, department: student.department?.name, classYear: student.classYear }} />
      )}
    </div>
  );
}

export const useStudentFile = (id) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/admin/directory/${id}`).then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
};

// Adım 57: öğrencinin bütün görüşmeleri; tıklayınca görüşmenin tamamı
function MeetingsSection({ studentId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  useEffect(() => { api(`/admin/directory/${studentId}/meetings`).then((r) => setRows(r.meetings)).catch((e) => setError(e.message)); }, [studentId]);
  return (
    <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="gorusmeler" data-student-meetings>
      <h2 id="gorusmeler" className="mb-1 text-lg font-bold text-ink">Görüşmeler {rows && <span className="text-sm font-bold text-muted">({rows.length})</span>}</h2>
      <p className="mb-2 text-xs text-muted">Görüşmenin tamamını (konuşulanlar, kararlar, danışman notu) görmek için tıklayın. Açtığınız görüşmeler denetim kaydına yazılır.</p>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {!rows ? !error && <Spinner /> : !rows.length ? <p className="text-sm text-muted">Bu öğrenciyle henüz görüşme kaydı yok.</p> : (
        <ul className="divide-y divide-line">
          {rows.map((m) => (
            <li key={m._id}>
              <button type="button" className="flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-left hover:bg-soft" onClick={() => setOpen(m._id)} data-open-meeting>
                <span className="min-w-0"><b className="text-ink">{campusDate(m.at)}</b> <span className="text-muted">{campusTime(m.at)}</span> · <span className="text-body">{m.title || m.topic}</span></span>
                <span className="text-xs text-muted">{m.advisor} · {m.channel} · {m.status}{m.term ? ` · ${m.term}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <AdminMeetingDialog id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

const Info = ({ name, children }) => <div className="min-w-0"><dt className="text-xs text-muted">{name}</dt><dd className="break-words text-sm font-bold text-ink">{children}</dd></div>;

export default function StudentDetail() {
  const { id } = useParams();
  const { state } = useLocation(); // listeden gelinen süzgeç ve sayfa
  const { data, error, load } = useStudentFile(id);
  const s = data?.student;
  const [preview, setPreview] = useState(false);
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink to={`/admin/ogrenciler${state?.search || ''}`}>Tüm Öğrenciler</BackLink>
      <h1>Öğrenci Detayları</h1>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button>
        </div>
      )}
      {!data ? (!error && <Spinner />) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <section className="card p-5" aria-label="Öğrenci bilgileri">
              <div className="flex flex-col items-center gap-1 text-center">
                <Avatar userId={s._id} name={s.name} size="xl" />
                <h2 className="mt-1 text-lg font-extrabold text-ink">{s.name}</h2>
                <p className="text-sm tabular-nums text-muted">No: {s.studentNo || '—'}</p>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-line pt-3 lg:grid-cols-1">
                <Info name="Fakülte / Birim">{s.faculty || '—'}</Info>
                <Info name="Bölüm">{s.department?.name || '—'}</Info>
                <Info name="Sınıf">{s.classYear ? `${s.classYear}. Sınıf` : '—'}</Info>
                <Info name="E-posta">{s.email}</Info>
                <Info name="Kayıt Durumu">{data.statusLabel}</Info>
                <Info name="Danışman">{s.advisor ? s.advisor.name : <State icon="alert" warn>Danışman yok</State>}</Info>
              </dl>
            </section>

            {data.assignments.length > 0 && (
              <section className="card p-5" aria-labelledby="danisman-gecmisi">
                <h2 id="danisman-gecmisi" className="mb-1 text-lg font-bold text-ink">Danışman Geçmişi</h2>
                <ul className="divide-y divide-line">
                  {data.assignments.map((a) => (
                    <li key={a._id} className="py-2 text-sm">
                      <span className="block font-bold text-ink">{a.advisor}</span>
                      <span className="block text-muted">{campusDate(a.from)} – {a.to ? campusDate(a.to) : 'Devam ediyor'}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="bilgi-formu">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 id="bilgi-formu" className="text-lg font-bold text-ink">Bilgi Formu</h2>
              <button type="button" className="btn-primary btn-sm" onClick={() => setPreview(true)}><Icon name="pdf" size={16} /> Resmî Formu Görüntüle / Yazdır</button>
            </div>
            <FormSection data={data} />
          </section>
          <div className="min-w-0 lg:col-start-2"><MeetingsSection studentId={s._id} /></div>
        </div>
      )}
      {preview && s && <FormPreview base={`/admin/directory/${s._id}`} name={s.name} onClose={() => setPreview(false)} />}
    </div>
  );
}
