import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ArrowRight, LockKeyhole, Mail } from 'lucide-react';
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
      <form className="card login-card" onSubmit={submit}>
        <div className="login-brand">
          <img src="/icon-512.png" alt="" width="72" height="72" />
          <span>Santa Cruz</span>
        </div>
        <header className="login-heading">
          <h1>Welcome back</h1>
          <p>Sign in to continue to your legislative workspace.</p>
        </header>
        <label className="login-field">
          Email address
          <span className="login-input">
            <Mail size={18} aria-hidden="true" />
            <input type="email" autoComplete="username" placeholder="you@example.com" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </span>
        </label>
        <label className="login-field">
          Password
          <span className="login-input">
            <LockKeyhole size={18} aria-hidden="true" />
            <input type="password" autoComplete="current-password" placeholder="Enter your password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </span>
        </label>
        <ErrorMsg error={login.error} />
        <button className="btn login-submit" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : <>Sign in <ArrowRight size={17} aria-hidden="true" /></>}
        </button>
        {USE_MOCK && (
          <p className="login-demo">Demo access <span>Password: demo1234</span><br />admin@ · secretariat@ · vice@ · member@ · chair@ · auditor@ · visitor@ + stacruz-sis.site</p>
        )}
      </form>
    </main>
  );
}
