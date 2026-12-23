import { memo, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CornerUpLeft, FileText, GripVertical, Pencil, Plus, Trash2, Zap, Monitor, Smartphone, MousePointer, Keyboard, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { STATUS, isStaff } from '../lib/workflow';
import { SECTIONS, SUGGEST, buildAgendaTree, flattenAgendaTree, formatSubitems, itemText, letterOf, longDate, parseSubitems, rid, secOf, sortItems, subitemsOf } from '../lib/agendaSections';
import { Card, Dialog, ErrorMsg, Loading, StatusBadge } from './ui';
import RelSelect from './RelSelect';

const NONDRAFT = { status: { _in: Object.keys(STATUS).filter((s) => s !== 'draft') } };

function siblingList(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) return nodes;
    const found = siblingList(node.children || [], id);
    if (found) return found;
  }
  return null;
}

function findNode(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children || [], id);
    if (found) return found;
  }
  return null;
}

function removeNode(nodes, id) {
  for (let index = 0; index < nodes.length; index++) {
    if (nodes[index].id === id) return nodes.splice(index, 1)[0];
    const found = removeNode(nodes[index].children || [], id);
    if (found) return found;
  }
  return null;
}

function containsNode(node, id) {
  return node.id === id || (node.children || []).some((child) => containsNode(child, id));
}

function canNest(active, target) {
  return !!active && active.id !== target.id && active.section === target.section && !containsNode(active, target.id);
}

function agendaCollisionDetection(args) {
  const nestCollisions = pointerWithin(args).filter((collision) => String(collision.id).startsWith('nest:'));
  if (nestCollisions.length) {
    const area = (collision) => {
      const rect = args.droppableContainers.find((container) => String(container.id) === String(collision.id))?.rect.current;
      return rect ? rect.width * rect.height : Infinity;
    };
    return [nestCollisions.reduce((best, collision) => (area(collision) < area(best) ? collision : best))];
  }
  return closestCenter(args);
}

const Row = memo(function Row({ item, n, index, level, siblings, m, measures, canEdit, onMove, onEdit, onRemove, onUnnest, isLiveMode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !canEdit });
  const { setNodeRef: setNestRef, isOver } = useDroppable({ id: `nest:${item.id}` });
  const label = itemText(item, m);
  const isActive = isLiveMode && m && (item.result === 'pending');
  return (
    <li ref={setNodeRef} className={`agenda-node${isActive ? ' live-active' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}>
      <div ref={setNestRef} className={`arow agenda-nest-target${isOver ? ' is-over' : ''}`} role="group" aria-label={`Agenda item drop target: ${label}`} title={`Drop a dragged item here to nest it under ${label}`}>
        {canEdit && <button type="button" className="drag" aria-label={`Drag to reorder: ${label.slice(0, 60)}`} {...attributes} {...listeners}><GripVertical size={18} /></button>}
        {(n || level > 0) && <span className="arow-n">{level === 0 ? `${n}.` : level % 2 ? `${String.fromCharCode(97 + (index % 26))}.` : `${index + 1}.`}</span>}
        <div className="grow">
          {m ? <Link to={`/measures/${m.id}`}>{label}</Link> : label} {m && <StatusBadge code={m.status} />}{' '}
          {item.result !== 'pending' && <span className="badge" style={{ '--c': '#2f855a' }}>{item.result}</span>}
          {subitemsOf(item).length > 0 && <span className="badge">Nested list</span>}
          {item.children?.length > 0 && <span className="badge">Parent · {item.children.length}</span>}
          {item.birthday_video && <span className="badge">Looped birthday video</span>}
          {isActive && <span className="badge live-dot"><Zap size={12} /> Live</span>}
        </div>
        {canEdit && (
          <div className="row action-buttons">
            {level > 0 && <button type="button" className="icon-btn touch-target" aria-label="Move to top level" title="Move to top level" onClick={() => onUnnest(item)}><CornerUpLeft size={16} /></button>}
            <button type="button" className="icon-btn touch-target" disabled={index === 0} aria-label="Move up" onClick={() => onMove(item, -1)}><ArrowUp size={16} /></button>
            <button type="button" className="icon-btn touch-target" disabled={index === siblings.length - 1} aria-label="Move down" onClick={() => onMove(item, 1)}><ArrowDown size={16} /></button>
            <button type="button" className="icon-btn touch-target" aria-label="Edit item" onClick={() => onEdit(item)}><Pencil size={15} /></button>
            <button type="button" className="icon-btn touch-target" aria-label="Remove item" onClick={() => onRemove(item)}><Trash2 size={15} /></button>
          </div>
        )}
      </div>
      {item.children?.length > 0 && (
        <SortableContext items={item.children.map((child) => child.id)} strategy={verticalListSortingStrategy}>
          <ul className="alist agenda-children">
            {item.children.map((child, childIndex) => (
              <Row key={child.id} item={child} index={childIndex} level={level + 1} siblings={item.children} m={measures.get(rid(child.measure))} measures={measures} canEdit={canEdit} onMove={onMove} onEdit={onEdit} onRemove={onRemove} onUnnest={onUnnest} isLiveMode={isLiveMode} />
            ))}
          </ul>
        </SortableContext>
      )}
    </li>
  );
});

function CollapsibleSection({ title, children, defaultOpen = true, keyPrefix = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="asec collapsible">
      <button type="button" className="asec-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h3>{title}</h3>
        <ChevronDown size={18} className={`chevron${!open ? ' closed' : ''}`} />
      </button>
      <div className={open ? 'asec-body' : 'asec-body closed'} style={{ overflow: 'hidden', maxHeight: open ? 'none' : '0', transition: 'max-height 0.25s ease' }}>
        {children}
      </div>
    </section>
  );
}

function ItemForm({ sec, item, used, measures, parentOptions, onSave, onCancel, busy, error }) {
  const [v, setV] = useState({
    ref_no: item?.ref_no || '',
    source: item?.source || '',
    title: item?.title || '',
    measure: rid(item?.measure) || '',
    subitems: formatSubitems(item?.subitems),
    birthday_video: rid(item?.birthday_video) || '',
    parent_item: rid(item?.parent_item) || '',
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
  const set = (k) => (e) => setV((current) => ({ ...current, [k]: e.target.value }));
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
        onSave({ ...v, subitems: parseSubitems(v.subitems) });
      } catch (err) {
        setFormError(err);
      }
    }}>
      {sec.multi && (
        <label className="span2">
          Link legislative measure (optional)
          <RelSelect collection="lt_measures" labelField="reference_no" sub="title" filter={NONDRAFT} value={v.measure} onChange={(x) => setV((current) => ({ ...current, measure: x }))} />
          <span className="field-hint">Linking a measure lets Live Mode record readings, votes, and status updates automatically.</span>
        </label>
      )}
      <label className="span2" style={{ display: 'none' }}>
        Parent agenda item (optional)
        <select value={v.parent_item} onChange={set('parent_item')}>
          <option value="">Top-level item</option>
          {parentOptions.map((parent) => (
            <option key={parent.id} value={parent.id}>{itemText(parent, measures.get(rid(parent.measure)))}</option>
          ))}
        </select>
      </label>
      {(sug.data || []).length > 0 && (
        <div className="sugg span2">
          <span className="muted small">Ready for this section:</span>
          {sug.data.map((m) => (
            <button type="button" key={m.id} className="btn ghost sm" title={m.title} onClick={() => setV((current) => ({ ...current, measure: m.id, title: current.title || m.title }))}>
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
        <textarea rows={5} required={sec.multi && !v.measure} value={v.title} placeholder={sec.multi ? 'e.g. Endorsement received … and dated … from …, re: …' : sec.label} onChange={set('title')} />
      </label>
      {/* {sec.multi && (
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
      )} */}
      <label className="span2">
        Optional birthday video (loops during live session)
        <input type="file" accept="video/*" onChange={uploadVideo} />
        {v.birthday_video && (
          <span className="row">
            <span className="field-hint">Video uploaded.</span>
            <button type="button" className="btn ghost sm" onClick={() => setV((current) => ({ ...current, birthday_video: '' }))}>Remove video</button>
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
  const persistError = useRef('');
  const orderMutationKey = ['agenda-order', sid];
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const refresh = () => ['crud', 'live', 'crud-one', 'crud-enrich', 'insight'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const measures = useMemo(() => new Map((ms.data || []).map((m) => [m.id, m])), [ms.data]);
  const ordered = useMemo(() => sortItems(items.data || []), [items.data]);
  const tree = useMemo(() => buildAgendaTree(ordered), [ordered]);
  const byKey = useMemo(() => Object.fromEntries(SECTIONS.map((s) => [s.key, tree.filter((i) => i.section === s.key)])), [tree]);
  const extra = useMemo(() => tree.filter((i) => !SECTIONS.some((s) => s.key === i.section)), [tree]);

  const persist = useMutation({
    mutationKey: orderMutationKey,
    scope: { id: `agenda-order-${sid}` },
    onMutate: async ({ next }) => {
      await qc.cancelQueries({ queryKey: key, exact: true });
      qc.setQueryData(key, { data: next });
      setMsg('Saving…');
    },
    mutationFn: async ({ updates }) => Promise.all(updates.map(({ id, order_no, parent_item }) => api.update('lt_agenda_items', id, { order_no, parent_item: parent_item || null }))),
    onError: (e) => { persistError.current = e.message; setMsg(`Could not save: ${e.message}`); },
    onSettled: async () => {
      if (qc.isMutating({ mutationKey: orderMutationKey }) !== 1) return;
      const error = persistError.current;
      persistError.current = '';
      await qc.invalidateQueries({ queryKey: key, exact: true });
      setMsg(error ? `Could not save: ${error}` : 'Order saved.');
    },
  });
  const commit = (nextTree) => {
    const old = new Map((items.data || []).map((item) => [item.id, item]));
    const next = flattenAgendaTree(nextTree).map((item, index) => ({ ...item, order_no: index + 1 }));
    const updates = next.filter((item) => (
      old.get(item.id)?.order_no !== item.order_no
      || rid(old.get(item.id)?.parent_item) !== rid(item.parent_item)
    ));
    persist.mutate({ next, updates });
  };
  const onDragEnd = ({ active, over }) => {
    if (!over) return;
    if (active.id === over.id) return;
    const nextTree = buildAgendaTree(items.data || []);
    if (String(over.id).startsWith('nest:')) {
      const targetId = String(over.id).slice(5);
      const dragged = findNode(nextTree, active.id);
      const target = findNode(nextTree, targetId);
      if (!dragged || !target || !canNest(dragged, target)) {
        setMsg('Choose a different item in the same section; an item cannot be nested under itself or its descendants.');
        return;
      }
      const moved = removeNode(nextTree, active.id);
      moved.parent_item = target.id;
      target.children.push(moved);
      commit(nextTree);
      return;
    }
    const from = siblingList(nextTree, active.id);
    const to = siblingList(nextTree, over.id);
    if (!from || from !== to) return;
    const oldIndex = from.findIndex((item) => item.id === active.id);
    const newIndex = from.findIndex((item) => item.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) {
      from.splice(0, from.length, ...arrayMove(from, oldIndex, newIndex));
      commit(nextTree);
    }
  };
  const onMove = (item, direction) => {
    const nextTree = buildAgendaTree(items.data || []);
    const siblings = siblingList(nextTree, item.id);
    if (!siblings) return;
    const index = siblings.findIndex((node) => node.id === item.id);
    const nextIndex = index + direction;
    if (index >= 0 && nextIndex >= 0 && nextIndex < siblings.length) {
      siblings.splice(0, siblings.length, ...arrayMove(siblings, index, nextIndex));
      commit(nextTree);
    }
  };
  const onUnnest = (item) => {
    const nextTree = buildAgendaTree(items.data || []);
    const moved = removeNode(nextTree, item.id);
    if (!moved) return;
    moved.parent_item = null;
    nextTree.push(moved);
    commit(nextTree);
  };
  const save = useMutation({
    scope: { id: `agenda-order-${sid}` },
    onSuccess: () => { setDlg(null); refresh(); },
    mutationFn: async ({ id, section, v }) => {
      const body = {
        section,
        parent_item: v.parent_item || null,
        ref_no: v.ref_no || null,
        source: v.source || null,
        title: v.title || null,
        measure: v.measure || null,
        subitems: JSON.stringify(v.subitems || []),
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
  const isLiveMode = session.status === 'ongoing';
  if (items.isLoading) return <Loading />;
  const missingStd = SECTIONS.some((s) => !s.multi && !byKey[s.key].length);
  let group = null;
  const renderSec = (s) => {
    const list = byKey[s.key];
    const head = s.group ? s.num : letterOf(s);
    const content = (
      <>
        {list.length ? (
          <SortableContext items={list.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul className="alist">
              {list.map((i, n) => (
                <Row key={i.id} item={i} n={s.multi ? n + 1 : null} index={n} level={0} siblings={list} m={measures.get(rid(i.measure))} measures={measures} canEdit={canEdit} onMove={onMove} onEdit={(it) => setDlg({ section: s.key, item: it })} onRemove={setDel} onUnnest={onUnnest} isLiveMode={isLiveMode} />
              ))}
            </ul>
          </SortableContext>
        ) : <p className="muted small asec-empty">{s.multi ? 'No items yet.' : 'Not added yet.'}</p>}
        {canEdit && s.multi && <button className="btn ghost sm" onClick={() => setDlg({ section: s.key })}><Plus size={14} /> Add</button>}
      </>
    );
    return (
      <CollapsibleSection key={s.key} title={<><span className="ltr">{head}</span> {s.label}</>} defaultOpen={!s.group}>
        {content}
      </CollapsibleSection>
    );
  };
  return (
    <Card
      title="Agenda · Order of Business"
      subtitle="Follows the Notice of Session. Drag a row to reorder it, or drop it onto another item's text in the same section to make it a sub-item. Publish so members can prepare."
      actions={(
        <span className="row" style={{ flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          {isLiveMode && <span className="badge live-indicator"><Zap size={14} /> Live Session</span>}
          <span className="badge" style={{ '--c': published ? '#2f855a' : '#718096' }}>{published ? 'Published' : secOf(session.status).label}</span>
          <Link className="btn ghost sm" to={`/sessions/${sid}/notice`}><FileText size={14} /> Notice of Session</Link>
          {isStaff(role) && session.status === 'scheduled' && <button className="btn sm" disabled={publish.isPending || !ordered.length} onClick={() => publish.mutate('agenda_published')}>Publish agenda</button>}
          {isStaff(role) && published && <button className="btn ghost sm" disabled={publish.isPending} onClick={() => publish.mutate('scheduled')}>Unpublish</button>}
          {isStaff(role) && isLiveMode && <Link className="btn primary sm" to={`/sessions/${sid}/live`}><Monitor size={14} /> Go to Live Session</Link>}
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
      <DndContext
        sensors={sensors}
        collisionDetection={agendaCollisionDetection}
        onDragEnd={onDragEnd}
      >
        {SECTIONS.map((s) => {
          const out = [];
          if (s.group && s.group !== group) { group = s.group; out.push(<h2 className="grp" key={`g-${s.group}`}><span className="ltr">{letterOf(s)}</span> {s.group}</h2>); }
          if (s.key === 'second_reading') out.push(<h3 className="sub" key="bfd">2. Business for the Day</h3>);
          out.push(renderSec(s));
          return out;
        })}
        {extra.length > 0 && (
          <CollapsibleSection title="Other items" defaultOpen={true}>
            <SortableContext items={extra.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              <ul className="alist">
                {extra.map((i, n) => (
                  <Row key={i.id} item={i} n={n + 1} index={n} level={0} siblings={extra} m={measures.get(rid(i.measure))} measures={measures} canEdit={canEdit} onMove={onMove} onEdit={(it) => setDlg({ section: it.section, item: it })} onRemove={setDel} onUnnest={onUnnest} isLiveMode={isLiveMode} />
                ))}
              </ul>
            </SortableContext>
          </CollapsibleSection>
        )}
      </DndContext>
      <p className="muted small" aria-live="polite">{canEdit ? msg || "Drag the handle to reorder. Drop onto an item's text to nest it; use the return arrow to move a child back to the top level." : ''}</p>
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
            measures={measures}
            parentOptions={ordered.filter((candidate) => (
              candidate.section === dlg.section
              && candidate.id !== dlg.item?.id
              && !findNode(dlg.item ? [dlg.item] : [], candidate.id)
            ))}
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
