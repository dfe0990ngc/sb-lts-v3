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
        <img src="/assets/aistudio/sb-building.webp" alt="" />
      </div>
      <form className="card login-card" onSubmit={submit} style={{ paddingBottom: '2rem' }}>
        <div className="brand-row" style={{ padding: 0, marginBottom: 0, justifyContent: 'center', display: 'flex', alignItems: 'center' }}>
          <img src="/icon-512.png" alt="SB Logo" width="140" height="140" style={{ textAlign: 'center', borderRadius: '50%', dropShadow: '0 2px 4px rgba(0,0,0,.1)' }} />
        </div>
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
