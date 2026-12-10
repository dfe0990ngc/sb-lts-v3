import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ErrorMsg, Loading, MemberAvatar, PageHeading } from '../components/ui';
import { PARTS } from '../lib/resources';
import AgendaBuilder from '../components/AgendaBuilder';
import SessionFlow from '../components/SessionFlow';
import CrudPage from './CrudPage';
import { clock, longDate } from '../lib/agendaSections';

// Generic detail page: a record plus embedded CRUD tables for each of its `parts` (see resources.js).
export default function Parts({ res }) {
  const { id } = useParams(); const { role } = useAuth();
  const { data: rec, isLoading, error } = useQuery({ queryKey: ['crud-one', res.collection, id], queryFn: () => api.item(res.collection, id), select: (r) => r.data });
  if (isLoading) return <Loading />;
  if (error) return <ErrorMsg error={error} />;
  return (
    <>
      <Link className="back-link" to={res.path}><ArrowLeft size={15} /> {res.title}</Link>
      <PageHeading eyebrow={[res.group || 'Records', res.title]} title={res.titleOf(rec)} desc={res.flow === 'session' ? `${longDate(rec.date)} · ${clock(rec.start_time) || 'time to be set'} · ${rec.venue || 'venue to be set'}` : res.collection === 'lt_members' ? `${String(rec.position || '').replace(/_/g, ' ')}${rec.email ? ` · ${rec.email}` : ''}` : undefined}>
        {res.collection === 'lt_members' && <MemberAvatar member={rec} size="lg" />}
      </PageHeading>
      {res.insight && <res.insight id={id} rec={rec} />}
      {res.flow === 'session' && <SessionFlow session={rec} />}
      {res.parts.filter((p) => PARTS[p.cfg].roles.view.includes(role)).map((p) => (p.custom === 'agenda'
        ? <div id="agenda" key={p.cfg}><AgendaBuilder session={rec} /></div>
        : <CrudPage key={p.cfg} cfg={PARTS[p.cfg]} parent={{ key: p.key, id }} />))}
    </>
  );
}
