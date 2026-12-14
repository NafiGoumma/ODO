import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      setLoading(false);
      return;
    }
    // Oturum yalnızca sunucu açıkça reddederse (401/403) silinir. Geçici hatalarda (429, ağ, 5xx)
    // kısa aralıklarla yeniden denenir; kullanıcı sebepsiz yere çıkış yapmış olmaz.
    for (let attempt = 0; ; attempt++) {
      try {
        const { user } = await api('/auth/me');
        setUser(user);
        break;
      } catch (e) {
        if (e.status === 401 || e.status === 403 || attempt >= 3) {
          if (e.status === 401 || e.status === 403) tokenStore.clear();
          setUser(null);
          break;
        }
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const onLogout = () => setUser(null);
    const onConsent = () => refresh();
    window.addEventListener('ods:logout', onLogout);
    window.addEventListener('ods:consent', onConsent);
    return () => {
      window.removeEventListener('ods:logout', onLogout);
      window.removeEventListener('ods:consent', onConsent);
    };
  }, [refresh]);

  // role: giriş sayfasında seçilen kullanıcı türü. Yetki vermez; sunucu hesabın rolüyle karşılaştırır.
  const login = async (email, password, role) => {
    const { token } = await api('/auth/login', { method: 'POST', body: { email, password, role } });
    tokenStore.set(token);
    const { user } = await api('/auth/me');
    setUser(user);
    return user;
  };

  // Bölüm başkanı: Danışman Paneli ↔ Yönetici Paneli (şifre sorulmaz; yetki sunucuda denetlenir)
  const switchRole = async (as) => {
    const { token } = await api('/auth/switch-role', { method: 'POST', body: { as } });
    tokenStore.set(token);
    const { user: next } = await api('/auth/me');
    setUser(next);
    return next;
  };

  const logout = () => {
    tokenStore.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh, switchRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

export const HOME_BY_ROLE = {
  admin: '/admin',
  danisman: '/danisman',
  ogrenci: '/ogrenci',
};

export const ROLE_LABEL = {
  admin: 'Yönetici',
  danisman: 'Danışman',
  ogrenci: 'Öğrenci',
};
