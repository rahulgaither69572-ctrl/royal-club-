'use client';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { api, ROLES } from '@/lib/admin';
import { ConnectApp } from './SecondFactor';
import type { NewApp } from './SecondFactor';
import type { Role } from '@/lib/admin';
import { MENU, PlayerPage } from './pages';
import { ConversationPage } from './SupportPages';
import { Form, Labelled, PanelContext } from './ui';

const RANK: Role[] = ['support', 'manager', 'owner'];

interface Session { username: string | null; role: Role; needs2fa: boolean; setup?: boolean }

function Login({ setup: first, done }: { setup: boolean; done(session: Session): void }) {
    const [setup, setSetup] = useState(first);
    const [needsCode, setNeedsCode] = useState(false);
    return (
        <main className="a-login">
            <div className="a-card">
                <h1>Royal Club Admin</h1>
                {setup && <p className="a-note">Code dalein aur apna password banayein. Code owner se milta hai, ya server ki terminal window mein likha hota hai.</p>}
                <Form key={String(setup)} button={setup ? 'Password banayein' : 'Login'} send={async values => {
                    const res = await api<Session & { needsCode?: boolean }>(setup ? 'setup' : 'login', values);
                    if (res.needsCode) setNeedsCode(true);
                    else done(res);
                }}>
                    {setup && <Labelled id="setup-code" label="Invite ya setup code"><input id="setup-code" name="code" className="field-input" autoComplete="off" spellCheck={false} required /></Labelled>}
                    <Labelled id="username" label="Username"><input id="username" name="username" className="field-input" autoComplete="username" required /></Labelled>
                    <Labelled id="password" label="Password"><input id="password" name="password" className="field-input" type="password" autoComplete={setup ? 'new-password' : 'current-password'} required /></Labelled>
                    {needsCode && <Labelled id="otp" label="Authenticator app ka code">
                        <input id="otp" name="code" className="field-input" autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} maxLength={20} autoFocus required />
                        <p className="a-note">Phone nahi hai? Ek backup code dalein.</p>
                    </Labelled>}
                </Form>
                <button className="btn-secondary" onClick={() => { setSetup(!setup); setNeedsCode(false); }}>{setup ? 'Mera account hai, login karein' : 'Mere paas invite code hai'}</button>
            </div>
        </main>
    );
}

// The first login of an admin: nothing else is open until the app is connected
function Enroll({ done, logout }: { done(): void; logout(): void }) {
    const [app, setApp] = useState<NewApp | null>(null);
    const [error, setError] = useState('');
    const start = useCallback(() => {
        setError('');
        api<NewApp>('2fa/start', {}).then(setApp, (err: Error) => setError(err.message));
    }, []);
    useEffect(start, [start]);
    return (
        <main className="a-login">
            <div className="a-card">
                {error && <><p className="a-error">{error}</p><button className="btn-secondary" onClick={start}>Dobara try karein</button></>}
                {app && <ConnectApp app={app} done={done} cancel={<button type="button" className="btn-secondary" onClick={logout}>Logout</button>} />}
            </div>
        </main>
    );
}

const onHash = (listener: () => void) => {
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
};

function Panel({ username, role, logout, loggedOut }: { username: string; role: Role; logout(): void; loggedOut(): void }) {
    const hash = useSyncExternalStore(onHash, () => location.hash, () => '');
    const [version, setVersion] = useState(0);
    const [dialog, show] = useState<ReactNode>(null);
    const refresh = useCallback(() => setVersion(v => v + 1), []);
    const panel = useMemo(() => ({ username, role, version, refresh, show, loggedOut }), [username, role, version, refresh, loggedOut]);
    const [name, arg = ''] = hash.slice(1).split('/');
    const menu = MENU.filter(m => RANK.indexOf(role) >= RANK.indexOf(m[3]));
    const [current, , Page] = menu.find(m => m[0] === (name === 'user' ? 'users' : name)) || menu[0];
    const [waiting, setWaiting] = useState(0);
    useEffect(() => {
        const count = () => { if (!document.hidden) api<{ waiting: number }>('support').then(res => setWaiting(res.waiting), () => {}); };
        count();
        const timer = setInterval(count, 20000);
        return () => clearInterval(timer);
    }, [version, hash]);
    const id = decodeURIComponent(arg);
    return (
        <PanelContext value={panel}>
            <header className="a-header">
                <strong>Royal Club Admin</strong>
                <span className="a-who">{username} · {ROLES[role][0]}</span>
                <button className="btn-secondary" onClick={logout}>Logout</button>
            </header>
            <div className="a-layout">
                <nav aria-label="Admin">{menu.map(([to, title]) => <a key={to} href={`#${to}`} aria-current={to === current ? 'page' : undefined}>{title}{to === 'support' && waiting > 0 && <span className="a-count">{waiting}</span>}</a>)}</nav>
                <main className="a-main">{name === 'user' ? <PlayerPage key={arg} id={id} /> : name === 'support' && arg ? <ConversationPage key={arg} id={id} /> : <Page key={current} />}</main>
            </div>
            {dialog}
        </PanelContext>
    );
}

export function AdminApp() {
    const [session, setSession] = useState<Session | null>(null);
    const [error, setError] = useState('');
    const loggedOut = useCallback(() => setSession({ username: null, role: 'support', needs2fa: false }), []);
    const logout = useCallback(() => { api('logout', {}).then(loggedOut, (err: Error) => setError(err.message)); }, [loggedOut]);
    useEffect(() => { api<Session>('session').then(setSession, (err: Error) => setError(err.message)); }, []);

    if (error) return <main className="a-login"><p className="a-error">{error}</p></main>;
    if (!session) return null;
    if (!session.username) return <Login setup={!!session.setup} done={setSession} />;
    if (session.needs2fa) return <Enroll done={() => setSession({ ...session, needs2fa: false })} logout={logout} />;
    return <Panel username={session.username} role={session.role} logout={logout} loggedOut={loggedOut} />;
}
