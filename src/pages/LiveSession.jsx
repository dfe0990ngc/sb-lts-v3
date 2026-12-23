import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Circle, CircleDot, Maximize2, Minimize2, Monitor, Play, Plus, Users } from 'lucide-react';
import { api, fileUrl } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, Dialog, ErrorMsg, Loading, MemberAvatar, StatusBadge } from '../components/ui';
import RelSelect from '../components/RelSelect';
import VoteGrid from '../components/VoteGrid';
import { ACTIONS, CREED, POSITION_LABEL, READING, buildAgendaTree, flattenAgendaTree, itemText, ordinal, rid, secOf, tag, clock, longDate } from '../lib/agendaSections';
import { nextSteps } from '../lib/workflow';

const ATT = ['present', 'late', 'absent', 'excused'];
const RES = { approved: 'passed', referred: 'referred', deferred: 'deferred', disapproved: 'deferred' };
const nice = (s) => String(s || '').replace(/_/g, ' ');
const plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const memberSortOrder = (member) => {
  const value = Number(member?.sort_order);
  return Number.isFinite(value) ? value : 999;
};

// Live mode: full-page & projector-fullscreen Order of Business runner with roll call, inline voting, readings, and committee referral.
export default function LiveSession() {
  const { id } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const stageRef = useRef(null);
  const projected = new URLSearchParams(window.location.search).get('projection') === '1';

  const [note, setNote] = useState('');
  const [focus, setFocus] = useState(null);
  const [votes, setVotes] = useState(false);
  const [showAtt, setShowAtt] = useState(false);
  const [rem, setRem] = useState('');
  const [refer, setRefer] = useState(null);
  const [due, setDue] = useState({ committee: '', date: plus(15), remarks: '' });
  const [addFloor, setAddFloor] = useState(null);
  const [isFs, setIsFs] = useState(false);
  const [projector, setProjector] = useState(true);
  const [fsNote, setFsNote] = useState('');
  const [projectionExited, setProjectionExited] = useState(
    projected && window.localStorage.getItem(`lt-live-exit-${id}`) === '1'
  );
  const [ceremony, setCeremony] = useState(null);
  const [ceremonyPathIndex, setCeremonyPathIndex] = useState(0);
  const lastAutoCeremonyRef = useRef(null);

  const ceremonies = [
    {
      id: 'prayer',
      label: 'Prayer',
      paths: ['/start-session-vids/prayer.mp4', '/start-session-vids/prayer.webm', '/start-session-vids/prayer.mov'],
    },
    {
      id: 'national-anthem',
      label: 'National Anthem',
      paths: ['/start-session-vids/national-anthem.mp4', '/start-session-vids/national-anthem.webm', '/start-session-vids/national_anthem.mp4', '/start-session-vids/national anthem.mp4'],
    },
    {
      id: 'provincial-hymn',
      label: 'Provincial Hymn',
      paths: ['/start-session-vids/provincial-hymn.mp4', '/start-session-vids/provincial-hymn.webm', '/start-session-vids/provincial_hymn.mp4', '/start-session-vids/provincial hymn.mp4'],
    },
    {
      id: 'municipal-hymn',
      label: 'Municipal Hymn',
      paths: ['/start-session-vids/municipal-hymn.mp4', '/start-session-vids/municipal-hymn.webm', '/start-session-vids/municipal_hymn.mp4', '/start-session-vids/municipal hymn.mp4'],
    },
  ];

  const [s, att, agenda, members] = useQueries({
    queries: [
      { queryKey: ['live', id, 'session'], queryFn: () => api.item('lt_sessions', id) },
      { queryKey: ['live', id, 'att'], queryFn: () => api.items('lt_attendance', { filter: { session: { _eq: id } }, limit: -1, sort: 'member.sort_order' }) },
      { queryKey: ['live', id, 'agenda'], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: id } }, sort: 'order_no', limit: -1 }) },
      { queryKey: ['live', 'members'], queryFn: () => api.items('lt_members', { filter: { status: { _eq: 'active' } }, sort: 'sort_order', limit: -1 }) },
    ],
  });

  const mids = [...new Set((agenda.data?.data || []).map((i) => rid(i.measure)).filter(Boolean))].sort();
  const measures = useQuery({
    queryKey: ['live', 'measures', mids.join(',')],
    enabled: mids.length > 0,
    queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, fields: '*,author.full_name,author.user', limit: -1 }),
  });

  const invalidate = () => ['live', 'crud', 'measures', 'measure', 'history', 'insight', 'crud-enrich', 'votes'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const act = useMutation({ mutationFn: (fn) => fn(), onSuccess: invalidate });

  const ses = s.data?.data;
  const rows = att.data?.data || [];
  const agendaTree = buildAgendaTree(agenda.data?.data || []);
  const items = flattenAgendaTree(agendaTree);
  const itemDepths = new Map();
  const setItemDepths = (nodes, depth = 0) => nodes.forEach((node) => {
    itemDepths.set(node.id, depth);
    setItemDepths(node.children || [], depth + 1);
  });
  setItemDepths(agendaTree);
  const ms = measures.data?.data || [];
  const all = members.data?.data || [];

  const cur = items.find((i) => i.id === focus) || items.find((i) => i.result === 'pending') || items[items.length - 1] || null;
  const projectedIdentity = projected && (
    projectionExited ||
    ['completed', 'cancelled'].includes(ses?.status)
  );

  useEffect(() => {
    if (!('BroadcastChannel' in window)) return undefined;
    const channel = new BroadcastChannel(`live-session-${id}`);
    let onStorage = null;
    if (projected) {
      channel.onmessage = (event) => {
        if (event.data?.type === 'focus') {
          setFocus(event.data.id);
        }
        if (event.data?.type === 'exit') setProjectionExited(true);
        if (event.data?.type === 'attendance') {
          qc.invalidateQueries({ queryKey: ['live', id, 'att'] });
        }
      };
      onStorage = (event) => {
        if (event.key === `lt-live-exit-${id}`) setProjectionExited(event.newValue === '1');
        if (event.key === `lt-live-attendance-${id}`) {
          qc.invalidateQueries({ queryKey: ['live', id, 'att'] });
        }
      };
      window.addEventListener('storage', onStorage);
    } else {
      channel.postMessage({ type: 'focus', id: cur?.id || null });
    }
    return () => {
      channel.close();
      if (onStorage) window.removeEventListener('storage', onStorage);
    };
  }, [id, projected, cur?.id]);

  // Sync remarks and auto-show VoteGrid on 3rd Reading when active item changes
  useEffect(() => {
    setRem(cur?.remarks || '');
    setVotes(cur?.section === 'third_reading');
  }, [cur?.id]);

  useEffect(() => {
    if (!cur || !projected || !isFs) return;
    if (cur.birthday_video) {
      if (lastAutoCeremonyRef.current === cur.id) return;
      lastAutoCeremonyRef.current = cur.id;
      playCeremony({ id: cur.id, label: 'Birthday video', src: fileUrl(cur.birthday_video), loop: true });
      return;
    }
    const ceremonyItem = ceremonies.find((item) => item.id.replaceAll('-', '_') === cur.section);
    if (!ceremonyItem || lastAutoCeremonyRef.current === cur.id) return;
    lastAutoCeremonyRef.current = cur.id;
    playCeremony(ceremonyItem);
  }, [cur?.id, cur?.section, cur?.birthday_video, projected, isFs]);

  useEffect(() => {
    if (!projected || !cur) return;
    const isCeremonyItem = !!cur.birthday_video || ceremonies.some((item) => item.id.replaceAll('-', '_') === cur.section);
    if (!isCeremonyItem) setCeremony(null);
  }, [cur?.id, cur?.section, cur?.birthday_video, projected]);

  // Keep fullscreen state in sync when user presses Esc or toggles projector fullscreen
  useEffect(() => {
    const onFsChange = () => setIsFs(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onFsChange);
    onFsChange();
    if (projected && stageRef.current?.requestFullscreen) {
      stageRef.current.requestFullscreen().catch(() => {
        // The projection window remains usable in windowed mode; ceremony videos stay disabled until fullscreen.
      });
    }
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [projected]);

  const idx = cur ? items.indexOf(cur) : -1;
  const done = items.filter((i) => i.result !== 'pending').length;
  const sec = cur ? secOf(cur.section) : null;
  const m = cur && ms.find((x) => x.id === rid(cur.measure));

  // Keyboard shortcuts for live session navigation and actions
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore if user is typing in an input, textarea, or select
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (idx < items.length - 1) {
          e.preventDefault();
          setFocus(items[idx + 1].id);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (idx > 0) {
          e.preventDefault();
          setFocus(items[idx - 1].id);
        }
      } else if (e.key === 'v' || e.key === 'V') {
        if (m) {
          e.preventDefault();
          setVotes((v) => !v);
        }
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setShowAtt((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [idx, items, m, projected]);

  const toggleFullscreen = async () => {
    setFsNote('');
    try {
      if (document.fullscreenElement === stageRef.current) {
        await document.exitFullscreen();
      } else if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      } else {
        setFsNote('Fullscreen mode is not supported by this browser. Press F11 to display full screen on the projector.');
      }
    } catch {
      setFsNote('Fullscreen request was blocked by the embed frame. Open this app in its own browser tab or press F11 for projector fullscreen.');
    }
  };

  const openProjectorWindow = async () => {
    setFsNote('');
    window.localStorage.removeItem(`lt-live-exit-${id}`);
    const width = window.screen?.availWidth || 1280;
    const height = window.screen?.availHeight || 720;
    const popup = window.open(
      `${window.location.pathname}?projection=1`,
      'lt-live-projector',
      `popup=yes,width=${width},height=${height},left=${window.screenX || 0},top=${window.screenY || 0}`,
    );
    if (!popup) {
      setFsNote('The projector window was blocked. Allow pop-ups for this app, then try again.');
      return;
    }
    popup.focus();

    try {
      if (navigator.getScreenDetails) {
        const screens = await navigator.getScreenDetails();
        const external = screens.screens.find((screen) => !screen.isPrimary);
        if (external) {
          popup.moveTo(external.left, external.top);
          popup.resizeTo(external.width, external.height);
        }
      }
    } catch {
      // Window placement is optional and the popup still opens on the current display.
    }
  };

  const playCeremony = async (item) => {
    setCeremony(item);
    setCeremonyPathIndex(0);
    if (document.fullscreenElement !== stageRef.current && stageRef.current?.requestFullscreen) {
      try {
        await stageRef.current.requestFullscreen();
      } catch {
        // The fixed full-screen ceremony view still fills the available stage.
      }
    }
  };

  const closeCeremony = () => {
    setCeremony(null);
    setCeremonyPathIndex(0);
  };

  if ([s, att, agenda, members].some((q) => q.isLoading) || (mids.length > 0 && measures.isLoading)) {
    return <div className="live-stage"><Loading /></div>;
  }

  const attOf = new Map(rows.map((a) => [rid(a.member), a.status]));
  // Under Philippine LGC, Vice-Mayor, SB Members, and Ex-Officio (LNB, IPMR & SK) count toward quorum; Secretary does not.
  const votingMembers = all
    .filter((m) => m.position !== 'secretary')
    .sort((a, b) => (
      memberSortOrder(a) - memberSortOrder(b)
      || String(a.full_name || '').localeCompare(String(b.full_name || ''), undefined, { numeric: true })
      || String(a.id || '').localeCompare(String(b.id || ''))
    ));
  const need = Math.floor(votingMembers.length / 2) + 1;
  const present = votingMembers.filter((m) => ['present', 'late'].includes(attOf.get(m.id))).length;
  const quorum = votingMembers.length > 0 && present >= need;

  const mark = (member, status) => act.mutate(async () => {
    const r = rows.find((a) => rid(a.member) === member);
    const saved = r
      ? await api.update('lt_attendance', r.id, { status })
      : await api.create('lt_attendance', { session: id, member, status });
    const payload = { type: 'attendance', member, status };
    window.localStorage.setItem(`lt-live-attendance-${id}`, JSON.stringify({ ...payload, updatedAt: Date.now() }));
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(`live-session-${id}`);
      channel.postMessage(payload);
      channel.close();
    }
    return saved;
  });

  const markAllPresent = () => act.mutate(async () => {
    await Promise.all(
      votingMembers
        .map(async (x) => {
          const r = rows.find((a) => rid(a.member) === x.id);
          return r
            ? api.update('lt_attendance', r.id, { status: 'present' })
            : api.create('lt_attendance', { session: id, member: x.id, status: 'present' });
        })
    );
    const payload = { type: 'attendance', allPresent: true };
    window.localStorage.setItem(`lt-live-attendance-${id}`, JSON.stringify({ ...payload, updatedAt: Date.now() }));
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(`live-session-${id}`);
      channel.postMessage(payload);
      channel.close();
    }
    setNote('Marked remaining members as present.');
  });

  const setStatus = (status) => act.mutate(async () => {
    await api.update('lt_sessions', id, { status });
    setNote(`Session status updated to ${nice(status)}.`);
  });

  const advanceNextPending = (completedId) => {
    const curIndex = items.findIndex((x) => x.id === completedId);
    const after = items.slice(curIndex + 1).find((x) => x.result === 'pending');
    const anyPending = after || items.find((x) => x.id !== completedId && x.result === 'pending');
    setFocus(anyPending ? anyPending.id : null);
  };

  const record = (item, result) => act.mutate(async () => {
    const sc = secOf(item.section);
    const meas = ms.find((x) => x.id === rid(item.measure));

    // Automatically transition scheduled/published session to ongoing when work starts
    if (['scheduled', 'agenda_published'].includes(ses.status)) {
      await api.update('lt_sessions', id, { status: 'ongoing' });
    }

    // Validate votes before approving/disapproving on Third Reading
    if (meas && item.section === 'third_reading' && ['approved', 'disapproved'].includes(result)) {
      const existingVotes = (await api.items('lt_votes', {
        filter: { measure: { _eq: meas.id }, session: { _eq: id }, reading_no: { _eq: 3 } },
        limit: 1,
      })).data;
      if (!existingVotes.length) {
        throw new Error('Record member votes on the Roll Call Vote Sheet below before approving or disapproving on Third Reading.');
      }
    }

    await api.update('lt_agenda_items', item.id, { result, remarks: rem || null });
    let msg = `Recorded "${nice(result)}" for ${sc.label}.`;

    if (meas) {
      const readingNo = READING[item.section];
      if (readingNo && RES[result]) {
        await api.create('lt_measure_readings', { measure: meas.id, reading_no: readingNo, session: id, result: RES[result], remarks: rem || null });
      }

      const advanceStep = async (targetMeasure, to, stepRemarks) => {
        if (!nextSteps(targetMeasure).includes(to)) return [targetMeasure, false];
        await api.advanceMeasure({ m: targetMeasure, to, remarks: stepRemarks, user });
        const refreshed = (await api.item('lt_measures', meas.id, { fields: '*,author.full_name,author.user' })).data;
        return [refreshed || { ...targetMeasure, status: to }, true];
      };

      let curM = meas;
      let transitioned = false;

      if (curM.status === 'deferred' && !['deferred', 'withdrawn'].includes(result)) {
        const restoredStatus = curM.deferred_from_status || 'calendared';
        [curM, transitioned] = await advanceStep(curM, restoredStatus, rem || `Motion to reconsider approved in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} reconsidered and restored to ${nice(restoredStatus)}.`;
      }

      if (['deferred', 'withdrawn'].includes(result)) {
        [curM, transitioned] = await advanceStep(curM, result, rem || `Marked ${nice(result)} in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} marked ${nice(result)}.`;
      } else if (item.section === 'first_reading' && (result === 'referred' || result === 'noted')) {
        if (curM.status === 'under_review') {
          [curM] = await advanceStep(curM, 'calendared', `Calendared in Session ${ses.session_no}`);
        }
        [curM, transitioned] = await advanceStep(curM, 'first_reading', rem || `Session ${ses.session_no} — First Reading`);
        if (result === 'referred') {
          setRefer({ m: curM, item });
          msg = `${curM.reference_no} passed First Reading. Select committee for referral.`;
        } else {
          msg = `${curM.reference_no} updated to First Reading.`;
        }
      } else if (item.section === 'committee_reports' && result === 'approved') {
        [curM, transitioned] = await advanceStep(curM, 'committee_report', rem || `Committee report adopted in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} committee report adopted.`;
      } else if (item.section === 'second_reading' && result === 'approved') {
        if (curM.status === 'in_committee') {
          [curM] = await advanceStep(curM, 'committee_report', `Committee report taken up in Session ${ses.session_no}`);
        }
        [curM, transitioned] = await advanceStep(curM, 'second_reading', rem || `Passed on 2nd Reading in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} passed Second Reading.`;
      } else if (item.section === 'third_reading' && result === 'approved') {
        if (curM.status === 'committee_report') {
          [curM] = await advanceStep(curM, 'second_reading', `Passed 2nd Reading in Session ${ses.session_no}`);
        }
        if (curM.status === 'second_reading') {
          [curM] = await advanceStep(curM, 'third_reading', `Taken up on 3rd Reading in Session ${ses.session_no}`);
        }
        const finalTarget = curM.type === 'resolution' ? 'adopted' : 'approved';
        [curM, transitioned] = await advanceStep(curM, finalTarget, rem || `Approved on 3rd & Final Reading in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} approved on Third & Final Reading!`;
      } else if (item.section === 'third_reading' && result === 'disapproved') {
        if (curM.status === 'second_reading') {
          [curM] = await advanceStep(curM, 'third_reading', `Taken up on 3rd Reading in Session ${ses.session_no}`);
        }
        [curM, transitioned] = await advanceStep(curM, 'disapproved', rem || `Disapproved in Session ${ses.session_no}`);
        if (transitioned) msg = `${curM.reference_no} marked Disapproved.`;
      }

      if (!transitioned) {
        await api.logHistory({
          measure: curM.id,
          status: curM.status,
          action: `Session ${ses.session_no} · ${sc.label} (${nice(result)})`,
          remarks: rem || null,
          user,
        });
      }
    }

    setNote(msg);
    advanceNextPending(item.id);
  });

  const doRefer = (e) => {
    e.preventDefault();
    act.mutate(async () => {
      await api.create('lt_referrals', {
        measure: refer.m.id,
        committee: due.committee,
        date_referred: plus(0),
        date_due: due.date,
        recommendation: 'pending',
        status: 'open',
        remarks: due.remarks || null,
      });
      const fresh = (await api.item('lt_measures', refer.m.id, { fields: '*,author.full_name,author.user' })).data;
      if (nextSteps(fresh).includes('in_committee')) {
        await api.advanceMeasure({ m: fresh, to: 'in_committee', remarks: due.remarks || `Referred to committee in Session ${ses.session_no}`, user, logMovement: true });
      }
      setNote(`${refer.m.reference_no} referred to committee and document movement logged.`);
      setRefer(null);
      setDue({ committee: '', date: plus(15), remarks: '' });
    });
  };

  const saveFloorItem = (e) => {
    e.preventDefault();
    act.mutate(async () => {
      const nextOrder = Math.max(0, ...items.map((x) => x.order_no)) + 1;
      const created = await api.create('lt_agenda_items', {
        session: id,
        section: addFloor.section,
        order_no: nextOrder,
        title: addFloor.title,
        measure: addFloor.measure || null,
        result: 'pending',
      });
      setAddFloor(null);
      setFocus(created.data.id);
      setNote('Floor item added to the Order of Business.');
    });
  };

  const renderAttendanceList = () => (
    <>
      <div className="row between" style={{ marginTop: 0 }}>
        {/* <span className="muted small">{present} of {votingMembers.length} voting members present ({need} needed for quorum)</span> */}
        {!projected && present < votingMembers.length && (
          <button type="button" className="btn ghost sm" disabled={act.isPending} onClick={markAllPresent}>
            <Users size={14} /> Mark remaining present
          </button>
        )}
      </div>
      <ul className="list attendance-list">
        {votingMembers.map((x) => {
          const c = attOf.get(x.id);
          return (
            <li key={x.id}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <MemberAvatar member={x} size="sm" />
                <span>
                  <strong>{x.full_name}</strong>{' '}
                  <small className="muted">· {POSITION_LABEL[x.position] || nice(x.position)}</small>
                </span>
              </span>
              {projected ? (
                <span
                  className={`attendance-badge ${c || 'absent'}`}
                  role="status"
                  aria-label={`Attendance for ${x.full_name}: ${c || 'unmarked'}`}
                  style={{ marginRight: "auto", minWidth: 80, textAlign: 'center' }}
                >
                  {c || 'unmarked'}
                </span>
              ) : (
                <span className="seg" role="group" aria-label={`Attendance for ${x.full_name}`}>
                  {ATT.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className={a === 'present' ? 'yea' : a === 'late' ? 'abstain' : 'absent'}
                      aria-pressed={c === a}
                      disabled={act.isPending}
                      onClick={() => mark(x.id, a)}
                    >
                      {a}
                    </button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );

  return (
    <div ref={stageRef} className={`live-stage${projector ? ' projector' : ''}${projected ? ' projection-window' : ''}`}>
      {ceremony && (
        <div className="ceremony-overlay" role="dialog" aria-label={ceremony.label}>
          <video
            key={`${ceremony.id}-${ceremonyPathIndex}`}
            className="ceremony-video"
            src={ceremony.src || ceremony.paths[ceremonyPathIndex]}
            autoPlay
            playsInline
            controls
            loop={!!ceremony.loop}
            onEnded={ceremony.loop ? undefined : closeCeremony}
            onError={() => {
              if (ceremony.paths && ceremonyPathIndex < ceremony.paths.length - 1) {
                setCeremonyPathIndex((index) => index + 1);
              }
            }}
          />
          <button type="button" className="ceremony-close" onClick={closeCeremony} aria-label={`Close ${ceremony.label}`}>
            <Minimize2 size={18} /> Close
          </button>
        </div>
      )}
      {projected && (
        <header className="projection-header" aria-label="Session header">
          <div className="projection-header-inner">
            <img className="projection-logo projection-logo-municipal" src="/logos/municipal-logo.png" alt="Municipal seal" style={{scale: "1.1"}} />
            <img className="projection-logo projection-logo-sb" src="/logos/sb-logo.png" alt="Sangguniang Bayan seal" style={{scale: "1.5"}} />
          </div>
        </header>
      )}
      {!projected && <header className="live-bar">
        <div className="live-bar-title">
          <div className="live-bar-logos" aria-label="Municipal government logos">
            <img style={{ scale: '1.1'}} src="/logos/municipal-logo.png" alt="Municipal seal" />
            <img style={{scale: '1.5'}} src="/logos/sb-logo.png" alt="Sangguniang Bayan seal" />
            <img src="/logos/vmo-logo.png" alt="Vice Mayor's Office seal" />
          </div>
          <div>
            <h1>
              <span className="live-badge">{nice(ses.status)}</span>
              {nice(ses.type).replace(/^./, (c) => c.toUpperCase())} Session {ses.session_no}
            </h1>
            <small>
              {longDate(ses.date)} · {clock(ses.start_time) || 'Time TBA'} · {ses.venue || 'Session Hall'} · Progress: {done}/{items.length} · Quorum: {present}/{votingMembers.length}
            </small>
          </div>
        </div>
        <div className="row" style={{ margin: 0 }}>
          <button type="button" className="btn light sm" onClick={() => setShowAtt((v) => !v)}>
            <Users size={14} /> {quorum ? `Quorum Met (${present}/${need})` : `No Quorum (${present}/${need})`}
          </button>
          {ses.status !== 'ongoing' && ses.status !== 'completed' && (
            <button type="button" className="btn light sm" disabled={act.isPending} onClick={() => setStatus('ongoing')}>
              <Play size={14} /> Start session
            </button>
          )}
          {ses.status === 'ongoing' && (
            <button type="button" className="btn light sm" disabled={act.isPending} onClick={() => setStatus('completed')}>
              <Check size={14} /> Complete session
            </button>
          )}
          {ses.status === 'completed' && (
            <button type="button" className="btn light sm" disabled={act.isPending} onClick={() => setStatus('ongoing')}>
              Reopen session
            </button>
          )}
          <button type="button" className="btn light sm" onClick={openProjectorWindow}>
            <Monitor size={14} /> Open projector window
          </button>
          <button type="button" className="btn light sm" onClick={toggleFullscreen}>
            {isFs ? <><Minimize2 size={14} /> Exit full screen</> : <><Maximize2 size={14} /> Full screen</>}
          </button>
          <Link
            className="btn light sm"
            to={`/sessions/${id}`}
            onClick={() => {
              window.localStorage.setItem(`lt-live-exit-${id}`, '1');
              if ('BroadcastChannel' in window) {
                const channel = new BroadcastChannel(`live-session-${id}`);
                channel.postMessage({ type: 'exit' });
                channel.close();
              }
            }}
          >
            <ArrowLeft size={14} /> Exit live
          </Link>
        </div>
      </header>}

      <ErrorMsg error={act.error} />
      {fsNote && <p role="status" className="workflow-note"><span>{fsNote}</span></p>}
      {note && <p role="status" className="workflow-note ok"><Check size={16} /><span>{note}</span></p>}

      {showAtt && (
        <Card className={projected ? 'projection-attendance' : ''} title="Roll Call & Attendance" subtitle="Tap each member's status. Ex-officio LNB, IPMR & SK members count toward quorum.">
          {renderAttendanceList()}
        </Card>
      )}

      <div className="live-grid">
        <Card
          title="Order of Business"
          subtitle={`${done} of ${items.length} taken up`}
          className="live-list"
          actions={
            <button type="button" className="btn ghost sm" onClick={() => setAddFloor({ section: 'urgent_matter', title: '', measure: '' })}>
              <Plus size={14} /> Floor item
            </button>
          }
        >
          <div className="status-progress" style={{ width: '100%', marginBottom: 10 }} aria-hidden="true">
            <div className="line"><div style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
          </div>
          <ol className="live-items">
            {items.map((i) => {
              const sc = secOf(i.section);
              const on = cur?.id === i.id;
              const isDone = i.result !== 'pending';
              const depth = itemDepths.get(i.id) || 0;
              return (
                <li key={i.id} aria-level={depth + 1} className={depth ? 'agenda-live-child' : undefined} style={depth ? { marginLeft: depth * 18 } : undefined}>
                  <button type="button" className={on ? 'on' : ''} aria-current={on ? 'step' : undefined} onClick={() => setFocus(i.id)}>
                    <span className={`st ${isDone ? 'ok' : ''}`}>
                      {isDone ? <Check size={13} /> : on ? <CircleDot size={13} /> : <Circle size={13} />}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <b>{tag(sc)}</b> {sc.multi ? `${sc.label}: ${itemText(i, ms.find((x) => x.id === rid(i.measure))).slice(0, 62)}` : sc.label}
                    </span>
                    {isDone && <span className={`res-chip ${i.result === 'disapproved' || i.result === 'deferred' ? 'bad' : 'done'}`}>{i.result}</span>}
                  </button>
                </li>
              );
            })}
            {!items.length && <li className="muted small pad">No agenda items. Build the agenda on the session page or add a floor item.</li>}
          </ol>
        </Card>

        <div>
          {projectedIdentity ? (
            <Card className="projection-session-identity">
              <div className="projection-session-title">
                <h2>{ordinal(ses.session_no)} {nice(ses.type).replace(/^./, (c) => c.toUpperCase())} Session</h2>
                <p>{longDate(ses.date)}</p>
                {ses.venue && <small>{ses.venue}</small>}
              </div>
            </Card>
          ) : cur ? (
            <Card
              // title={`${tag(sec)} ${sec.label}`}
              subtitle={`Item ${idx + 1} of ${items.length}${cur.result !== 'pending' ? ` · Recorded: ${nice(cur.result)}` : ''}`}
              actions={cur.result !== 'pending' && <span className="badge" style={{ '--c': '#2f855a' }}>{nice(cur.result)}</span>}
            >
              <p className="lead projection-item-text">{itemText(cur, m)}</p>

              {m && (
                <div className="row" style={{ marginBottom: 12 }}>
                  <Link className="btn ghost sm" to={`/measures/${m.id}`} target="_blank" rel="noreferrer">{m.reference_no} — View measure</Link>
                  <StatusBadge code={m.status} />
                </div>
              )}

              {sec.key === 'councilors_creed' && (
                <div className="live-creed">
                  {/* <h4>THE COUNCILOR'S CREED</h4> */}
                  {CREED.map((c) => <p key={c}>{c}</p>)}
                </div>
              )}

              {sec.kind === 'rollcall' && (
                <div className={projected ? 'projection-attendance' : ''} style={{ margin: '12px 0' }}>
                  {/* <p className={`workflow-note ${quorum ? 'ok' : ''}`}>
                    <Check size={16} />
                    <span>
                      {quorum
                        ? `Quorum is established (${present} of ${votingMembers.length} voting members present; ${need} required).`
                        : `Quorum not yet met: ${present} of ${need} required voting members marked present.`}
                    </span>
                  </p> */}
                  {renderAttendanceList()}
                </div>
              )}

              <label style={{ marginTop: 10 }}>
                Floor / Minutes remarks (optional)
                <textarea rows={2} placeholder="Record motion mover, seconder, amendments, or floor notes…" value={rem} onChange={(e) => setRem(e.target.value)} />
              </label>

              <div className="row" style={{ marginTop: 12 }}>
                {(ACTIONS[sec.kind] || ACTIONS.business).map(([r, l]) => (
                  <button key={r} type="button" className={r === 'disapproved' || r === 'withdrawn' ? 'btn ghost' : 'btn'} disabled={act.isPending} onClick={() => record(cur, r)}>
                    {l}
                  </button>
                ))}
                {m && (
                  <button type="button" className="btn ghost" aria-expanded={votes} onClick={() => setVotes((v) => !v)}>
                    {votes ? 'Hide vote sheet' : 'Record roll-call votes'}
                  </button>
                )}
              </div>

              {m && votes && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                  <VoteGrid measureId={m.id} sessionId={id} readingNo={READING[cur.section] ?? 3} canEdit />
                </div>
              )}

              <div className="live-nav">
                <button type="button" className="btn ghost sm" disabled={idx <= 0} onClick={() => setFocus(items[idx - 1].id)}>
                  <ChevronLeft size={15} /> Previous item
                </button>
                <span className="muted small">Item {idx + 1} / {items.length}</span>
                <button type="button" className="btn ghost sm" disabled={idx >= items.length - 1} onClick={() => setFocus(items[idx + 1].id)}>
                  Next item <ChevronRight size={15} />
                </button>
              </div>
            </Card>
          ) : (
            <Card title="All items taken up">
              <p>{items.length ? 'The Order of Business is complete.' : 'There are no agenda items yet.'}</p>
              <div className="row">
                {ses.status === 'ongoing' && <button type="button" className="btn" onClick={() => setStatus('completed')}>Complete session</button>}
                <Link className="btn ghost" to="/documents">Upload approved minutes</Link>
              </div>
            </Card>
          )}
        </div>
      </div>

      {projected && (
        <footer className="projection-footer" aria-label="Session footer">
          <div className="projection-footer-wave" aria-hidden="true" />
          <img style={{textAlign: "right"}} className="projection-footer-logo" src="/logos/vmo-logo.png" alt="Vice Mayor's Office seal" />
          {/* <div className="projection-footer-content">
            <strong>OFFICE OF THE VICE MAYOR</strong>
            <span>Santa Cruz, Davao del Sur</span>
          </div>
          <div className="projection-footer-meta">
            <span>{clock(ses.start_time) || 'Time TBA'}</span>
            <span>Session {ses.session_no} · {nice(ses.status)}</span>
          </div> */}
        </footer>
      )}

      <Dialog
        open={!!refer}
        onClose={() => setRefer(null)}
        title="Refer measure to committee"
        subtitle={refer ? `${refer.m.reference_no} — ${refer.m.title}` : ''}
      >
        {refer && (
          <form className="form-grid" onSubmit={doRefer}>
            <label className="span2">
              Assigned committee *
              <RelSelect collection="lt_committees" labelField="name" required value={due.committee} onChange={(v) => setDue({ ...due, committee: v })} />
            </label>
            <label>
              Committee report due date *
              <input type="date" required value={due.date} onChange={(e) => setDue({ ...due, date: e.target.value })} />
            </label>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
              <button type="button" className="btn ghost sm" onClick={() => setDue({ ...due, date: plus(15) })}>+15 days</button>
              <button type="button" className="btn ghost sm" onClick={() => setDue({ ...due, date: plus(30) })}>+30 days</button>
            </div>
            <label className="span2">
              Referral instructions (optional)
              <textarea rows={2} placeholder="e.g. Conduct public hearing with concerned barangays and MTO…" value={due.remarks} onChange={(e) => setDue({ ...due, remarks: e.target.value })} />
            </label>
            <ErrorMsg error={act.error} />
            <div className="dlg-foot">
              <button type="button" className="btn ghost" onClick={() => setRefer(null)}>Skip for now</button>
              <button className="btn" disabled={act.isPending || !due.committee}>Create referral & log movement</button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={!!addFloor}
        onClose={() => setAddFloor(null)}
        title="Add floor / urgent item"
        subtitle={`Session ${ses.session_no} — Insert an item directly during the live session`}
      >
        {addFloor && (
          <form className="form-grid" onSubmit={saveFloorItem}>
            <label className="span2">
              Section *
              <select value={addFloor.section} onChange={(e) => setAddFloor({ ...addFloor, section: e.target.value })}>
                <option value="urgent_matter">Urgent Matter (Calendar 4)</option>
                <option value="unassigned_business">Unassigned Business (Calendar 3)</option>
                <option value="first_reading">First Reading and Referral</option>
                <option value="announcement">Announcement</option>
              </select>
            </label>
            <label className="span2">
              Linked measure (optional)
              <RelSelect collection="lt_measures" labelField="reference_no" sub="title" value={addFloor.measure} onChange={(v) => setAddFloor({ ...addFloor, measure: v })} />
            </label>
            <label className="span2">
              Item details *
              <textarea rows={3} required placeholder="Describe the urgent endorsement, motion, or floor item…" value={addFloor.title} onChange={(e) => setAddFloor({ ...addFloor, title: e.target.value })} />
            </label>
            <ErrorMsg error={act.error} />
            <div className="dlg-foot">
              <button type="button" className="btn ghost" onClick={() => setAddFloor(null)}>Cancel</button>
              <button className="btn" disabled={act.isPending}>Add to live agenda</button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
