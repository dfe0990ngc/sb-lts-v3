import { createContext, useContext, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { normRole } from '../lib/workflow';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
const roleKey = (u) => normRole(u?.role?.name);

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const meQ = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false, staleTime: 5 * 60_000 });
  const login = useMutation({ mutationFn: api.login, onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }) });
  const logout = useMutation({ mutationFn: api.logout, onSettled: () => { qc.clear(); qc.setQueryData(['me'], null); } });
  const value = useMemo(() => ({ user: meQ.data ?? null, role: roleKey(meQ.data), loading: meQ.isLoading, login, logout }), [meQ.data, meQ.isLoading, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
