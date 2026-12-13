import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, CalendarDays, CircleAlert, ClipboardList, Clock3, FolderOpen, Gavel, Landmark, Play, Plus, Printer, ScrollText } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useMeasures, useMyCommitteeChairContext, useTasks } from '../api/hooks';
import { Card, Loading, PageHeading, Stat, StatusBadge, fmt } from '../components/ui';
import { PIPELINE_PHASES, isFinal, isMember, isStaff } from '../lib/workflow';

const Bars = memo(function Bars({ counts }) {
  const max = Math.max(1, ...counts.map(([, n]) => n));
  return counts.length ? (
    <ul className="bars">
      {counts.map(([s, n]) => (
        <li key={s}>
          <StatusBadge code={s} />
          <span className="bar"><i style={{ width: `${(n / max) * 100}%` }} /></span>
          <b>{n}</b>
        </li>
      ))}
    </ul>
  ) : <p className="muted">No data yet.</p>;
});

const List = memo(function List({ items, empty }) {
  return items.length ? (
    <ul className="list">
      {items.map((m) => (
        <li key={m.id}>
          <Link to={`/measures/${m.id}`}>{m.reference_no} — {m.title}</Link>
          <StatusBadge code={m.status} />
        </li>
      ))}
    </ul>
  ) : <p className="muted">{empty}</p>;
});

const Monthly = memo(function Monthly({ ms }) {
  const rows = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const n = new Date();
    const d = new Date(n.getFullYear(), n.getMonth() - 5 + i, 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return {
      k,
      label: d.toLocaleDateString('en-PH', { month: 'short' }),
      filed: ms.filter((m) => m.date_filed?.slice(0, 7) === k).length,
      enacted: ms.filter((m) => (m.date_effective || m.date_signed || m.date_approved)?.slice(0, 7) === k).length,
    };
  }), [ms]);
  const max = Math.max(1, ...rows.flatMap((r) => [r.filed, r.enacted]));
  return (
    <ul className="bars" aria-label="Filed versus enacted per month">
      {rows.map((r) => (
        <li key={r.k}>
          <span>{r.label}</span>
          <span>
            <span className="bar"><i style={{ width: `${(r.filed / max) * 100}%` }} /></span>
            <span className="bar alt" style={{ marginTop: 3 }}><i style={{ width: `${(r.enacted / max) * 100}%` }} /></span>
          </span>
          <b>{r.filed}/{r.enacted}</b>
        </li>
      ))}
      <li className="muted small"><span /><span>Filed (teal) / Enacted (blue)</span></li>
    </ul>
  );
});

const Pipeline = memo(function Pipeline({ ms }) {
  return (
    <div className="pipeline" aria-label="Legislative pipeline">
      {PIPELINE_PHASES.map((ph) => {
        const list = ms.filter((m) => ph.statuses.includes(m.status));
        const ord = list.filter((m) => m.type === 'ordinance').length;
        const res = list.filter((m) => m.type !== 'ordinance').length;
        return (
          <Link key={ph.key} className="pipe-step" style={{ '--pc': ph.color }} to={`/measures?statuses=${ph.statuses.join(',')}`}>
            <span>{ph.label}</span>
            <b>{list.length}</b>
            <small>{ord} ord · {res} res</small>
          </Link>
        );
      })}
    </div>
  );
});

const Quick = ({ items }) => (
  <Card className="quick-panel" title="Quick actions" subtitle="Common shortcuts for your role">
    {items.map(([to, label, Icon]) => <Link key={to + label} to={to} className="qa"><Icon size={16} /> {label}</Link>)}
  </Card>
);

export default function Dashboard() {
  const { user, role } = useAuth();
  const { data: ms = [], isLoading } = useMeasures();
  const staff = isStaff(role);
  const mem = isMember(role);
  const internal = role !== 'visitor';
  const chairContext = useMyCommitteeChairContext(user.id);

  const { data: tasks = [] } = useTasks(staff || mem);
  const sessions = useQuery({ queryKey: ['crud', 'lt_sessions', null], queryFn: () => api.items('lt_sessions', { sort: '-date', limit: -1 }), select: (r) => r.data });
  const referrals = useQuery({ queryKey: ['dash', 'referrals'], enabled: internal, queryFn: () => api.items('lt_referrals', { filter: { status: { _in: ['open', 'overdue'] } }, limit: -1 }), select: (r) => r.data });
  const movements = useQuery({ queryKey: ['dash', 'movements'], enabled: internal, queryFn: () => api.items('lt_document_movements', { sort: '-date_out', limit: -1 }), select: (r) => r.data });
  const brgy = useQuery({ queryKey: ['dash', 'brgy'], enabled: internal, queryFn: () => api.items('lt_barangay_submissions', { filter: { status: { _in: ['received', 'under_review'] } }, limit: -1 }), select: (r) => r.data });
  const act = useQuery({ queryKey: ['activity-recent'], enabled: role === 'auditor', queryFn: () => api.items('directus_activity', { sort: '-timestamp', limit: 10 }), select: (r) => r.data });

  const next = useMemo(() => {
    const t = new Date().toISOString().slice(0, 10);
    return (sessions.data || []).filter((s) => s.date >= t && !['cancelled', 'completed'].includes(s.status)).sort((a, b) => a.date.localeCompare(b.date))[0];
  }, [sessions.data]);

  const v = useMemo(() => {
    const by = {};
    ms.forEach((m) => { by[m.status] = (by[m.status] || 0) + 1; });
    const today = new Date().toISOString().slice(0, 10);
    const mine = ms.filter((m) => m.author?.user === user.id);
    const refOpen = referrals.data || [];
    const refOverdue = refOpen.filter((r) => r.status === 'overdue' || (r.date_due && r.date_due < today));
    const movementRows = movements.data || [];
    const measureById = new Map(ms.map((m) => [m.id, m]));
    const inTransit = movementRows.filter((mv) => {
      if (mv.date_received) return false;
      const measureId = mv.measure?.id ?? mv.measure;
      if (!measureId) return true;
      const measure = measureById.get(measureId);
      if (!measure) return true;
      if (measure.type !== 'resolution') return true;
      const destination = String(mv.to_unit || '').toLowerCase();
      if (measure.status === 'transmitted') return destination.includes('mayor');
      if (measure.status === 'sp_review') return destination.includes('panlalawigan') || destination.includes('sp');
      return false;
    });
    const brgyOpen = brgy.data || [];
    const spReview = ms.filter((m) => m.status === 'sp_review');
    const signature = ms.filter((m) => m.status === 'transmitted');
    const committeeReferrals = chairContext.referrals || [];
    const referredCommitteeNames = [...new Set(
      committeeReferrals
        .map((r) => r.committee?.name)
        .filter(Boolean)
    )];
    const committeeMeasures = committeeReferrals
      .map((r) => ms.find((m) => m.id === (r.measure?.id ?? r.measure)))
      .filter(Boolean)
      .filter((m, i, rows) => rows.findIndex((row) => row.id === m.id) === i);
    const enactedList = ms.filter((m) =>
      (m.type === 'resolution' && ['adopted', 'archived'].includes(m.status)) ||
      (m.type === 'ordinance' && ['signed', 'sp_review', 'published', 'effective', 'archived'].includes(m.status))
    );
    const nonDraft = ms.filter((m) => m.status !== 'draft').length;
    return {
      counts: Object.entries(by).sort((a, b) => b[1] - a[1]),
      active: ms.filter((m) => !isFinal(m.status)),
      action: ms.filter((m) => ['filed', 'under_review'].includes(m.status)),
      transmittal: ms.filter((m) => m.type === 'ordinance' ? ['approved', 'signed'].includes(m.status) : false),
      signature,
      spReview,
      overdue: ms.filter((m) => m.target_date && m.target_date < today && !isFinal(m.status)),
      refOverdue,
      inTransit,
      brgyOpen,
      mine,
      attention: mine.filter((m) => ['draft', 'returned'].includes(m.status)),
      approval: ms.filter((m) => ['second_reading', 'third_reading', 'approved'].includes(m.status)),
      enacted: ms.filter((m) =>
        (m.type === 'resolution' && ['adopted', 'archived'].includes(m.status)) ||
        (m.type === 'ordinance' && ['signed', 'published', 'effective'].includes(m.status))
      ).length,
      enactRate: nonDraft ? Math.round((enactedList.length / nonDraft) * 100) : 0,
      myTasks: tasks.filter((t) => t.assigned_user === user.id),
      committeeReferrals,
      committeeMeasures,
      chairedCommittees: referredCommitteeNames,
      latest: [...ms].filter((m) => m.status !== 'draft').sort((a, b) => String(b.date_filed).localeCompare(String(a.date_filed))).slice(0, 8),
    };
  }, [ms, tasks, user.id, referrals.data, movements.data, brgy.data, chairContext.referrals, chairContext.committeeNames]);

  if (isLoading) return <Loading />;

  const taskList = (rows) => (rows.length ? (
    <ul className="list">
      {rows.map((t) => (
        <li key={t.id}>
          {t.measure ? <Link to={`/measures/${t.measure}`}>{t.title}</Link> : <span>{t.title}</span>}
          <span className="muted small">due {fmt(t.due_date)}</span>
        </li>
      ))}
    </ul>
  ) : <p className="muted">All clear.</p>);

  const d = next && new Date(`${String(next.date).slice(0, 10)}T00:00:00`);
  const nextCard = (
    <Card title={next?.status === 'ongoing' ? 'Session in progress' : 'Next session'} subtitle={next ? undefined : 'Nothing scheduled yet'}>
      {next && (
        <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
          <div className="sess-tile"><strong>{d.getDate()}</strong><span>{d.toLocaleString('en', { month: 'short' }).toUpperCase()}</span></div>
          <div style={{ flex: 1 }}>
            <span className="tag">{next.status.replace(/_/g, ' ')}</span>
            <h3 style={{ fontSize: 16, margin: '8px 0 6px' }}>Session {next.session_no}</h3>
            <p className="muted small" style={{ margin: '0 0 10px' }}><Clock3 size={13} /> {next.venue || 'Venue to be set'}</p>
            <div className="row" style={{ margin: 0 }}>
              {staff && (
                <Link className="btn sm" to={`/sessions/${next.id}/live`}>
                  <Play size={13} /> {next.status === 'ongoing' ? 'Resume live' : 'Open live mode'}
                </Link>
              )}
              <Link className="btn ghost sm" to={`/sessions/${next.id}`}>{staff ? 'Order of business' : 'View agenda'} <ArrowRight size={13} /></Link>
              {internal && <Link className="btn ghost sm" to={`/sessions/${next.id}/notice`}><Printer size={13} /> Notices</Link>}
            </div>
          </div>
        </div>
      )}
    </Card>
  );

  const complianceCard = (
    <Card
      title="Review & custody trackers"
      subtitle="30-day statutory reviews and unreceived document releases"
      actions={<Link className="link" to="/movements">All movement logs</Link>}
    >
      <ul className="list">
        <li>
          <span><Landmark size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />In Sangguniang Panlalawigan (SP) Review</span>
          <Link to="/measures?status=sp_review"><b>{v.spReview.length}</b> measure{v.spReview.length === 1 ? '' : 's'}</Link>
        </li>
        <li>
          <span><CircleAlert size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Overdue committee referrals</span>
          <Link to="/committees"><b>{v.refOverdue.length}</b> overdue</Link>
        </li>
        <li>
          <span><ArrowLeftRight size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Documents in transit (awaiting receipt)</span>
          <Link to="/movements"><b>{v.inTransit.length}</b> pending</Link>
        </li>
        <li>
          <span><ScrollText size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Barangay ordinances under 30-day review</span>
          <Link to="/barangay-review"><b>{v.brgyOpen.length}</b> open</Link>
        </li>
      </ul>
    </Card>
  );

  return (
    <>
      <PageHeading
        eyebrow={['Workspace', 'Overview']}
        title={`Good day, ${user.first_name}`}
        desc="Sangguniang Bayan legislative pipeline, statutory review deadlines, and active session readiness."
      >
        {(staff || mem) && <Link className="btn" to="/measures?new=1"><Plus size={16} /> New proposal</Link>}
      </PageHeading>

      {internal && <Pipeline ms={ms} />}

      {staff && (
        <>
          <div className="stats">
            <Stat icon={ClipboardList} label="Needs intake / transmittal" value={v.action.length + v.transmittal.length} tone="warn" to="/measures" hint="Filed, review, or ready to transmit" />
            <Stat icon={Landmark} label="In Mayor / SP Review" value={v.signature.length + v.spReview.length} tone="teal" to="/measures?statuses=transmitted,sp_review" hint={`${v.spReview.length} at SP · ${v.signature.length} at Mayor`} />
            <Stat icon={CircleAlert} label="Overdue items" value={v.overdue.length + v.refOverdue.length} tone="bad" hint={`${v.overdue.length} measures · ${v.refOverdue.length} referrals`} />
            <Stat icon={ArrowLeftRight} label="Docs in transit" value={v.inTransit.length} to="/movements" hint="Released, not yet marked received" />
          </div>
          <div className="grid2">
            {nextCard}
            <Card title="Priority action queue" subtitle="Measures awaiting filing check, Mayor transmittal, or SP forwarding">
              <List items={[...v.action, ...v.transmittal, ...v.signature, ...v.spReview].slice(0, 8)} empty="Nothing waiting." />
            </Card>
            {complianceCard}
            <Card title="Filed vs. enacted (6 months)" subtitle={`Overall enactment/progress rate: ${v.enactRate}%`}><Monthly ms={ms} /></Card>
            <Card title="Measures by stage"><Bars counts={v.counts} /></Card>
            <Card title="Pending tasks">{taskList(tasks)}</Card>
            <Quick items={[['/documents', 'Upload or inspect documents', FolderOpen], ['/movements', 'Log document movement', ArrowLeftRight], ['/sessions', 'Plan sessions & agendas', CalendarDays], ['/measures?new=1', 'Start a new legislative intake', ClipboardList]]} />
          </div>
        </>
      )}

      {mem && (
        <>
          <div className="stats">
            <Stat icon={Gavel} label="My measures" value={v.mine.length} to="/measures" />
            <Stat icon={CircleAlert} label="Drafts / returned" value={v.attention.length} tone="warn" hint="Need your action" />
            <Stat icon={ClipboardList} label="My tasks" value={v.myTasks.length} to="/tasks" tone="teal" />
            <Stat icon={ScrollText} label="Committee referrals" value={v.committeeReferrals.length} to="/committees" tone="green" hint={v.chairedCommittees.length ? `Chair: ${v.chairedCommittees.join(', ')}` : 'No chaired committees'} />
          </div>
          <div className="grid2">
            {nextCard}
            <Card title="Needs your attention" subtitle="Submit drafts or revise returned measures"><List items={v.attention} empty="Nothing to submit or revise." /></Card>
            <Card title="My measures"><List items={v.mine} empty="You have not proposed any measure yet." /></Card>
            {v.committeeReferrals.length > 0 && (
              <Card title="Committee work" subtitle={`Pending referrals for ${v.chairedCommittees.join(', ')}`}>
                {v.committeeReferrals.length ? (
                  <ul className="list">
                    {v.committeeReferrals.map((r) => {
                      const measureId = r.measure?.id ?? r.measure;
                      const measure = v.committeeMeasures.find((m) => m.id === measureId);
                      return (
                        <li key={r.id}>
                          {measureId ? <Link to={`/measures/${measureId}`}>{measure?.reference_no || 'Measure'} — {measure?.title || r.committee?.name || 'Committee referral'}</Link> : <span>{r.committee?.name || 'Committee referral'}</span>}
                          <span className="muted small">{r.status === 'overdue' ? 'Overdue' : `Due ${fmt(r.date_due)}`}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="muted">No pending committee referrals.</p>}
              </Card>
            )}
            {complianceCard}
            <Card title="Pending tasks">{taskList(v.myTasks)}</Card>
            <Quick items={[['/measures?new=1', 'Propose a measure', Plus], ['/measures', 'Track all measures', Gavel], ['/calendar', 'See upcoming sessions', CalendarDays]]} />
          </div>
        </>
      )}

      {role === 'presiding_officer' && (
        <>
          <div className="stats">
            <Stat icon={Gavel} label="Filed" value={ms.filter((m) => m.date_filed).length} />
            <Stat icon={ScrollText} label="Enacted" value={v.enacted} tone="green" hint={`${v.enactRate}% progress rate`} />
            <Stat icon={Landmark} label="Mayor / SP Review" value={v.signature.length + v.spReview.length} tone="teal" />
            <Stat icon={CircleAlert} label="Ready for floor / approval" value={v.approval.length} tone="warn" />
          </div>
          <div className="grid2">
            {nextCard}
            <Card title="Ready for floor / approval"><List items={v.approval} empty="Nothing awaiting approval." /></Card>
            <Card title="Filed vs enacted (6 months)"><Monthly ms={ms} /></Card>
            <Card title="Measures by stage"><Bars counts={v.counts} /></Card>
          </div>
        </>
      )}

      {role === 'auditor' && (
        <>
          <div className="stats">
            <Stat icon={Gavel} label="Total measures" value={ms.length} />
            <Stat icon={ScrollText} label="Enacted" value={v.enacted} tone="green" hint={`${v.enactRate}% progress rate`} />
            <Stat icon={Landmark} label="SP & Barangay reviews" value={v.spReview.length + v.brgyOpen.length} tone="teal" />
            <Stat icon={CircleAlert} label="Overdue / in transit" value={v.overdue.length + v.refOverdue.length + v.inTransit.length} tone="bad" />
          </div>
          <div className="grid2">
            {complianceCard}
            <Card title="Filed vs enacted (6 months)"><Monthly ms={ms} /></Card>
            <Card title="Measures by stage"><Bars counts={v.counts} /></Card>
            <Card title="Recent audit activity" actions={<Link to="/audit">Full audit trail</Link>}>
              {act.data?.length ? (
                <ul className="list">{act.data.map((a) => <li key={a.id}><span>{a.action} · {a.collection}</span><span className="muted small">{fmt(a.timestamp)}</span></li>)}</ul>
              ) : <p className="muted">No recent activity.</p>}
            </Card>
          </div>
        </>
      )}

      {role === 'visitor' && (
        <div className="grid2">
          <Card title="Latest legislative measures"><List items={v.latest} empty="No public measures yet." /></Card>
          {nextCard}
          <Quick items={[['/calendar', 'Session calendar', CalendarDays], ['/documents', 'Public documents', FolderOpen], ['/ordinances', 'Ordinances', ScrollText]]} />
        </div>
      )}
    </>
  );
}
