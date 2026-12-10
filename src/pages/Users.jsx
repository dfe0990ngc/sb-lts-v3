import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useCreateUser, useRoles, useUpdateUser, useUsers } from '../api/hooks';
import { Card, Dialog, ErrorMsg, Loading, PageHeading } from '../components/ui';
import { api } from '../api/client';
import { normRole } from '../lib/workflow';
import Pagination from '../components/Pagination';

const empty = { first_name: '', last_name: '', email: '', password: '', role: '', profile: true };
const TONE = { administrator: '', secretariat: 'blue', presiding_officer: '', member: 'slate', committee_chair: 'slate', auditor: 'blue', visitor: 'slate' };
export default function Users() {
  const { user: me } = useAuth();
  const { data: users = [], isLoading } = useUsers(); const { data: roles = [] } = useRoles(); const create = useCreateUser(); const update = useUpdateUser();
  const [f, setF] = useState(empty); const [adding, setAdding] = useState(false); const [ed, setEd] = useState(null); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [size, setSize] = useState(10);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const rk = normRole(roles.find((r) => r.id === f.role)?.name); const needsProfile = ['member', 'committee_chair', 'presiding_officer'].includes(rk);
  const filtered = useMemo(() => users.filter((u) => `${u.first_name} ${u.last_name} ${u.email} ${u.role?.name}`.toLowerCase().includes(q.toLowerCase())), [users, q]);
  const shown = filtered.slice((page - 1) * size, page * size);
  const submit = (e) => {
    e.preventDefault(); const { profile, ...body } = f;
    create.mutate(body, { onSuccess: async (res) => { // SB Members need an lt_members row linked to their login to author measures
      if (profile && needsProfile) await api.create('lt_members', { user: res.data.id, full_name: `${f.first_name} ${f.last_name}`, email: f.email, position: rk === 'presiding_officer' ? 'vice_mayor' : 'member', status: 'active' }).catch(() => {});
      setF(empty); setAdding(false); } });
  };
  const saveEdit = (e) => { e.preventDefault(); const { id, password, ...rest } = ed; update.mutate({ id, body: { ...rest, ...(password ? { password } : {}) } }, { onSuccess: () => setEd(null) }); };
  return (
    <>
      <PageHeading eyebrow={['Administration', 'Users']} title="Users and roles" desc="Create logins, assign a role, and disable access without deleting history."><button className="btn" onClick={() => setAdding(true)}><Plus size={16} /> New user</button></PageHeading>
      <Card>
        <div className="filter-bar"><label className="top-search" style={{ width: '100%', maxWidth: 360 }}><Search size={15} /><input type="search" aria-label="Search users" placeholder="Search name, email or role…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label></div>
        {isLoading ? <Loading /> : shown.map((u) => (
          <div className="user-row" key={u.id}>
            <span className="avatar">{`${u.first_name?.[0] || ''}${u.last_name?.[0] || ''}`.toUpperCase()}</span>
            <div className="user-main"><strong>{u.first_name} {u.last_name}</strong><span>{u.email}</span></div>
            <span className={`tag ${TONE[normRole(u.role?.name)] || ''}`}>{u.role?.name}</span><span className={`tag ${u.status === 'active' ? '' : 'slate'}`}>{u.status}</span>
            <span className="row" style={{ margin: 0 }}><button className="btn ghost sm" onClick={() => setEd({ id: u.id, first_name: u.first_name, last_name: u.last_name, role: u.role?.id || '', password: '' })}>Edit</button>
              <button className="btn ghost sm" disabled={u.id === me.id || update.isPending} onClick={() => update.mutate({ id: u.id, body: { status: u.status === 'active' ? 'suspended' : 'active' } })}>{u.status === 'active' ? 'Disable' : 'Enable'}</button></span>
          </div>))}
        {!isLoading && !shown.length && <p className="muted pad">No users match.</p>}<Pagination page={page} size={size} total={filtered.length} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} /><ErrorMsg error={update.error} />
      </Card>
      <Dialog open={adding} onClose={() => setAdding(false)} title="New user">
        <form className="form" onSubmit={submit}>
          <label>First name *<input required value={f.first_name} onChange={set('first_name')} /></label><label>Last name *<input required value={f.last_name} onChange={set('last_name')} /></label>
          <label>Email *<input type="email" required value={f.email} onChange={set('email')} /></label>
          <label>Temporary password * (min 10 characters)<input type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={set('password')} /></label>
          <label>Role *<select required value={f.role} onChange={set('role')}><option value="">Select…</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {needsProfile && <label className="check"><input type="checkbox" checked={f.profile} onChange={(e) => setF({ ...f, profile: e.target.checked })} /> Create SB member profile (required to author measures)</label>}
          <ErrorMsg error={create.error} />
          <div className="row end"><button type="button" className="btn ghost" onClick={() => setAdding(false)}>Cancel</button><button className="btn" disabled={create.isPending}>Create user</button></div>
        </form>
      </Dialog>
      <Dialog open={!!ed} onClose={() => setEd(null)} title="Edit user">
        {ed && <form className="form" onSubmit={saveEdit}>
          <label>First name<input required value={ed.first_name} onChange={(e) => setEd({ ...ed, first_name: e.target.value })} /></label><label>Last name<input required value={ed.last_name} onChange={(e) => setEd({ ...ed, last_name: e.target.value })} /></label>
          <label>Role<select required value={ed.role} onChange={(e) => setEd({ ...ed, role: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <label>New password (optional, min 10)<input type="password" minLength={10} autoComplete="new-password" value={ed.password} onChange={(e) => setEd({ ...ed, password: e.target.value })} /></label>
          <ErrorMsg error={update.error} />
          <div className="row end"><button type="button" className="btn ghost" onClick={() => setEd(null)}>Cancel</button><button className="btn" disabled={update.isPending}>Save</button></div>
        </form>}
      </Dialog>
    </>
  );
}
