import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Landmark } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ErrorMsg } from '../components/ui';
import { USE_MOCK } from '../config';

export default function Login() {
  const { user, login } = useAuth();
  const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '' });
  if (user) return <Navigate to={loc.state?.from?.pathname || '/'} replace />;
  const submit = (e) => { e.preventDefault(); login.mutate(f); };
  return (
    <main className="login">
      <div className="login-bg" aria-hidden="true">
        <img src="/assets/aistudio/LA-REF2-SB_46c4e0ef.jpg" alt="" />
      </div>
      <form className="card login-card" onSubmit={submit}>
        <div className="brand-row" style={{ padding: 0 }}>
          <div className="brand-mark" style={{ background: 'var(--green)', color: '#fff' }}>
            <Landmark size={18} />
          </div>
          <div>
            <strong>SB Legislative</strong>
            <small style={{ color: 'var(--muted)' }}>Tracking system</small>
          </div>
        </div>
        <h1>Sign in</h1>
        <label>
          Email
          <input type="email" autoComplete="username" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </label>
        <ErrorMsg error={login.error} />
        <button className="btn" disabled={login.isPending}>{login.isPending ? 'Signing in…' : 'Sign in'}</button>
        {USE_MOCK && (
          <p className="muted small">Demo (password demo1234): admin@ · secretariat@ · vice@ · member@ · chair@ · auditor@ · visitor@ + stacruz-sis.site</p>
        )}
      </form>
    </main>
  );
}
