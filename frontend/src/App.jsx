import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import LoginPage from './pages/LoginPage';
import { KvkkPage, PublicNotice } from './components/kvkk';

// Rol bazlı kod bölme (P9): her kullanıcı yalnızca kendi rolünün ekranlarını indirir
const AdminPanel = lazy(() => import('./pages/admin/AdminPanel'));
const DanismanPanel = lazy(() => import('./pages/DanismanPanel'));
const StudentInfoForm = lazy(() => import('./pages/student/InfoForm'));
const StudentMeetings = lazy(() => import('./pages/student/Meetings'));
const StudentDocuments = lazy(() => import('./pages/student/StudentDocuments'));
const StudentHome = lazy(() => import('./pages/student/Home'));
const StudentAppointments = lazy(() => import('./pages/student/Appointments'));

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/giris'} replace />;
}

const page = (roles, el) => <ProtectedRoute roles={roles}><Suspense fallback={<Spinner />}>{el}</Suspense></ProtectedRoute>;

export default function App() {
  return (
    <Routes>
      <Route path="/giris" element={<LoginPage />} />
      <Route path="/kvkk-aydinlatma" element={<PublicNotice />} />
      <Route element={<Layout />}>
        <Route path="/admin/*" element={page(['admin'], <AdminPanel />)} />
        <Route path="/danisman/*" element={page(['danisman'], <DanismanPanel />)} />
        <Route path="/ogrenci" element={page(['ogrenci'], <StudentHome />)} />
        <Route path="/ogrenci/bilgi-formu" element={page(['ogrenci'], <StudentInfoForm />)} />
        <Route path="/ogrenci/randevularim" element={page(['ogrenci'], <StudentAppointments />)} />
        <Route path="/ogrenci/gorusmeler" element={page(['ogrenci'], <StudentMeetings />)} />
        <Route path="/ogrenci/belgelerim" element={page(['ogrenci'], <StudentDocuments />)} />
        <Route path="/kvkk" element={page(['admin', 'danisman', 'ogrenci'], <KvkkPage />)} />
      </Route>
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
