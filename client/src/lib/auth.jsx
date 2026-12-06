import { createContext, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, tokenStore } from './api';
import i18n from './i18n';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => api.get('/meta'), staleTime: Infinity });
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => (tokenStore.get() ? (await api.get('/auth/me')).user : null),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    const onLogout = () => qc.setQueryData(['me'], null);
    window.addEventListener('ftb:logout', onLogout);
    return () => window.removeEventListener('ftb:logout', onLogout);
  }, [qc]);

  const login = (token, user) => {
    tokenStore.set(token);
    qc.setQueryData(['me'], user);
  };
  const logout = () => {
    tokenStore.set(null);
    // Update the live 'me' query in place. qc.clear() would detach it from AuthProvider,
    // which then keeps showing the old user until a page refresh.
    qc.setQueryData(['me'], null);
    qc.removeQueries({ predicate: (q) => !['me', 'meta'].includes(q.queryKey[0]) });
  };
  const setUser = (u) => qc.setQueryData(['me'], u);

  return (
    <AuthCtx.Provider value={{ user: me.data ?? null, loading: me.isLoading || meta.isLoading, meta: meta.data, login, logout, setUser }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);

export function useCrops() {
  const { meta } = useAuth();
  const crops = meta?.crops || [];
  const byKey = Object.fromEntries(crops.map((c) => [c.key, c]));
  return {
    crops,
    byKey,
    name: (k) => (byKey[k] ? (i18n.language === 'hi' ? byKey[k].hi : byKey[k].en) : k),
    emoji: (k) => byKey[k]?.emoji || '🌱',
  };
}
