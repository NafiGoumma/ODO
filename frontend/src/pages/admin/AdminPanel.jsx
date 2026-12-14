import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from '../../components/ui';
import Home from './Home';

// Sayfa bazlı kod bölme (P9): her bölüm ilk açıldığında yüklenir
const Operations = lazy(() => import('./Operations'));
const AllStudents = lazy(() => import('./AllStudents'));
const StudentDetail = lazy(() => import('../shared/StudentDetail'));
const Advisors = lazy(() => import('./Advisors'));
const AdvisorDetail = lazy(() => import('./AdvisorDetail'));
const University = lazy(() => import('./University'));
const Reports = lazy(() => import('./Reports'));
const Settings = lazy(() => import('./Settings'));
const OfficeHours = lazy(() => import('./OfficeHours'));
const Mail = lazy(() => import('../shared/Mail'));
const DocumentCategories = lazy(() => import('./DocumentCategories'));
const Terms = lazy(() => import('./Terms'));
const TermArchive = lazy(() => import('./TermArchive'));
const Graduates = lazy(() => import('./Graduates'));

export default function AdminPanel() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route index element={<Home />} />
        <Route path="ogrenciler" element={<AllStudents />} />
        <Route path="ogrenciler/:id" element={<StudentDetail />} />
        <Route path="mezunlar" element={<Graduates />} />
        <Route path="danismanlar" element={<Advisors />} />
        <Route path="danismanlar/:id" element={<AdvisorDetail />} />
        <Route path="gorusme-saatleri" element={<OfficeHours />} />
        <Route path="e-posta" element={<Mail head />} />
        <Route path="belge-kategorileri" element={<DocumentCategories />} />
        <Route path="donemler" element={<Terms />} />
        <Route path="donemler/:id" element={<TermArchive />} />
        <Route path="universite" element={<University />} />
        <Route path="raporlar" element={<Reports />} />
        <Route path="ayarlar" element={<Settings />} />
        <Route path="denetim" element={<Operations />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Suspense>
  );
}
