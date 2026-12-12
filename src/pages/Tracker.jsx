import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAdvance, useCreateMeasure, useMyMember } from '../api/hooks';
import { Card, Dialog, ErrorMsg, Loading, MemberAvatar, PageHeading, StatusBadge, fmt } from '../components/ui';
import Pagination from '../components/Pagination';
import RelSelect from '../components/RelSelect';
import { useDebounced } from '../lib/hooks';
import { DOC } from '../lib/resources';
import { buildDirectusSearchFilter } from '../lib/search';
import { PATH, STATUS, isMember, isStaff } from '../lib/workflow';

const TABLE_FIELDS = 'id,reference_no,title,type,status,priority,date_filed,target_date,author.id,author.full_name,author.avatar,author.user';
const BOARD_FIELDS = 'id,reference_no,title,type,status,priority,date_filed';
const MEASURE_SEARCH_FIELDS = ['reference_no', 'title', 'summary', 'type', 'status', 'priority', 'author.full_name', 'sp_resolution_no', 'sp_action'];
const CUR_YEAR = new Date().getFullYear();
const YEARS = [CUR_YEAR, CUR_YEAR - 1, CUR_YEAR - 2, CUR_YEAR - 3, CUR_YEAR - 4];

const columns = [
  { accessorKey: 'reference_no', header: 'Ref #', cell: ({ row }) => <Link to={`/measures/${row.original.id}`}>{row.original.reference_no || '—'}</Link> },
  {
    accessorKey: 'title',
    header: 'Title',
    cell: ({ row }) => (
      <Link to={`/measures/${row.original.id}`} style={{ color: 'var(--ink)', fontWeight: 550 }}>
        {row.original.title || '—'}
      </Link>
    ),
  },
  { accessorKey: 'type', header: 'Type', cell: ({ getValue }) => (getValue() ? <span className={`type-label ${getValue()}`}>{getValue()}</span> : '—') },
  {
    id: 'author',
    header: 'Author',
    enableSorting: false,
    accessorFn: (r) => (typeof r.author === 'object' ? r.author?.full_name : '') ?? '',
    cell: ({ row }) => {
      const a = row.original.author;
      return a && typeof a === 'object' && a.full_name ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <MemberAvatar member={a} size="sm" />
          <span>{a.full_name}</span>
        </span>
      ) : '—';
    },
  },
  { accessorKey: 'status', header: 'Status', cell: ({ getValue }) => (getValue() ? <StatusBadge code={getValue()} /> : '—') },
  { accessorKey: 'date_filed', header: 'Filed', cell: ({ getValue }) => fmt(getValue()) },
];

const Table = memo(function Table({ data, sorting, onSorting }) {
  const table = useReactTable({ data, columns, state: { sorting }, onSortingChange: onSorting, manualSorting: true, getCoreRowModel: getCoreRowModel() });
  return (
    <div className="scroll">
      <table className="stack">
        <thead>
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h) => (
                <th key={h.id} aria-sort={{ asc: 'ascending', desc: 'descending' }[h.column.getIsSorted()] || 'none'}>
                  {h.column.getCanSort() ? (
                    <button className="link" onClick={h.column.getToggleSortingHandler()}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {{ asc: ' ▲', desc: ' ▼' }[h.column.getIsSorted()] || ''}
                    </button>
                  ) : flexRender(h.column.columnDef.header, h.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id}>
              {r.getVisibleCells().map((c) => (
                <td key={c.id} data-label={c.column.columnDef.header}>
                  {flexRender(c.column.columnDef.cell ?? ((x) => x.getValue()), c.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!table.getRowModel().rows.length && <p className="muted pad">No measures match.</p>}
    </div>
  );
});

const Board = memo(function Board({ data }) {
  const cols = useMemo(() => PATH.ordinance.slice(0, -1).map((s) => [s, data.filter((m) => m.status === s)]), [data]);
  return (
    <div className="board">
      {cols.map(([s, items]) => (
        <section key={s} aria-label={STATUS[s][0]}>
          <h3>{STATUS[s][0]} <small>{items.length}</small></h3>
          {items.map((m) => (
            <Link key={m.id} className="kcard" to={`/measures/${m.id}`}>
              <b>{m.reference_no}{m.priority && m.priority !== 'normal' ? ` · ${m.priority.toUpperCase()}` : ''}</b>
              <span>{m.title}</span>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
});

const blankFor = (type = 'ordinance') => ({ type, reference_no: '', title: '', summary: '', priority: 'normal', author: '', file: null, submitNow: true });

// Members author under their own lt_members profile; staff choose the author.
function NewProposal({ open, onClose, defaultType = 'ordinance' }) {
  const { user, role } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const staff = isStaff(role);
  const create = useCreateMeasure();
  const advance = useAdvance();
  const me = useMyMember(user.id);
  const [f, setF] = useState(() => blankFor(defaultType));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const author = staff ? f.author : me.data?.id;
  const noProfile = !staff && me.isSuccess && !me.data;

  const go = async (e) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const res = await create.mutateAsync({ type: f.type, reference_no: f.reference_no.trim() || null, title: f.title, summary: f.summary || null, priority: f.priority, author });
      if (f.file) {
        const b = { title: `Draft: ${f.title}`, doc_type: 'draft', measure: res.data.id, status: 'draft', ...(await DOC.onFile(f.file)) };
        b.file = (await api.upload(f.file)).data.id;
        const docRes = await api.create('lt_documents', await DOC.beforeSave(b, null, user));
        await DOC.afterSave?.(docRes?.data ?? b, { id: null, body: b, old: null, user });
      }
      if (f.submitNow) {
        await advance.mutateAsync({ m: { ...res.data, author: { user: staff ? null : user.id } }, to: 'filed', user });
      }
      ['documents', 'measures'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setF(blankFor(defaultType));
      onClose();
      nav(`/measures/${res.data.id}`);
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={defaultType === 'resolution' ? 'New resolution proposal' : defaultType === 'ordinance' ? 'New ordinance proposal' : 'New legislative proposal'}
      subtitle={defaultType === 'resolution'
        ? 'Create a resolution and optionally attach its draft PDF.'
        : defaultType === 'ordinance'
          ? 'Create an ordinance and optionally attach its draft PDF.'
          : 'Create a municipal ordinance or resolution and optionally attach its draft PDF.'}
    >
      <form onSubmit={go} className="form-grid">
        {noProfile && (
          <p role="alert" className="err">
            Your account is not linked to a Member profile yet. Ask the Administrator or Secretariat to link it under Members.
          </p>
        )}
        <label>
          Measure type *
          <select value={f.type} onChange={set('type')}>
            <option value="ordinance">Ordinance</option>
            <option value="resolution">Resolution</option>
          </select>
        </label>
        <label>
          {f.type === 'resolution' ? 'Resolution number (optional)' : 'Ordinance number (optional)'}
          <input
            value={f.reference_no}
            onChange={set('reference_no')}
            placeholder={f.type === 'resolution' ? 'RES. No. 2026-01' : 'ORD. NO. 2026-01'}
          />
          {/* <span className="field-hint">Leave blank to generate the next number automatically.</span> */}
        </label>
        <label>
          Priority
          <select value={f.priority} onChange={set('priority')}>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        {staff && (
          <label>
            Primary author / sponsor *
            <RelSelect collection="lt_members" labelField="full_name" required value={f.author} onChange={(v) => setF({ ...f, author: v })} />
          </label>
        )}
        <label className="span2">
          Measure title *
          <input
            required
            maxLength={250}
            placeholder={f.type === 'resolution'
              ? 'e.g. Resolution Commending Outstanding Community Service…'
              : 'e.g. An Ordinance Institutionalizing Proper Waste Management…'}
            value={f.title}
            onChange={set('title')}
          />
        </label>
        <label className="span2">
          Brief summary (optional)
          <textarea
            rows={3}
            placeholder={f.type === 'resolution'
              ? 'Purpose, context, commendation, or actions being authorized…'
              : 'Key objectives, scope, penalties, or fiscal notes…'}
            value={f.summary}
            onChange={set('summary')}
          />
        </label>
        <label className="span2">
          Draft document (PDF, optional)
          <input type="file" accept="application/pdf" onChange={(e) => setF({ ...f, file: e.target.files[0] || null })} />
          <span className="field-hint">{f.file
            ? `Selected: ${f.file.name}`
            : f.type === 'resolution'
              ? 'Attach the draft resolution PDF. Only the first page is indexed for search.'
              : 'Attach the draft ordinance PDF. Only the first page is indexed for search.'}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.submitNow} onChange={(e) => setF({ ...f, submitNow: e.target.checked })} />
          Submit directly to the Secretariat for review (uncheck to save as Draft)
        </label>
        <ErrorMsg error={err} />
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy || noProfile || !author}>
            {busy ? 'Saving…' : f.submitNow ? 'Submit proposal' : 'Save as draft'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function Tracker({ type }) {
  const { user, role } = useAuth();
  const [sp, setSp] = useSearchParams();
  const me = useMyMember(user.id);
  const [view, setView] = useState('table');
  const [search, setSearch] = useState(sp.get('q') || '');
  const dq = useDebounced(search, 300);
  const [status, setStatus] = useState(sp.get('status') || '');
  const [statusesParam, setStatusesParam] = useState(sp.get('statuses') || '');
  const [typeFilter, setTypeFilter] = useState('');
  const [priority, setPriority] = useState('');
  const [authorFilter, setAuthorFilter] = useState('');
  const [year, setYear] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [boardLimit, setBoardLimit] = useState(60);
  const [sorting, setSorting] = useState([]);
  const [adding, setAdding] = useState(sp.get('new') === '1');
  const close = useCallback(() => setAdding(false), []);

  useEffect(() => {
    setStatus(sp.get('status') || '');
    setStatusesParam(sp.get('statuses') || '');
    if (sp.get('q') != null) setSearch(sp.get('q') || '');
  }, [sp]);

  const baseFilter = useMemo(() => {
    const f = {};
    const effType = type || typeFilter;
    if (effType) f.type = { _eq: effType };
    if (status) f.status = { _eq: status };
    else if (statusesParam) f.status = { _in: statusesParam.split(',').filter(Boolean) };
    if (priority) f.priority = { _eq: priority };
    if (mine && me.data) f.author = { _eq: me.data.id };
    else if (authorFilter) f.author = { _eq: authorFilter };
    if (year) {
      f._and = [
        { date_filed: { _gte: `${year}-01-01` } },
        { date_filed: { _lte: `${year}-12-31` } },
      ];
    }
    return f;
  }, [type, typeFilter, status, statusesParam, priority, mine, me.data, authorFilter, year]);

  const filter = useMemo(
    () => buildDirectusSearchFilter(dq, MEASURE_SEARCH_FIELDS, baseFilter),
    [dq, baseFilter]
  );

  const sort = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-date_filed';
  const list = useQuery({
    queryKey: ['measures', 'page', filter ?? null, page, size, sort],
    enabled: view === 'table',
    placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_measures', { fields: TABLE_FIELDS, filter, sort, limit: size, page, meta: 'filter_count' }),
    select: (r) => ({ rows: r.data, total: r.meta?.filter_count ?? r.data.length }),
  });

  const board = useQuery({
    queryKey: ['measures', 'board', filter ?? null, boardLimit],
    enabled: view === 'board',
    placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_measures', { fields: BOARD_FIELDS, filter, sort: '-date_filed', limit: boardLimit, meta: 'filter_count' }),
    select: (r) => ({ rows: r.data, total: r.meta?.filter_count ?? r.data.length }),
  });

  const canAdd = isStaff(role) || isMember(role);
  const title = type ? `${type[0].toUpperCase()}${type.slice(1)}s` : 'Legislative tracker';
  const reset = (fn) => (v) => { fn(v); setPage(1); setBoardLimit(60); };

  const hasFilters = !!(search || status || statusesParam || typeFilter || priority || authorFilter || year || mine);
  const clearAll = () => {
    const next = new URLSearchParams(sp);
    next.delete('statuses');
    next.delete('status');
    next.delete('q');
    setSp(next);
    setSearch('');
    setStatus('');
    setStatusesParam('');
    setTypeFilter('');
    setPriority('');
    setAuthorFilter('');
    setYear('');
    setMine(false);
    setPage(1);
    setBoardLimit(60);
  };

  const totalCount = view === 'table' ? (list.data?.total ?? 0) : (board.data?.total ?? 0);

  return (
    <>
      <PageHeading eyebrow={['Workspace', title]} title={title} desc="One record per measure. Multi-keyword search narrows across reference number, title, summary, sponsor, and SP review notes.">
        {canAdd && <button className="btn" onClick={() => setAdding(true)}><Plus size={16} /> New proposal</button>}
      </PageHeading>
      <div className="filter-bar">
        <div className="row">
          <label className="top-search" style={{ flex: 1, minWidth: 220, width: 'auto' }}>
            <Search size={15} />
            <input type="search" aria-label="Search measures" placeholder="Advance search (e.g. plastic 2026 market)…" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
          </label>
          {!type && (
            <select aria-label="Filter by type" value={typeFilter} onChange={(e) => reset(setTypeFilter)(e.target.value)}>
              <option value="">All types</option>
              <option value="ordinance">Ordinances</option>
              <option value="resolution">Resolutions</option>
            </select>
          )}
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatusesParam(''); reset(setStatus)(e.target.value); }}>
            <option value="">All statuses</option>
            {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select aria-label="Filter by priority" value={priority} onChange={(e) => reset(setPriority)(e.target.value)}>
            <option value="">All priorities</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <select aria-label="Filter by year" value={year} onChange={(e) => reset(setYear)(e.target.value)}>
            <option value="">All years</option>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {role !== 'visitor' && !mine && (
            <div style={{ minWidth: 200 }}>
              <RelSelect collection="lt_members" labelField="full_name" placeholder="Filter by author…" value={authorFilter} onChange={(v) => reset(setAuthorFilter)(v)} />
            </div>
          )}
          {isMember(role) && <label className="check"><input type="checkbox" checked={mine} onChange={(e) => reset(setMine)(e.target.checked)} /> Mine only</label>}
          {hasFilters && <button type="button" className="btn ghost sm" onClick={clearAll}>Clear filters</button>}
          <div className="seg2" role="group" aria-label="View">
            <button className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
            <button className={view === 'board' ? 'on' : ''} aria-pressed={view === 'board'} onClick={() => setView('board')}>Board</button>
          </div>
        </div>
        {statusesParam && !status && (
          <p className="muted small" style={{ margin: '8px 0 0' }}>
            Showing pipeline phase filter ({statusesParam.split(',').length} stages).{' '}
            <button type="button" className="link" onClick={clearAll}>Reset</button>
          </p>
        )}
      </div>
      <Card
        title={totalCount ? `${totalCount} matching measure${totalCount === 1 ? '' : 's'}` : undefined}
        subtitle={list.isFetching || board.isFetching ? 'Updating results…' : undefined}
      >
        <ErrorMsg error={list.error || board.error} />
        {view === 'table' ? (
          list.isLoading ? <Loading /> : (
            <>
              <Table data={list.data?.rows ?? []} sorting={sorting} onSorting={(u) => { setSorting(u); setPage(1); }} />
              <Pagination
                page={page}
                size={size}
                total={list.data?.total ?? 0}
                onPage={setPage}
                onSize={(n) => { setSize(n); setPage(1); }}
                sizes={[15, 25, 50, 100]}
              />
            </>
          )
        ) : board.isLoading ? <Loading /> : (
          <>
            <Board data={board.data?.rows ?? []} />
            {(board.data?.rows.length ?? 0) < (board.data?.total ?? 0) && (
              <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                <span className="muted small">Showing {board.data.rows.length} of {board.data.total} measures</span>
                <button type="button" className="btn ghost sm" onClick={() => setBoardLimit((n) => n + 60)}>
                  Load 60 more
                </button>
              </div>
            )}
          </>
        )}
      </Card>
      {canAdd && <NewProposal open={adding} onClose={close} defaultType={type || 'ordinance'} />}
    </>
  );
}
