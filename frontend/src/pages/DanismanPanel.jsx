import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from '../api/client';
import { Alert, Modal, ProfileDetails, Spinner } from '../components/ui';
import StudentIdentity from '../components/identity/StudentIdentity';
import ProfileChanges from '../components/ProfileChanges';
import InfoFormView from '../components/InfoFormView';
import { State } from '../components/design';
import { fetchFile } from './advisor/files';
import { AcademicPanel, AssignmentHistory, StudentMeetings } from './advisor/AdvisorWorkspace';
import AdvisorHome from './advisor/Home';
import MyStudents from './advisor/MyStudents';
import Meetings from './advisor/Meetings';
import MeetingDetail from './advisor/MeetingDetail';
import MeetingRequestDetail from './advisor/MeetingRequestDetail';
import Scholarship from './advisor/Scholarship';
import Reports from './advisor/Reports';
import OfficeHours from './advisor/OfficeHours';
import Mail from './shared/Mail';
import AdvisorDocuments from './advisor/AdvisorDocuments';

// Danışmanın öğrenci penceresi: kimlik, bilgi formu, değişiklik geçmişi, akademik durum ve görüşmeler.
// ("Öğrenci Detayları" sayfası tanımlanana kadar sade tutulur.)
export function StudentModal({ studentId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api(`/danisman/students/${studentId}`).then(setData).catch((e) => setError(e.message));
  }, [studentId]);
  useEffect(load, [load]);

  const s = data?.student;
  const form = data?.profile?.form;
  return (
    <Modal title={s?.name || 'Öğrenci'} subtitle={s?.email || ''} onClose={onClose} size="xl"
      footer={<button type="button" className="btn-ghost" onClick={onClose}>Kapat</button>}>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {!data ? !error && <Spinner /> : (
        // Solda kimlik ve görüşmeler, sağda form bölümleri
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <StudentIdentity student={data.student} profile={data.profile} academic={data.academic} />
            <StudentMeetings studentId={studentId} />
          </div>
          <div className="min-w-0 space-y-4">
            {form ? (
              <section aria-label="Öğrenci Bilgi Formu">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-ink">Öğrenci Bilgi Formu</h3>
                  <span data-form-state><State icon={form.submittedAt ? 'checkCircle' : 'edit'}>{form.submittedAt ? 'Gönderildi' : 'Taslak'}</State></span>
                </div>
                <InfoFormView form={form} account={{ name: s.name, studentNo: s.studentNo, department: s.department?.name, classYear: s.classYear }} documents={data.documents}
                  onOpenDocument={async (doc) => { try { const { blob } = await fetchFile(`/danisman/students/${studentId}/documents/${doc._id}`); window.open(URL.createObjectURL(blob), '_blank', 'noopener'); } catch (e) { setError(e.message); } }} />
              </section>
            ) : data.consent?.sharing === false ? (
              <section className="rounded-2xl border border-line bg-soft p-4 text-sm text-body" data-no-consent>
                <p className="font-bold text-ink">Öğrenci Bilgi Formu paylaşılmıyor</p>
                <p className="mt-1">Öğrenci, Bilgi Formu cevaplarının ve belgelerinin danışmanıyla paylaşılmasına açık rıza vermedi (KVKK). Yalnızca üniversite sisteminden gelen bilgiler gösterilir.</p>
              </section>
            ) : <ProfileDetails profile={data.profile} />}
            {data.consent?.sharing && data.consent.special === false && <p className="rounded-2xl bg-soft px-3 py-2 text-xs text-body" data-no-special>Öğrenci sağlık ve özel durum bilgileri için açık rıza vermedi; bu cevaplar gösterilmez.</p>}
            <ProfileChanges changes={data.changes} />
            <AcademicPanel academic={data.academic} />
            <AssignmentHistory assignments={data.assignments} />
          </div>
        </div>
      )}
    </Modal>
  );
}

const renderStudent = (id, close) => <StudentModal studentId={id} onClose={close} />;

export default function DanismanPanel() {
  return (
    <Routes>
      <Route index element={<AdvisorHome />} />
      <Route path="ogrenciler" element={<MyStudents renderStudent={renderStudent} />} />
      <Route path="gorusmeler" element={<Meetings />} />
      <Route path="gorusmeler/:id" element={<MeetingDetail renderStudent={renderStudent} />} />
      <Route path="gorusme-talepleri/:id" element={<MeetingRequestDetail renderStudent={renderStudent} />} />
      <Route path="burs" element={<Scholarship />} />
      <Route path="raporlar" element={<Reports />} />
      <Route path="gorusme-saatlerim" element={<OfficeHours />} />
      <Route path="e-posta" element={<Mail />} />
      <Route path="belgeler" element={<AdvisorDocuments />} />
      <Route path="*" element={<Navigate to="/danisman" replace />} />
    </Routes>
  );
}
