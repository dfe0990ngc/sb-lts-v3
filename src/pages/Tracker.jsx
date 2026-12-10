import { memo, useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAdvance, useCreateMeasure, useMyMember } from '../api/hooks';
import { Card, Dialog, ErrorMsg, Loading, PageHeading, StatusBadge, fmt } from '../components/ui';
import Pagination from '../components/Pagination';
import RelSelect from '../components/RelSelect';
import { useDebounced } from '../lib/hooks';
import { DOC } from '../lib/resources';
import { PATH, STATUS, isMember, isStaff } from '../lib/workflow';

const FIELDS = '*,author.full_name,author.user';
const columns = [
  { accessorKey: 'reference_no', header: 'Ref #', cell: ({ row }) => <Link to={`/measures/${row.original.id}`}>{row.original.reference_no}</Link> },
  { accessorKey: 'title', header: 'Title' }, { accessorKey: 'type', header: 'Type' },
  { id: 'author', header: 'Author', enableSorting: false, accessorFn: (r) => r.author?.full_name ?? '' },
  { accessorKey: 'status', header: 'Status', cell: ({ getValue }) => <StatusBadge code={getValue()} /> },
  { accessorKey: 'date_filed', header: 'Filed', cell: ({ getValue }) => fmt(getValue()) },
];
const Table = memo(function Table({ data, sorting, onSorting }) {
  const table = useReactTable({ data, columns, state: { sorting }, onSortingChange: onSorting, manualSorting: true, getCoreRowModel: getCoreRowModel() });
  return (
    <div className="scroll"><table className="stack">
      <thead>{table.getHeaderGroups().map((g) => <tr key={g.id}>{g.headers.map((h) => (
        <th key={h.id} aria-sort={{ asc: 'ascending', desc: 'descending' }[h.column.getIsSorted()] || 'none'}>{h.column.getCanSort() ? <button className="link" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header, h.getContext())}{{ asc: ' ▲', desc: ' ▼' }[h.column.getIsSorted()] || ''}</button> : flexRender(h.column.columnDef.header, h.getContext())}</th>))}</tr>)}</thead>
      <tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>{r.getVisibleCells().map((c) => <td key={c.id} data-label={c.column.columnDef.header}>{flexRender(c.column.columnDef.cell ?? ((x) => x.getValue()), c.getContext())}</td>)}</tr>)}</tbody>
    </table>{!table.getRowModel().rows.length && <p className="muted pad">No measures match.</p>}</div>
  );
});
const Board = memo(function Board({ data }) {
  const cols = useMemo(() => PATH.ordinance.slice(0, -1).map((s) => [s, data.filter((m) => m.status === s)]), [data]);
  return <div className="board">{cols.map(([s, items]) => <section key={s} aria-label={STATUS[s][0]}><h3>{STATUS[s][0]} <small>{items.length}</small></h3>
    {items.map((m) => <Link key={m.id} className="kcard" to={`/measures/${m.id}`}><b>{m.reference_no}</b><span>{m.title}</span></Link>)}</section>)}</div>;
});

const blank = { type: 'ordinance', title: '', summary: '', priority: 'normal', author: '', file: null };
// Members author under their own lt_members profile; staff choose the author. "Submit" files it (Draft → Filed) right away.
function NewProposal({ open, onClose }) {
  const { user, role } = useAuth(); const nav = useNavigate(); const qc = useQueryClient();
  const staff = isStaff(role); const create = useCreateMeasure(); const advance = useAdvance(); const me = useMyMember(user.id);
  const [f, setF] = useState(blank); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const author = staff ? f.author : me.data?.id; const noProfile = !staff && me.isSuccess && !me.data;
  const go = async (e) => {
    e.preventDefault(); const submit = e.nativeEvent.submitter?.value === 'submit'; setErr(null); setBusy(true);
    try {
      const res = await create.mutateAsync({ type: f.type, title: f.title, summary: f.summary || null, priority: f.priority, author });
      if (f.file) {
        const b = { title: `Draft: ${f.title}`, doc_type: 'draft', measure: res.data.id, status: 'draft', ...(await DOC.onFile(f.file)) };
        b.file = (await api.upload(f.file)).data.id; await api.create('lt_documents', await DOC.beforeSave(b, null, user));
      }
      if (submit) await advance.mutateAsync({ m: { ...res.data, author: { user: staff ? null : user.id } }, to: 'filed', user });
      ['documents', 'measures'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setF(blank); onClose(); nav(`/measures/${res.data.id}`);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="New proposal">
      <form onSubmit={go} className="form">
        {noProfile && <p role="alert" className="err span2">Your account is not linked to a Member profile yet. Ask the Administrator or Secretariat to link it (Members → User account).</p>}
        {staff && <label>Author *<RelSelect collection="lt_members" labelField="full_name" required value={f.author} onChange={(v) => setF({ ...f, author: v })} /></label>}
        <label>Type<select value={f.type} onChange={set('type')}><option value="ordinance">Ordinance</option><option value="resolution">Resolution</option></select></label>
        <label className="span2">Title *<input required maxLength={250} value={f.title} onChange={set('title')} /></label>
        <label className="span2">Summary<textarea rows={3} value={f.summary} onChange={set('summary')} /></label>
        <label>Priority<select value={f.priority} onChange={set('priority')}><option>normal</option><option>high</option><option>urgent</option></select></label>
        <label>Draft document (PDF, optional)<input type="file" accept="application/pdf" onChange={(e) => setF({ ...f, file: e.target.files[0] })} /></label>
        <ErrorMsg error={err} />
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button value="draft" className="btn ghost" disabled={busy || noProfile || !author}>Save as draft</button><button value="submit" className="btn" disabled={busy || noProfile || !author}>{busy ? 'Saving…' : 'Submit to Secretariat'}</button></div>
      </form>
    </Dialog>
  );
}

export default function Tracker({ type }) {
  const { user, role } = useAuth(); const [sp] = useSearchParams(); const me = useMyMember(user.id);
  const [view, setView] = useState('table'); const [search, setSearch] = useState(sp.get('q') || ''); const dq = useDebounced(search, 300);
  const [status, setStatus] = useState(''); const [mine, setMine] = useState(false); const [page, setPage] = useState(1); const [size, setSize] = useState(25); const [sorting, setSorting] = useState([]);
  const [adding, setAdding] = useState(sp.get('new') === '1'); const close = useCallback(() => setAdding(false), []);
  const filter = useMemo(() => ({ ...(type && { type: { _eq: type } }), ...(status && { status: { _eq: status } }), ...(mine && me.data && { author: { _eq: me.data.id } }) }), [type, status, mine, me.data]);
  const sort = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-date_filed';
  const list = useQuery({ queryKey: ['measures', 'page', filter, dq, page, size, sort], enabled: view === 'table', placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_measures', { fields: FIELDS, filter, search: dq || undefined, sort, limit: size, page, meta: 'filter_count' }), select: (r) => ({ rows: r.data, total: r.meta?.filter_count ?? r.data.length }) });
  const board = useQuery({ queryKey: ['measures', 'board', filter, dq], enabled: view === 'board', queryFn: () => api.items('lt_measures', { fields: FIELDS, filter, search: dq || undefined, limit: 300 }), select: (r) => r.data });
  const canAdd = isStaff(role) || isMember(role); const title = type ? `${type[0].toUpperCase()}${type.slice(1)}s` : 'Legislative tracker';
  const reset = (fn) => (v) => { fn(v); setPage(1); };
  return (
    <>
      <PageHeading eyebrow={['Workspace', title]} title={title} desc="One record per measure. Open one to see exactly what happens next and who does it.">
        {canAdd && <button className="btn" onClick={() => setAdding(true)}><Plus size={16} /> New proposal</button>}</PageHeading>
      <div className="filter-bar"><div className="row">
        <input type="search" aria-label="Search measures" placeholder="Search title, ref, summary…" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
        <select aria-label="Filter by status" value={status} onChange={(e) => reset(setStatus)(e.target.value)}><option value="">All statuses</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        {isMember(role) && <label className="check"><input type="checkbox" checked={mine} onChange={(e) => reset(setMine)(e.target.checked)} /> Mine only</label>}
        <div role="group" aria-label="View"><button className={`btn ghost ${view === 'table' ? 'on' : ''}`} aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button><button className={`btn ghost ${view === 'board' ? 'on' : ''}`} aria-pressed={view === 'board'} onClick={() => setView('board')}>Board</button></div>
      </div></div>
      <Card>
        <ErrorMsg error={list.error || board.error} />
        {view === 'table' ? (list.isLoading ? <Loading /> : <><Table data={list.data?.rows ?? []} sorting={sorting} onSorting={(u) => { setSorting(u); setPage(1); }} />
          <Pagination page={page} size={size} total={list.data?.total ?? 0} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} /></>)
          : board.isLoading ? <Loading /> : <><Board data={board.data ?? []} />{(board.data?.length ?? 0) >= 300 && <p className="muted small">Showing the first 300 measures. Narrow the filters to see others.</p>}</>}
      </Card>
      {canAdd && <NewProposal open={adding} onClose={close} />}
    </>
  );
}
