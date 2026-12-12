import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { Card, ErrorMsg, Loading, PageHeading } from '../components/ui';

export default function Settings() {
  const qc = useQueryClient(); const [f, setF] = useState(null);
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api.items('lt_settings'), select: (r) => r.data });
  const save = useMutation({ mutationFn: (b) => api.saveSingleton('lt_settings', b), onSuccess: () => { setF(null); qc.invalidateQueries({ queryKey: ['settings'] }); } });
  if (q.isLoading) return <Loading />;
  const v = f ?? q.data ?? {}; const set = (k) => (e) => setF({ ...v, [k]: e.target.value });
  const submit = (e) => { e.preventDefault(); save.mutate({ lgu_name: v.lgu_name, province: v.province, ref_format: v.ref_format, barangay_review_days: Number(v.barangay_review_days) || 30 }); };
  return (
    <>
      <PageHeading eyebrow={['Administration', 'Settings']} title="System configuration" desc="Organization details and defaults used across the system." />
      <Card><form onSubmit={submit}>
        <div className="set-sec"><div><h3>Organization</h3><p>Shown on documents and the sign-in screen.</p></div><div className="form"><label>LGU name<input required value={v.lgu_name ?? ''} onChange={set('lgu_name')} /></label><label>Province<input value={v.province ?? ''} onChange={set('province')} /></label></div></div>
        <div className="set-sec"><div><h3>Numbering</h3><p>Format for reference numbers, e.g. ORD. NO. 2026-01 or RES. No. 2026-01. Manual numbers can be entered on each proposal.</p></div><div className="form"><label>Reference format<input value={v.ref_format ?? ''} onChange={set('ref_format')} /></label></div></div>
        <div className="set-sec"><div><h3>Reviews</h3><p>Days allowed to review a barangay submission.</p></div><div className="form"><label>Barangay review period (days)<input type="number" min="1" value={v.barangay_review_days ?? 30} onChange={set('barangay_review_days')} /></label></div></div>
        <ErrorMsg error={save.error} /><div className="row end">{save.isSuccess && !f && <span role="status" className="muted">Saved.</span>}<button className="btn" disabled={save.isPending || !f}>Save changes</button></div>
      </form></Card>
    </>
  );
}
