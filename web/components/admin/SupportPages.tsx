'use client';
// Messages of players, and the answers of the team
import { useState } from 'react';
import { api, time } from '@/lib/admin';
import type { Conversation, Thread } from '@/lib/admin';
import { Form, Labelled, Loaded, StatusTag, Table, Tag, useLoad, usePanel } from './ui';

const REFRESH = 10000;
const link = (id: string) => `#support/${encodeURIComponent(id)}`;

export function SupportList() {
    const [all, setAll] = useState(false);
    const state = useLoad(() => api<{ rows: Thread[] }>(`support${all ? '?all=1' : ''}`), [all], REFRESH);
    return (
        <>
            <h1>Support</h1>
            <label className="a-row"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Jawab diye hue bhi dikhayein</label>
            <Loaded state={state}>{({ rows }) => <Table rows={rows} empty="Koi message jawab ka intezaar nahi kar raha." columns={[
                ['Player', t => <a href={link(t.playerId)}>{t.username}</a>], ['Haalat', t => <Tag bad={t.waiting}>{t.waiting ? 'Jawab baaki' : 'Ho gaya'}</Tag>],
                ['Aakhri message', t => `${t.mine ? 'Team: ' : ''}${t.last}`, 'wrap'], ['Samay', t => time(t.at)]
            ]} />}</Loaded>
        </>
    );
}

export function ConversationPage({ id }: { id: string }) {
    const { refresh } = usePanel();
    const path = `support/${encodeURIComponent(id)}`;
    const state = useLoad(() => api<Conversation>(path), [path], REFRESH);
    const [sent, setSent] = useState(0); // a new form after every answer
    const [error, setError] = useState('');
    return (
        <Loaded state={state}>{c => (
            <>
                <h1>{c.username} <StatusTag status={c.status} /></h1>
                <p><a href="#support">Sab messages</a> · <a href={`#user/${encodeURIComponent(c.playerId)}`}>Player ka account</a></p>
                <ol className="a-chat">
                    {c.messages.length === 0 && <li className="a-note">Abhi koi message nahi. Aap pehla message bhej sakte hain.</li>}
                    {c.messages.map(m => <li key={m.id} className={m.admin ? 'team' : ''}><p>{m.text}</p><small>{m.admin ? `${m.admin} · ` : ''}{time(m.at)}</small></li>)}
                </ol>
                <Form key={sent} button="Jawab bhejein" send={async ({ text }) => {
                    await api(path, { text });
                    setSent(sent + 1);
                    setError('');
                    refresh();
                }} cancel={c.waiting && <button type="button" className="btn-secondary" onClick={() => {
                    api(`${path}/done`, { lastId: c.messages.at(-1)?.id }).then(() => setError(''), (err: Error) => setError(err.message)).finally(refresh);
                }}>Bina jawab ke band karein</button>}>
                    <Labelled id="s-text" label="Aapka jawab (player ko sirf 'Support' dikhega, aapka naam nahi)"><textarea id="s-text" name="text" className="field-input" rows={4} maxLength={1000} required /></Labelled>
                </Form>
                {error && <p className="a-error">{error}</p>}
            </>
        )}</Loaded>
    );
}
