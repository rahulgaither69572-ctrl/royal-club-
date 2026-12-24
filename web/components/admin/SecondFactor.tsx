'use client';
// Connecting an authenticator app: QR code, then the backup codes
import { useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '@/lib/admin';
import { CloseButton, Dialog, Form, Labelled, usePanel } from './ui';

export interface NewApp { secret: string; qr: string[] }
const inFours = (text: string, by: string) => text.match(/.{4}/g)!.join(by);

// Rows of 0 and 1, with the empty border that scanners need
function Qr({ rows }: { rows: string[] }) {
    const size = rows.length + 8;
    return (
        <svg viewBox={`-4 -4 ${size} ${size}`} className="a-qr" role="img" aria-label="QR code">
            <path d={rows.map((row, y) => [...row].map((c, x) => (c === '1' ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')} />
        </svg>
    );
}

export function CodeForm({ label, button, send, cancel }: { label: string; button: string; send(code: string): Promise<unknown>; cancel: ReactNode }) {
    return (
        <Form button={button} cancel={cancel} send={v => send(v.code)}>
            <Labelled id="f-code" label={label}><input id="f-code" name="code" className="field-input" required autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} maxLength={20} /></Labelled>
        </Form>
    );
}

export function ConnectApp({ app, done, cancel }: { app: NewApp; done(): void; cancel: ReactNode }) {
    const [codes, setCodes] = useState<string[] | null>(null);
    if (codes) {
        return (
            <>
                <h2>Backup codes sambhal kar rakhein</h2>
                <p className="a-note">Phone kho jaye to inse login hoga. Har code ek baar chalta hai. Ye codes dobara nahi dikhenge.</p>
                <pre className="a-key">{codes.map(c => inFours(c, '-')).join('\n')}</pre>
                <div className="a-row"><button className="btn-promo-action" onClick={done}>Maine likh liye hain</button></div>
            </>
        );
    }
    return (
        <>
            <h2>Authenticator app jodein</h2>
            <p className="a-note">Phone par Google Authenticator, Microsoft Authenticator ya koi TOTP app kholein aur ye QR code scan karein.</p>
            <Qr rows={app.qr} />
            <p className="a-note">Scan nahi ho raha? App mein ye key khud dalein:</p>
            <p className="a-key">{inFours(app.secret, ' ')}</p>
            <CodeForm label="App mein dikh raha 6 number ka code" button="Jodein" cancel={cancel}
                send={async code => setCodes((await api<{ codes: string[] }>('2fa/enable', { code })).codes)} />
        </>
    );
}

export function ReplaceAppDialog() {
    const { show, refresh } = usePanel();
    const [app, setApp] = useState<NewApp | null>(null);
    const cancel = <CloseButton>Cancel</CloseButton>;
    return (
        <Dialog>
            {app ? <ConnectApp app={app} cancel={cancel} done={() => { show(null); refresh(); }} /> : (
                <>
                    <h2>Naya app jodein</h2>
                    <CodeForm label="Abhi wale app ka code, ya ek backup code" button="Aage" cancel={cancel} send={async code => setApp(await api<NewApp>('2fa/start', { code }))} />
                </>
            )}
        </Dialog>
    );
}
