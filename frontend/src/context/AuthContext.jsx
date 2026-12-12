import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('btbms_user') || 'null'); } catch { return null; }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('btbms_token');
    if (!token) { setLoading(false); return; }
    api.get('/auth/me')
      .then((r) => { setUser(r.data.user); localStorage.setItem('btbms_user', JSON.stringify(r.data.user)); })
      .catch(() => { localStorage.removeItem('btbms_token'); localStorage.removeItem('btbms_user'); setUser(null); })
      .finally(() => setLoading(false));
  }, []);

  const persist = (data) => {
    localStorage.setItem('btbms_token', data.token);
    localStorage.setItem('btbms_user', JSON.stringify(data.user));
    setUser(data.user);
  };

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    persist(data);
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    persist(data);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('btbms_token');
    localStorage.removeItem('btbms_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const { data } = await api.get('/auth/me');
    setUser(data.user);
    localStorage.setItem('btbms_user', JSON.stringify(data.user));
    return data.user;
  };

  const value = useMemo(() => ({ user, loading, login, register, logout, refreshUser }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export const homeForRole = (role) =>
  role === 'admin' ? '/admin' : role === 'officer' ? '/officer' : '/app';
