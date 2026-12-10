import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsk } from '../api/hooks';
import { Card, ErrorMsg } from '../components/ui';
import { AI_ENABLED } from '../config';

// Posts to the custom /lt-ask endpoint. Contract: { answer: string, sources: [{ id, title }] }
function Chat() {
  const [msgs, setMsgs] = useState([]); const [q, setQ] = useState(''); const ask = useAsk(); const end = useRef(null);
  const submit = (e) => {
    e.preventDefault(); const question = q.trim(); if (!question) return;
    setMsgs((m) => [...m, { role: 'user', text: question }]); setQ('');
    ask.mutate(question, { onSuccess: (r) => { setMsgs((m) => [...m, { role: 'assistant', text: r.data.answer, sources: r.data.sources }]); end.current?.scrollIntoView?.({ block: 'end' }); } });
  };
  return (
    <>
      <h1>AI Assistant</h1>
      <Card>
        <div className="chat" aria-live="polite">{msgs.length === 0 && <p className="muted">Ask about your documents, e.g. “Which documents mention plastics?”</p>}
          {msgs.map((m, i) => <div key={i} className={`msg ${m.role}`}><p>{m.text}</p>{m.sources?.length > 0 && <p className="small">Sources: {m.sources.map((s) => <Link key={s.id} to={`/documents?open=${s.id}`}>{s.title}</Link>).reduce((a, b) => [a, ' · ', b])}</p>}</div>)}
          {ask.isPending && <p className="muted" role="status">Thinking…</p>}<div ref={end} /></div>
        <ErrorMsg error={ask.error} />
        <form className="row" onSubmit={submit}><input aria-label="Your question" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask a question…" /><button className="btn" disabled={ask.isPending}>Ask</button></form>
      </Card>
    </>
  );
}

export default function Assistant() {
  return AI_ENABLED ? <Chat /> : <><h1>AI Assistant</h1><Card><p className="muted">Coming soon. Set AI_ENABLED in src/config.js once the AI backend is ready.</p></Card></>;
}
