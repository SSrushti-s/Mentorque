import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On first mount, if a token is already stored, re-hydrate the session by
  // asking the backend "who am I" — this is what makes a page refresh not
  // log the user out.
  useEffect(() => {
    const token = localStorage.getItem('mentorque_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/api/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => localStorage.removeItem('mentorque_token'))
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const { token, user } = await api.post('/api/auth/login', { email, password });
    localStorage.setItem('mentorque_token', token);
    setUser(user);
    return user;
  }

  function logout() {
    localStorage.removeItem('mentorque_token');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
