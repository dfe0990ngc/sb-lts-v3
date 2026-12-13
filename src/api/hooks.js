import { useMutation, useQueries, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from './client';
import { useAuth } from '../auth/AuthContext';
import { POLL_MS } from '../config';

const pick = (r) => r.data;
export const useMeasures = (filter) => useQuery({ queryKey: ['measures', filter ?? {}], queryFn: () => api.items('lt_measures', { fields: 'id,reference_no,title,type,status,priority,date_filed,target_date,date_approved,date_signed,date_sp_transmitted,sp_review_due,date_posted,date_effective,author.id,author.full_name,author.user,author.avatar', filter, sort: '-date_filed', limit: -1 }), select: pick, placeholderData: keepPreviousData });
export const useMeasure = (id) => useQuery({ queryKey: ['measure', id], queryFn: () => api.item('lt_measures', id, { fields: '*,author.full_name,author.user,author.avatar' }), select: pick });
export const useHistory = (id) => useQuery({ queryKey: ['history', id], queryFn: () => api.items('lt_measure_history', { fields: '*,acted_by.first_name,acted_by.last_name', filter: { measure: { _eq: id } }, sort: 'acted_at', limit: -1 }), select: pick });
export const useDocuments = ({ measure, search, limit = -1, filter } = {}) => useQuery({
  queryKey: ['documents', measure ?? null, search ?? '', limit, filter ?? null],
  queryFn: () => api.items('lt_documents', { fields: 'id,title,doc_type,confidentiality,status,version_no,document_date,file,measure,session,committee,physical_location', filter: { ...(measure && { measure: { _eq: measure } }), ...filter }, search: search || undefined, limit }),
  select: pick, placeholderData: keepPreviousData });
export const useTasks = (enabled = true) => useQuery({ enabled, queryKey: ['tasks'], queryFn: () => api.items('lt_tasks', { filter: { status: { _eq: 'open' } }, limit: -1 }), select: pick });
export const useNotifications = () => {
  const { user } = useAuth();
  return useQuery({ enabled: !!user?.id, queryKey: ['notifications', user?.id], queryFn: () => api.notifications(user.id), select: pick, refetchInterval: POLL_MS, refetchIntervalInBackground: false, refetchOnWindowFocus: true });
};
export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: api.users, select: pick });
export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: api.roles, select: pick, staleTime: Infinity });

export function useAdvance() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.advanceMeasure, onSuccess: (_, v) => { ['measures', 'history', 'notifications', 'tasks'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); qc.invalidateQueries({ queryKey: ['measure', v.m.id] }); } });
}
export function useCreateMeasure() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({ mutationFn: (b) => api.createMeasure(b, user), onSuccess: () => { qc.invalidateQueries({ queryKey: ['measures'] }); qc.invalidateQueries({ queryKey: ['history'] }); } });
}
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.createUser, onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}
export function useMarkRead() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const queryKey = ['notifications', user?.id];
  return useMutation({
    mutationFn: api.markRead,
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData(queryKey);
      qc.setQueryData(queryKey, (current) => {
        if (!current) return current;
        if (Array.isArray(current)) return current.filter((notification) => notification.id !== id);
        if (Array.isArray(current.data)) {
          return { ...current, data: current.data.filter((notification) => notification.id !== id) };
        }
        return current;
      });
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey }),
  });
}
export const useAsk = () => useMutation({ mutationFn: api.ask, select: pick });
export function useUpdateMeasure(id) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (b) => api.update('lt_measures', id, b), onSuccess: () => { qc.invalidateQueries({ queryKey: ['measures'] }); qc.invalidateQueries({ queryKey: ['measure', id] }); qc.invalidateQueries({ queryKey: ['history', id] }); } });
}
export function useDeleteMeasure(id) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api.remove('lt_measures', id), onSuccess: () => qc.invalidateQueries({ queryKey: ['measures'] }) });
}
export const useChecks = (id) => useQueries({
  queries: ['lt_referrals', 'lt_measure_readings', 'lt_votes'].map((c) => ({ queryKey: ['crud', c, { measure: { _eq: id } }], queryFn: () => api.items(c, { filter: { measure: { _eq: id } }, limit: -1 }), select: pick })),
  combine: (rs) => ({ referrals: rs[0].data, readings: rs[1].data, votes: rs[2].data }),
});
export function useWatch(id, uid) {
  const qc = useQueryClient(); const key = ['watch', id, uid];
  const q = useQuery({ queryKey: key, queryFn: () => api.items('lt_watchlist', { filter: { measure: { _eq: id }, user: { _eq: uid } }, limit: 1 }), select: pick });
  const m = useMutation({ mutationFn: () => (q.data?.length ? api.remove('lt_watchlist', q.data[0].id) : api.create('lt_watchlist', { measure: id, user: uid })), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  return { watching: !!q.data?.length, toggle: m.mutate, pending: m.isPending };
}
export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, body }) => api.updateUser(id, body), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}
export const useMyMember = (uid) => useQuery({ queryKey: ['my-member', uid], staleTime: 5 * 60_000, queryFn: () => api.items('lt_members', { filter: { user: { _eq: uid } }, sort: 'sort_order', limit: 1 }), select: (r) => r.data[0] ?? null });

export function useMyCommitteeChairContext(uid) {
  const member = useMyMember(uid);
  const memberId = member.data?.id;
  const memberships = useQuery({
    queryKey: ['committee-chair-memberships', memberId],
    enabled: !!memberId,
    queryFn: () => api.items('lt_committee_members', {
      filter: { _and: [{ member: { _eq: memberId } }, { role: { _eq: 'chair' } }] },
      fields: 'committee.id,committee.name,role',
      limit: -1,
    }),
    select: (r) => r.data,
  });
  const directChair = useQuery({
    queryKey: ['committee-chair-direct', memberId],
    enabled: !!memberId,
    queryFn: () => api.items('lt_committees', {
      filter: { chair: { _eq: memberId } },
      fields: 'id,name,chair',
      limit: -1,
    }),
    select: (r) => r.data,
  });
  const committeeIds = [...new Set([
    ...(directChair.data || []).map((c) => c.id),
    ...(memberships.data || []).map((row) => row.committee?.id ?? row.committee).filter(Boolean),
  ])];
  const referrals = useQuery({
    queryKey: ['committee-chair-referrals', uid, committeeIds.join(',')],
    enabled: committeeIds.length > 0,
    queryFn: () => api.items('lt_referrals', {
      filter: {
        committee: { _in: committeeIds },
        status: { _in: ['open', 'overdue'] },
      },
      fields: '*,measure.id,measure.reference_no,measure.title,measure.status,committee.id,committee.name,report_document',
      limit: -1,
    }),
    select: (r) => r.data,
  });
  return { member: member.data, committeeIds, committeeNames: [...new Set([
    ...(directChair.data || []).map((c) => c.name),
    ...(memberships.data || []).map((row) => row.committee?.name).filter(Boolean),
  ])], referrals: referrals.data || [], isLoading: member.isLoading || memberships.isLoading || directChair.isLoading || referrals.isLoading };
}
