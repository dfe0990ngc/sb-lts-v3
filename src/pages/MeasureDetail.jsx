import { memo, useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Clock3, Landmark, Star } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useAdvance, useChecks, useDeleteMeasure, useDocuments, useHistory, useMeasure, useUpdateMeasure, useWatch } from '../api/hooks';
import { Card, Dialog, ErrorMsg, Loading, MemberAvatar, StatusBadge, fmt } from '../components/ui';
import CrudPage from './CrudPage';
import VotesPanel from '../components/VotesPanel';
import { PARTS } from '../lib/resources';
import { HINT, MOVEMENT_TARGET, PATH, STATUS, blockers, canAdvance, isFinal, isStaff, needsRemarks, nextSteps } from '../lib/workflow';

const Steps = memo(function Steps({ type, status }) {
  const path = PATH[type] || PATH.resolution;
  const cur = path.indexOf(status);
  return (
    <ol className="workflow-steps" aria-label="Workflow progress">
      {path.map((s, i) => (
        <li key={s} className={`workflow-step ${i < cur ? 'completed' : ''} ${i === cur ? 'current' : ''}`} aria-current={i === cur ? 'step' : undefined}>
          <span className="workflow-marker">{i < cur ? <Check size={13} /> : i + 1}</span>
          {STATUS[s][0]}
        </li>
      ))}
    </ol>
  );
});

const Timeline = memo(function Timeline({ rows }) {
  return rows.length ? (
    <ol className="timeline">
      {[...rows].reverse().map((h) => (
        <li key={h.id}>
          <StatusBadge code={h.to_status} />{' '}
          <span className="muted small">{fmt(h.acted_at)} · {[h.acted_by?.first_name, h.acted_by?.last_name].filter(Boolean).join(' ')}</span>
          {h.remarks && <p className="small">{h.remarks}</p>}
        </li>
      ))}
    </ol>
  ) : <p className="muted">No activity yet.</p>;
});

export default function MeasureDetail() {
  const { id } = useParams();
  const { user, role } = useAuth();
  const nav = useNavigate();
  const { data: m, isLoading, error } = useMeasure(id);
  const { data: history = [] } = useHistory(id);
  const { data: docs = [] } = useDocuments({ measure: id });
  const advance = useAdvance();
  const checks = useChecks(id);
  const watch = useWatch(id, user.id);
  const update = useUpdateMeasure(id);
  const destroy = useDeleteMeasure(id);

  const [tab, setTab] = useState('overview');
  const [target, setTarget] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [logMove, setLogMove] = useState(true);
  const [edit, setEdit] = useState(null);
  const [spDlg, setSpDlg] = useState(null);
  const [askDel, setAskDel] = useState(false);

  const allowed = useMemo(() => (m ? nextSteps(m).filter((s) => canAdvance(role, user.id, m, s)) : []), [m, role, user.id]);
  const block = useMemo(() => (target ? blockers(m, docs, target, checks) : []), [m, docs, target, checks]);
  const close = useCallback(() => { setTarget(null); setRemarks(''); setLogMove(true); }, []);

  if (isLoading) return <Loading />;
  if (error) return <ErrorMsg error={error} />;

  const INT = role !== 'visitor';
  const staff = isStaff(role);
  const forward = nextSteps(m)[0];
  const fwdBlock = forward ? blockers(m, docs, forward, checks) : [];
  const canFwd = !!forward && allowed.includes(forward);
  const others = allowed.filter((s) => s !== forward);
  const info = HINT[m.status];
  const path = PATH[m.type] || PATH.resolution;
  const idx = path.indexOf(m.status);
  const pct = isFinal(m.status) ? 100 : Math.max(6, (Math.max(idx, 0) / (path.length - 1)) * 100);
  const canEdit = staff || (m.author?.user === user.id && ['draft', 'returned'].includes(m.status));

  const confirm = (e) => {
    e.preventDefault();
    advance.mutate({ m, to: target, remarks, user, logMovement: logMove }, { onSuccess: close });
  };
  const saveEdit = (e) => {
    e.preventDefault();
    update.mutate({
      ...edit,
      target_date: edit.target_date || null,
      date_sp_transmitted: edit.date_sp_transmitted || null,
      date_sp_reviewed: edit.date_sp_reviewed || null,
    }, { onSuccess: () => setEdit(null) });
  };
  const saveSp = (e) => {
    e.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    const spPatch = {
      sp_resolution_no: spDlg.sp_resolution_no || null,
      sp_action: spDlg.sp_action || null,
      date_sp_reviewed: spDlg.date_sp_reviewed || today,
    };
    if (spDlg.next_status) {
      advance.mutate({ m, to: spDlg.next_status, remarks: spDlg.sp_action || spDlg.sp_resolution_no || 'SP review completed', user, logMovement: true, spFields: spPatch }, { onSuccess: () => setSpDlg(null) });
    } else {
      update.mutate(spPatch, { onSuccess: () => setSpDlg(null) });
    }
  };

  const tabs = [
    ['overview', 'Overview'],
    ['timeline', 'Timeline', history.length],
    ['documents', 'Documents', docs.length],
    ...(INT ? [['movements', 'Movement logs']] : []),
    ...(INT ? [['committee', 'Committee'], ['votes', 'Readings & votes']] : []),
    ['related', 'Related'],
    ...(INT ? [['comments', 'Comments']] : []),
  ];
  const P = { key: 'measure', id };
  const hasSp = m.status === 'sp_review' || m.date_sp_transmitted || m.sp_resolution_no || m.sp_action;
  const spOverdue = m.status === 'sp_review' && m.sp_review_due && m.sp_review_due < new Date().toISOString().slice(0, 10);

  return (
    <>
      <Link className="back-link" to="/measures"><ArrowLeft size={15} /> Back to tracker</Link>
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className={`type-label ${m.type}`}>{m.type}</span> · {m.reference_no}</div>
          <h1>{m.title}</h1>
          <div className="detail-meta">
            <span>{m.author && <MemberAvatar member={m.author} size="sm" />} {m.author?.full_name || 'No author'}</span>
            <span><Clock3 size={14} /> Filed {fmt(m.date_filed)}</span>
          </div>
        </div>
        <div className="heading-actions">
          {INT && (
            <button className="btn ghost" aria-pressed={watch.watching} disabled={watch.pending} onClick={() => watch.toggle()}>
              <Star size={15} fill={watch.watching ? 'currentColor' : 'none'} /> {watch.watching ? 'Watching' : 'Watch'}
            </button>
          )}
          {staff && (m.status === 'sp_review' || hasSp) && (
            <button className="btn ghost" onClick={() => setSpDlg({
              sp_resolution_no: m.sp_resolution_no || '',
              sp_action: m.sp_action || '',
              date_sp_reviewed: m.date_sp_reviewed || new Date().toISOString().slice(0, 10),
              next_status: m.status === 'sp_review' ? 'published' : '',
            })}>
              <Landmark size={15} /> Record SP action
            </button>
          )}
          {canEdit && (
            <button className="btn ghost" onClick={() => setEdit({
              title: m.title,
              summary: m.summary || '',
              priority: m.priority || 'normal',
              target_date: m.target_date || '',
              date_sp_transmitted: m.date_sp_transmitted || '',
              sp_resolution_no: m.sp_resolution_no || '',
              sp_action: m.sp_action || '',
              date_sp_reviewed: m.date_sp_reviewed || '',
            })}>
              Edit
            </button>
          )}
          {staff && <button className="btn ghost" onClick={() => setAskDel(true)}>Delete</button>}
        </div>
      </div>

      <div className="detail-status">
        <div className="copy">
          <span className="muted">Current stage</span>
          <StatusBadge code={m.status} />
          <span className="muted">{isFinal(m.status) ? 'This measure has reached its final stage.' : fwdBlock[0] ? `Blocked: ${fwdBlock[0]}` : info?.next}</span>
        </div>
        <div className="status-progress" aria-hidden="true"><div className="line"><div style={{ width: `${pct}%` }} /></div></div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {l}{n > 0 && <em>{n}</em>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="detail-grid">
          <div>
            <Card title="At a glance" subtitle="Summary and key legislative dates">
              <p>{m.summary || <span className="muted">No summary provided.</span>}</p>
              <div className="fields">
                <div><span>Reference</span><strong>{m.reference_no}</strong></div>
                <div><span>Priority</span><strong>{m.priority || 'normal'}</strong></div>
                <div><span>Filed</span><strong>{fmt(m.date_filed)}</strong></div>
                <div><span>Target date</span><strong>{fmt(m.target_date)}</strong></div>
                {m.date_approved && <div><span>Approved</span><strong>{fmt(m.date_approved)}</strong></div>}
                {m.date_signed && <div><span>Mayor signed</span><strong>{fmt(m.date_signed)}</strong></div>}
                {m.date_posted && <div><span>Published</span><strong>{fmt(m.date_posted)}</strong></div>}
                {m.date_effective && <div><span>Effective</span><strong>{fmt(m.date_effective)}</strong></div>}
              </div>
            </Card>

            {hasSp && (
              <Card title="Sangguniang Panlalawigan (SP) Review" subtitle="Mandatory 30-day review under Sec. 56 of RA 7160">
                {spOverdue && (
                  <p className="workflow-note ok">
                    <Check size={16} />
                    <span>30-day SP review period has elapsed ({fmt(m.sp_review_due)}). Under RA 7160 Sec. 56, if no action was taken, the measure is deemed valid and may proceed to posting/publication.</span>
                  </p>
                )}
                <div className="fields">
                  <div><span>Transmitted to SP</span><strong>{fmt(m.date_sp_transmitted)}</strong></div>
                  <div><span>30-day review due</span><strong>{fmt(m.sp_review_due)}</strong></div>
                  <div><span>SP Resolution No.</span><strong>{m.sp_resolution_no || 'Pending'}</strong></div>
                  <div><span>SP Action / Date</span><strong>{m.sp_action ? `${m.sp_action} (${fmt(m.date_sp_reviewed)})` : 'Awaiting SP action'}</strong></div>
                </div>
              </Card>
            )}

            <Card title="Where this stands" subtitle="Every status change is recorded in the timeline">
              <Steps type={m.type} status={m.status} />
              {idx < 0 && (
                <p className="workflow-note">
                  <CircleAlert size={16} />
                  <span>This measure is currently <b>{STATUS[m.status]?.[0]}</b>, outside the standard path.</span>
                </p>
              )}
              {fwdBlock.length > 0 ? fwdBlock.map((b) => (
                <p key={b} className="workflow-note"><CircleAlert size={16} /><span><b>What is blocking the next step?</b> {b}</span></p>
              )) : !isFinal(m.status) && (
                <p className="workflow-note ok"><Check size={16} /><span>Nothing is blocking the next step.</span></p>
              )}
            </Card>
          </div>
          <div>
            <Card className="next-card">
              <span className="next-ic"><ArrowRight size={18} /></span>
              <span className="kicker">Next expected step</span>
              <h3>{isFinal(m.status) ? 'Workflow complete' : info?.next}</h3>
              {!isFinal(m.status) && <p className="muted small">Handled by {info?.who}</p>}
              {canFwd && (
                <button className="btn full" disabled={fwdBlock.length > 0} onClick={() => setTarget(forward)}>
                  {forward === 'filed' && m.status === 'draft' ? 'Submit to Secretariat' : `Advance to ${STATUS[forward][0]}`} <ArrowRight size={15} />
                </button>
              )}
              {!canFwd && !isFinal(m.status) && (
                <p className="workflow-note ok">
                  <Check size={16} />
                  <span>{INT ? `You can follow this measure. ${info?.who} will move it forward.` : 'This measure is progressing through the legislative process.'}</span>
                </p>
              )}
              {others.length > 0 && (
                <div className="row">{others.map((s) => <button key={s} className="btn ghost sm" onClick={() => setTarget(s)}>{STATUS[s][0]}</button>)}</div>
              )}
            </Card>
            <Card title="Recent activity" actions={<button className="link" onClick={() => setTab('timeline')}>View all</button>}>
              <Timeline rows={history.slice(-4)} />
            </Card>
          </div>
        </div>
      )}

      {tab === 'timeline' && <Card title="Measure timeline" subtitle="An append-only history of every recorded action"><Timeline rows={history} /></Card>}
      {tab === 'documents' && (
        <>
          <p className="muted small">All attachments live in the Documents library and are public when attached to a measure.</p>
          <CrudPage cfg={PARTS.documents} parent={{ ...P, canEdit, hide: ['confidentiality'], defaults: { confidentiality: 'public' } }} />
        </>
      )}
      {tab === 'movements' && (
        <>
          <p className="muted small">Track physical and official copies routed between Secretariat, Committees, the Mayor's Office, and the Sangguniang Panlalawigan.</p>
          <CrudPage cfg={PARTS.movements} parent={P} />
        </>
      )}
      {tab === 'committee' && <CrudPage cfg={PARTS.referrals} parent={P} />}
      {tab === 'votes' && <><CrudPage cfg={PARTS.readings} parent={P} /><VotesPanel measureId={id} canRecord={staff} /></>}
      {tab === 'related' && <CrudPage cfg={PARTS.relations} parent={P} />}
      {tab === 'comments' && <CrudPage cfg={PARTS.comments} parent={P} />}

      <Dialog
        open={!!target}
        onClose={close}
        title={target ? `Advance to ${STATUS[target][0]}` : ''}
        subtitle={`${m.reference_no} — ${m.title}`}
      >
        <form onSubmit={confirm} className="form-grid">
          {target && (
            <div className="stage-flow">
              <StatusBadge code={m.status} />
              <ArrowRight size={15} className="muted" />
              <StatusBadge code={target} />
            </div>
          )}
          {block.map((b) => <p key={b} role="alert" className="workflow-note"><CircleAlert size={16} /><span>{b}</span></p>)}
          {target && (
            <label className="span2">
              {needsRemarks(target) ? 'Reason / remarks *' : 'Remarks (optional)'}
              <textarea required={needsRemarks(target)} rows={3} placeholder={needsRemarks(target) ? 'Explain why this action is being taken…' : 'Add notes for the legislative timeline…'} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              <span className="field-hint">{needsRemarks(target) ? 'Required. Visible to the author and watchers.' : 'Recorded permanently in the measure timeline and notifies watchers.'}</span>
            </label>
          )}
          {target && MOVEMENT_TARGET[target] && (
            <label className="check">
              <input type="checkbox" checked={logMove} onChange={(e) => setLogMove(e.target.checked)} />
              Also log document release to {MOVEMENT_TARGET[target]}
            </label>
          )}
          <ErrorMsg error={advance.error} />
          <div className="dlg-foot">
            <button type="button" className="btn ghost" onClick={close}>Cancel</button>
            <button className="btn" disabled={block.length > 0 || advance.isPending}>{advance.isPending ? 'Saving…' : 'Confirm transition'}</button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!spDlg}
        onClose={() => setSpDlg(null)}
        title="Record Sangguniang Panlalawigan action"
        subtitle={`${m.reference_no} — Log SP review findings under RA 7160 Sec. 56`}
      >
        {spDlg && (
          <form className="form-grid" onSubmit={saveSp}>
            <label>
              SP Resolution / Review No.
              <input placeholder="e.g. SP Res. No. 2026-410" value={spDlg.sp_resolution_no} onChange={(e) => setSpDlg({ ...spDlg, sp_resolution_no: e.target.value })} />
            </label>
            <label>
              Date reviewed by SP
              <input type="date" value={spDlg.date_sp_reviewed} onChange={(e) => setSpDlg({ ...spDlg, date_sp_reviewed: e.target.value })} />
            </label>
            <label className="span2">
              SP Review Action / Findings
              <input placeholder="e.g. Declared valid and operative" value={spDlg.sp_action} onChange={(e) => setSpDlg({ ...spDlg, sp_action: e.target.value })} />
            </label>
            {m.status === 'sp_review' && (
              <label className="span2">
                Update measure stage
                <select value={spDlg.next_status} onChange={(e) => setSpDlg({ ...spDlg, next_status: e.target.value })}>
                  <option value="">Keep in SP Review (save notes only)</option>
                  <option value="published">Valid — Move to Posted/Published</option>
                  <option value="effective">Valid — Move directly to Effective</option>
                  <option value="returned">Returned by SP for revision</option>
                  <option value="disapproved">Invalidated / Disapproved by SP</option>
                </select>
              </label>
            )}
            <ErrorMsg error={update.error || advance.error} />
            <div className="dlg-foot">
              <button type="button" className="btn ghost" onClick={() => setSpDlg(null)}>Cancel</button>
              <button className="btn" disabled={update.isPending || advance.isPending}>Save SP review</button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog open={!!edit} onClose={() => setEdit(null)} title="Edit measure" subtitle={m.reference_no}>
        {edit && (
          <form className="form-grid" onSubmit={saveEdit}>
            <label className="span2">Title *<input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
            <label className="span2">Summary<textarea rows={3} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} /></label>
            <label>Priority<select value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })}>{['normal', 'high', 'urgent'].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>Target date<input type="date" value={edit.target_date} onChange={(e) => setEdit({ ...edit, target_date: e.target.value })} /></label>
            {staff && (
              <>
                <label>SP Transmittal date<input type="date" value={edit.date_sp_transmitted} onChange={(e) => setEdit({ ...edit, date_sp_transmitted: e.target.value })} /></label>
                <label>SP Resolution No.<input value={edit.sp_resolution_no} onChange={(e) => setEdit({ ...edit, sp_resolution_no: e.target.value })} /></label>
              </>
            )}
            <ErrorMsg error={update.error} />
            <div className="dlg-foot">
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn" disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog open={askDel} onClose={() => setAskDel(false)} title="Delete this measure?" subtitle={m.reference_no}>
        <p>Deleting <strong>{m.title}</strong> removes its timeline history, linked documents, and movement logs. This cannot be undone.</p>
        <ErrorMsg error={destroy.error} />
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={() => setAskDel(false)}>Cancel</button>
          <button type="button" className="btn danger" disabled={destroy.isPending} onClick={() => destroy.mutate(undefined, { onSuccess: () => nav('/measures') })}>
            {destroy.isPending ? 'Deleting…' : 'Delete measure'}
          </button>
        </div>
      </Dialog>
    </>
  );
}
