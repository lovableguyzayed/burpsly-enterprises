import { mdiCheck, mdiEmailOutline, mdiEyeOffOutline, mdiEyeOutline, mdiLockOutline, mdiLoginVariant, mdiShieldCheck } from '@mdi/js';
import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, get, me, session, toast, useAction } from './api';
import { Btn, Icon } from './ui';

const Google = () => <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.600c0-1.600-.1-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.900 47 24.600z" /><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-7.900-6.200a24 24 0 0 0 0 21.600l7.900-6.200z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z" /></svg>;
type P = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { label: string; icon: string; onChange: (v: string) => void };
function Big({ label, icon, onChange, type, ...p }: P) {
  const [show, setShow] = useState(false), secret = type === 'password';
  return <label className="big-field"><span>{label}</span><div><Icon p={icon} size={26} /><input {...p} required type={secret && show ? 'text' : type} onChange={(e) => onChange(e.target.value)} />{secret ? <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Icon p={show ? mdiEyeOffOutline : mdiEyeOutline} size={26} /></button> : null}</div></label>;
}
const Frame = ({ children, title, sub, onSubmit }: { children: ReactNode; title: string; sub: string; onSubmit: () => void }) => <div className="login"><section><img className="login-logo" src="/admin/logo.png" alt="Burpsly – Local food delivered fast" /><h1>Welcome Back, <i>Admin!</i></h1><p>Login to access your admin dashboard<br />and manage your entire ecosystem.</p></section><form onSubmit={(e) => { e.preventDefault(); onSubmit(); }}><h2>{title}</h2><p>{sub}</p>{children}</form><footer>© {new Date().getFullYear()} Burpsly. All rights reserved.</footer></div>;
const signIn = async (r: { token: string }, keep: boolean) => { session.save(r.token, keep); me.set(await get('/admin/me')); };
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (n) => n.toString(16).padStart(2, '0')).join('');

export function Login() {
  const [login, setLogin] = useState(''), [password, setPassword] = useState(''), [remember, setRemember] = useState(true), [error, setError] = useState(''), { busy, run } = useAction(), [sp, setSp] = useSearchParams();
  // Google comes back to this page with a code in the address.
  useEffect(() => {
    const code = sp.get('code'), bad = sp.get('error'), verifier = sessionStorage.getItem('burpsly.google');
    if (bad) setError(bad);
    if (code || bad) { setSp({}, { replace: true }); sessionStorage.removeItem('burpsly.google'); }
    if (code && verifier) run('google', async () => { await signIn(await api('POST', '/auth/google/finish', { code, verifier }), false); });
  }, []);
  const google = () => run('google', async () => {
    if (!(await get('/config')).google) throw new Error('Google sign-in is not set up yet. Please use your password.');
    if (!crypto.subtle) throw new Error('Google sign-in needs a secure (https) address.');
    const verifier = hex(crypto.getRandomValues(new Uint8Array(32))), challenge = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem('burpsly.google', verifier);
    location.href = `/api/auth/google/start?${new URLSearchParams({ app: 'admin', challenge, back: `${location.origin}/admin/` })}`;
  });
  return <Frame title="Admin Login" sub="Enter your credentials to continue" onSubmit={() => { setError(''); run('login', async () => { try { await signIn(await api('POST', '/auth/admin/login', { login, password, remember }), remember); } catch (e: any) { setError(e.message); } }); }}>
    <Big label="Email or Username" icon={mdiEmailOutline} value={login} onChange={setLogin} placeholder="Enter email or username" autoComplete="username" autoFocus /><Big label="Password" type="password" icon={mdiLockOutline} value={password} onChange={setPassword} placeholder="Enter password" autoComplete="current-password" />
    <div className="login-row"><label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><i>{remember ? <Icon p={mdiCheck} size={18} /> : null}</i>Remember me</label><Link to="/forgot">Forgot Password?</Link></div>{error ? <p className="error" role="alert">{error}</p> : null}
    <Btn type="submit" icon={mdiLoginVariant} busy={busy === 'login'}>Login to Dashboard</Btn><div className="or"><span>or</span></div><Btn kind="line" onClick={google} busy={busy === 'google'}><Google />Login with Google</Btn><p className="secure"><Icon p={mdiShieldCheck} size={24} />Secure access. Authorized personnel only.</p></Frame>;
}
export function Forgot() {
  const [login, setLogin] = useState(''), [sent, setSent] = useState(false), { busy, run } = useAction();
  return <Frame title="Forgot Password" sub={sent ? 'If this account exists, a link was sent to its email address. It works for 30 minutes.' : 'We will email you a link to choose a new password'} onSubmit={() => run('f', async () => { await api('POST', '/auth/admin/forgot', { login }); setSent(true); })}>{!sent ? <><Big label="Email or Username" icon={mdiEmailOutline} value={login} onChange={setLogin} placeholder="Enter email or username" autoFocus /><Btn type="submit" busy={busy === 'f'}>Send link</Btn></> : null}<Link className="center" to="/">Back to login</Link></Frame>;
}
export function Reset() {
  const [sp] = useSearchParams(), go = useNavigate(), [a, setA] = useState(''), [b, setB] = useState(''), { busy, run } = useAction();
  return <Frame title="New Password" sub="Choose a password with at least 12 characters" onSubmit={() => run('r', async () => { if (a !== b) throw new Error('The passwords do not match'); await api('POST', '/auth/admin/reset', { token: sp.get('token') ?? '', password: a }); toast('Your password was changed. Please log in.'); go('/'); })}><Big label="New password" type="password" icon={mdiLockOutline} value={a} onChange={setA} autoComplete="new-password" minLength={12} autoFocus /><Big label="New password again" type="password" icon={mdiLockOutline} value={b} onChange={setB} autoComplete="new-password" minLength={12} /><Btn type="submit" busy={busy === 'r'}>Save password</Btn><Link className="center" to="/">Back to login</Link></Frame>;
}
