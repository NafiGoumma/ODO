import { Navigate } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from '../context/AuthContext';
import { Spinner } from './ui';
import { ConsentGate } from './kvkk';

// Rol tabanlı istemci koruması (asıl yetkilendirme backend'de JWT ile yapılır).
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/giris" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  // KVKK kapısı (Faz 4): karar bekleyen metin varsa hiçbir sayfa açılmaz
  if (user.consentPending?.length) return <ConsentGate />;
  return children;
}
