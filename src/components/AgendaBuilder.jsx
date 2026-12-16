import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FileText, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { STATUS, isStaff } from '../lib/workflow';
import { SECTIONS, SUGGEST, formatSubitems, itemText, letterOf, longDate, parseSubitems, rid, secOf, sortItems, subitemsOf } from '../lib/agendaSections';
import { Card, Dialog, ErrorMsg, Loading, StatusBadge } from './ui';
import RelSelect from './RelSelect';

const NONDRAFT = { status: { _in: Object.keys(STATUS).filter((s) => s !== 'draft') } };

const Row = memo(function Row({ item, n, m, canEdit, first, last, onMove, onEdit, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !canEdit });
  const label = itemText(item, m);
  return (
    <li ref={setNodeRef} className="arow" style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}>
      {canEdit && <button type="button" className="drag" aria-label={`Drag to reorder: ${label.slice(0, 60)}`} {...attributes} {...listeners}><GripVertical size={16} /></button>}
      {n && <span className="arow-n">{n}.</span>}
      <div className="grow">
        {m ? <Link to={`/measures/${m.id}`}>{label}</Link> : label} {m && <StatusBadge code={m.status} />}{' '}
        {item.result !== 'pending' && <span className="badge" style={{ '--c': '#2f855a' }}>{item.result}</span>}
        {subitemsOf(item).length > 0 && <span className="badge">Nested list</span>}
        {item.birthday_video && <span className="badge">Looped birthday video</span>}
      </div>
      {canEdit && (
        <div className="row">
          <button type="button" className="icon-btn" disabled={first} aria-label="Move up" onClick={() => onMove(item, -1)}><ArrowUp size={16} /></button>
          <button type="button" className="icon-btn" disabled={last} aria-label="Move down" onClick={() => onMove(item, 1)}><ArrowDown size={16} /></button>
          <button type="button" className="icon-btn" aria-label="Edit item" onClick={() => onEdit(item)}><Pencil size={15} /></button>
          <button type="button" className="icon-btn" aria-label="Remove item" onClick={() => onRemove(item)}><Trash2 size={15} /></button>
        </div>
      )}
    </li>
  );
});

function ItemForm({ sec, item, used, onSave, onCancel, busy, error }) {
  const [v, setV] = useState({
    ref_no: item?.ref_no || '',
    source: item?.source || '',
    title: item?.title || '',
    measure: rid(item?.measure) || '',
    subitems: formatSubitems(item?.subitems),
    birthday_video: rid(item?.birthday_video) || '',
  });
  const [formError, setFormError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const want = SUGGEST[sec.key] || [];
  const sug = useQuery({
    queryKey: ['builder', 'sug', sec.key],
    enabled: sec.multi && want.length > 0,
    queryFn: () => api.items('lt_measures', { filter: { status: { _in: want } }, fields: 'id,reference_no,title,status', limit: 8 }),
    select: (r) => r.data.filter((m) => !used.has(m.id)),
  });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const uploadVideo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    if (!file.type.startsWith('video/')) {
      setFormError(new Error('Choose a video file.'));
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const response = await api.upload(file);
      setV((current) => ({ ...current, birthday_video: response.data.id }));
    } catch (err) {
      setFormError(err instanceof Error ? err : new Error('Video upload failed.'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };
  return (
    <form className="form-grid" onSubmit={(e) => {
      e.preventDefault();
      setFormError(null);
      try {
        onSave({ ...v, subitems: JSON.stringify(parseSubitems(v.subitems)) });
      } catch (err) {
        setFormError(err);
      }
    }}>
      {sec.multi && (
        <label className="span2">
          Link legislative measure (optional)
          <RelSelect collection="lt_measures" labelField="reference_no" sub="title" filter={NONDRAFT} value={v.measure} onChange={(x) => setV({ ...v, measure: x })} />
          <span className="field-hint">Linking a measure lets Live Mode record readings, votes, and status updates automatically.</span>
        </label>
      )}
      {(sug.data || []).length > 0 && (
        <div className="sugg span2">
          <span className="muted small">Ready for this section:</span>
          {sug.data.map((m) => (
            <button type="button" key={m.id} className="btn ghost sm" title={m.title} onClick={() => setV({ ...v, measure: m.id, title: v.title || m.title })}>
              {m.reference_no}
            </button>
          ))}
        </div>
      )}
      {sec.multi && <label>Reference label (optional)<input value={v.ref_no} placeholder="e.g. Committee Report No. 196" onChange={set('ref_no')} /></label>}
      {sec.multi && <label>By / from (optional)<input value={v.source} placeholder="e.g. by the Committee on Health" onChange={set('source')} /></label>}
      <label className="span2">
        {sec.multi ? 'Agenda item text / endorsement details' : 'Text shown on the Notice of Session'}
        {sec.multi && !v.measure && ' *'}
        <textarea rows={4} required={sec.multi && !v.measure} value={v.title} placeholder={sec.multi ? 'e.g. Endorsement received … and dated … from …, re: …' : sec.label} onChange={set('title')} />
      </label>
      {sec.multi && (
        <label className="span2">
          Nested list (optional)
          <textarea
            rows={5}
            value={v.subitems}
            onChange={set('subitems')}
            placeholder={'1. First item\n  a) Nested alphabetic item\n    1. Further detail\n2. Next item'}
          />
          <span className="field-hint">Use “1.” for numbered items or “a)” / “(a)” for alphabetic items. Indent each nested level by two spaces.</span>
        </label>
      )}
      <label className="span2">
        Optional birthday video (loops during live session)
        <input type="file" accept="video/*" onChange={uploadVideo} />
        {v.birthday_video && (
          <span className="row">
            <span className="field-hint">Video uploaded.</span>
            <button type="button" className="btn ghost sm" onClick={() => setV({ ...v, birthday_video: '' })}>Remove video</button>
          </span>
        )}
      </label>
      <ErrorMsg error={error || formError} />
      <div className="dlg-foot">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn" disabled={busy || uploading}>{uploading ? 'Uploading video…' : busy ? 'Saving…' : 'Save item'}</button>
      </div>
    </form>
  );
}

// Order-of-Business builder following the Notice of Session: items a)–p), numbered entries, and the Calendar of Business sub-sections.
export default function AgendaBuilder({ session }) {
  const { role } = useAuth();
  const qc = useQueryClient();
  const sid = session.id;
  const canEdit = isStaff(role) && !['completed', 'cancelled'].includes(session.status);
  const key = ['crud', 'lt_agenda_items', { session: { _eq: sid } }];
  const items = useQuery({ queryKey: key, queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: sid } }, sort: 'order_no', limit: -1 }), select: (r) => r.data });
  const mids = useMemo(() => [...new Set((items.data || []).map((i) => rid(i.measure)).filter(Boolean))].sort(), [items.data]);
  const ms = useQuery({ queryKey: ['builder', 'measures', mids.join(',')], enabled: mids.length > 0, queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, limit: -1 }), select: (r) => r.data });
  const prev = useQuery({ queryKey: ['prev-session', sid], enabled: canEdit, queryFn: () => api.items('lt_sessions', { filter: { status: { _eq: 'completed' } }, sort: '-date', limit: 1 }), select: (r) => r.data[0] });
  const [dlg, setDlg] = useState(null);
  const [del, setDel] = useState(null);
  const [msg, setMsg] = useState('');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const refresh = () => ['crud', 'live', 'crud-one', 'crud-enrich', 'insight'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const measures = useMemo(() => new Map((ms.data || []).map((m) => [m.id, m])), [ms.data]);
  const ordered = useMemo(() => sortItems(items.data || []), [items.data]);
  const byKey = useMemo(() => Object.fromEntries(SECTIONS.map((s) => [s.key, ordered.filter((i) => i.section === s.key)])), [ordered]);
  const extra = useMemo(() => ordered.filter((i) => !SECTIONS.some((s) => s.key === i.section)), [ordered]);
  const lists = () => [...SECTIONS.map((s) => byKey[s.key]), extra];

  const persist = useMutation({
    onMutate: (next) => { qc.setQueryData(key, { data: next }); setMsg('Saving…'); },
    mutationFn: async (next) => {
      const old = new Map((items.data || []).map((i) => [i.id, i]));
      await Promise.all(next.filter((i) => old.get(i.id)?.order_no !== i.order_no).map((i) => api.update('lt_agenda_items', i.id, { order_no: i.order_no })));
    },
    onSuccess: () => setMsg('Order saved.'),
    onError: (e) => setMsg(`Could not save: ${e.message}`),
    onSettled: refresh,
  });
  const commit = (ls) => persist.mutate(ls.flat().map((i, n) => ({ ...i, order_no: n + 1 })));
  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const ls = lists();
    const li = ls.findIndex((l) => l.some((i) => i.id === active.id));
    if (li < 0 || !ls[li].some((i) => i.id === over.id)) return;
    ls[li] = arrayMove(ls[li], ls[li].findIndex((i) => i.id === active.id), ls[li].findIndex((i) => i.id === over.id));
    commit(ls);
  };
  const onMove = (item, d) => {
    const ls = lists();
    const li = ls.findIndex((l) => l.some((i) => i.id === item.id));
    const i = ls[li].findIndex((x) => x.id === item.id);
    ls[li] = arrayMove(ls[li], i, i + d);
    commit(ls);
  };
  const save = useMutation({
    onSuccess: () => { setDlg(null); refresh(); },
    mutationFn: async ({ id, section, v }) => {
      const body = {
        section,
        ref_no: v.ref_no || null,
        source: v.source || null,
        title: v.title || null,
        measure: v.measure || null,
        subitems: v.subitems || '[]',
        birthday_video: v.birthday_video || null,
      };
      if (id) return api.update('lt_agenda_items', id, body);
      return api.create('lt_agenda_items', { ...body, session: sid, result: 'pending', order_no: Math.max(0, ...(items.data || []).map((i) => i.order_no)) + 1 });
    },
  });
  const standard = useMutation({
    onSuccess: refresh,
    mutationFn: async () => {
      let n = Math.max(0, ...(items.data || []).map((i) => i.order_no));
      for (const s of SECTIONS.filter((x) => !x.multi && !byKey[x.key].length)) {
        await api.create('lt_agenda_items', {
          session: sid,
          section: s.key,
          result: 'pending',
          order_no: ++n,
          title: s.key === 'approval_of_minutes' && prev.data ? `Approval of the journal of proceedings and minutes of the previous session held last ${longDate(prev.data.date)}.` : null,
        });
      }
    },
  });
  const remove = useMutation({ mutationFn: (id) => api.remove('lt_agenda_items', id), onSuccess: () => { setDel(null); refresh(); } });
  const publish = useMutation({
    onSuccess: refresh,
    mutationFn: async (to) => {
      await api.update('lt_sessions', sid, { status: to });
      if (to === 'agenda_published') {
        const us = (await api.items('lt_members', { sort: 'sort_order', limit: -1 })).data.filter((m) => m.user && m.status === 'active');
        await Promise.all(us.map((m) => api.notify({ recipient: rid(m.user), subject: 'Agenda published', message: `The agenda for Session ${session.session_no} is available.`, collection: 'lt_sessions', item: sid }).catch(() => {})));
      }
    },
  });
  const used = useMemo(() => new Set(mids), [mids]);
  const published = session.status === 'agenda_published';
  if (items.isLoading) return <Loading />;
  const missingStd = SECTIONS.some((s) => !s.multi && !byKey[s.key].length);
  let group = null;
  const renderSec = (s) => {
    const list = byKey[s.key];
    const head = s.group ? s.num : letterOf(s);
    return (
      <section key={s.key} className={`asec ${s.group ? 'nested' : ''}`} aria-label={s.label}>
        <div className="asec-h">
          <h3><span className="ltr">{head}</span> {s.label}</h3>
          {canEdit && s.multi && <button className="btn ghost sm" onClick={() => setDlg({ section: s.key })}><Plus size={14} /> Add</button>}
        </div>
        {list.length ? (
          <SortableContext items={list.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul className="alist">
              {list.map((i, n) => (
                <Row key={i.id} item={i} n={s.multi ? n + 1 : null} m={measures.get(rid(i.measure))} canEdit={canEdit} first={n === 0} last={n === list.length - 1} onMove={onMove} onEdit={(it) => setDlg({ section: s.key, item: it })} onRemove={setDel} />
              ))}
            </ul>
          </SortableContext>
        ) : <p className="muted small asec-empty">{s.multi ? 'No items yet.' : 'Not added yet.'}</p>}
      </section>
    );
  };
  return (
    <Card
      title="Agenda · Order of Business"
      subtitle="Follows the Notice of Session. Add the items for each part, drag to reorder, then publish so members can prepare."
      actions={(
        <span className="row">
          <span className="badge" style={{ '--c': published ? '#2f855a' : '#718096' }}>{published ? 'Published' : secOf(session.status).label}</span>
          <Link className="btn ghost sm" to={`/sessions/${sid}/notice`}><FileText size={14} /> Notice of Session</Link>
          {isStaff(role) && session.status === 'scheduled' && <button className="btn sm" disabled={publish.isPending || !ordered.length} onClick={() => publish.mutate('agenda_published')}>Publish agenda</button>}
          {isStaff(role) && published && <button className="btn ghost sm" disabled={publish.isPending} onClick={() => publish.mutate('scheduled')}>Unpublish</button>}
        </span>
      )}
    >
      {canEdit && missingStd && (
        <div className="workflow-note ok">
          <FileText size={16} />
          <span>Start from the standard Order of Business: Call to Order, Prayer, hymns, Roll Call, approvals, hours, Announcement and Adjournment.</span>
          <button className="btn sm" style={{ marginLeft: 'auto' }} disabled={standard.isPending} onClick={() => standard.mutate()}>Load standard items</button>
        </div>
      )}
      <ErrorMsg error={remove.error || publish.error || standard.error} />
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        {SECTIONS.map((s) => {
          const out = [];
          if (s.group && s.group !== group) { group = s.group; out.push(<h2 className="grp" key={`g-${s.group}`}><span className="ltr">{letterOf(s)}</span> {s.group}</h2>); }
          if (s.key === 'second_reading') out.push(<h3 className="sub" key="bfd">2. Business for the Day</h3>);
          out.push(renderSec(s));
          return out;
        })}
        {extra.length > 0 && (
          <section className="asec">
            <h3>Other items</h3>
            <SortableContext items={extra.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              <ul className="alist">
                {extra.map((i, n) => (
                  <Row key={i.id} item={i} n={n + 1} m={measures.get(rid(i.measure))} canEdit={canEdit} first={n === 0} last={n === extra.length - 1} onMove={onMove} onEdit={(it) => setDlg({ section: it.section, item: it })} onRemove={setDel} />
                ))}
              </ul>
            </SortableContext>
          </section>
        )}
      </DndContext>
      <p className="muted small" aria-live="polite">{canEdit ? msg || 'Drag the handle or use the arrows to reorder within a part.' : ''}</p>
      <Dialog
        open={!!dlg}
        onClose={() => setDlg(null)}
        title={dlg?.item ? `Edit agenda item` : `Add agenda item`}
        subtitle={dlg ? secOf(dlg.section).label : ''}
      >
        {dlg && (
          <ItemForm
            key={dlg.item?.id ?? dlg.section}
            sec={secOf(dlg.section)}
            item={dlg.item}
            used={used}
            busy={save.isPending}
            error={save.error}
            onCancel={() => setDlg(null)}
            onSave={(v) => save.mutate({ id: dlg.item?.id, section: dlg.section, v })}
          />
        )}
      </Dialog>
      <Dialog open={!!del} onClose={() => setDel(null)} title="Remove agenda item?" subtitle={`Session ${session.session_no}`}>
        <p>Remove <strong>{del ? itemText(del, measures.get(rid(del.measure))) : ''}</strong> from this session's Order of Business?</p>
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={() => setDel(null)}>Cancel</button>
          <button type="button" className="btn danger" disabled={remove.isPending} onClick={() => remove.mutate(del.id)}>Remove item</button>
        </div>
      </Dialog>
    </Card>
  );
}
