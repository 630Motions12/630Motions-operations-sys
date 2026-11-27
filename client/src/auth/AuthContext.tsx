import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onAuthExpired, refreshSession, setAccessToken } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import type { AuthUser } from '../lib/types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAdmin: boolean;
  isManager: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateAccountEmail: (email: string) => Promise<AuthUser>;
  updateAccountPhoto: (photoData: string | null) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    refreshSession()
      .then((session) => {
        if (!active) return;
        if (session) {
          setAccessToken(session.accessToken);
          setUser(session.user);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () =>
      onAuthExpired(() => {
        setAccessToken(null);
        setUser(null);
        queryClient.clear();
      }),
    [],
  );

  const login = useCallback(async (identifier: string, password: string) => {
    const response = await api.login(identifier, password);
    setAccessToken(response.data.accessToken);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
      queryClient.clear();
    }
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const response = await api.changePassword(currentPassword, newPassword);
    setAccessToken(response.data.accessToken);
    setUser(response.data.user);
  }, []);

  const updateAccountEmail = useCallback(async (email: string) => {
    const response = await api.patch<{ user: AuthUser }>('/auth/me', { email });
    if (!response.data?.user) throw new Error('The account could not be updated.');
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const updateAccountPhoto = useCallback(async (photoData: string | null) => {
    const response = await api.patch<{ user: AuthUser }>('/auth/me', { photoData });
    if (!response.data?.user) throw new Error('The account could not be updated.');
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAdmin: user?.role === 'admin',
      isManager: user?.role === 'admin' || user?.role === 'manager',
      login,
      logout,
      changePassword,
      updateAccountEmail,
      updateAccountPhoto,
    }),
    [user, loading, login, logout, changePassword, updateAccountEmail, updateAccountPhoto],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
