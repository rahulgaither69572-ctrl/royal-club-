'use client';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from '@/lib/api';
import { useClub } from '@/lib/club';
import { Dialog } from './Dialog';

interface Message { id: number; at: string; mine: boolean; text: string }

function Conversation() {
    const { close, seen } = useClub();
    const [messages, setMessages] = useState<Message[] | null>(null);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const end = useRef<HTMLLIElement>(null);
    const count = messages?.length;
    useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [count]);
    useEffect(() => {
        let gone = false;
        const load = () => request<{ messages: Message[] }>('support').then(res => {
            if (gone) return;
            if (!res.ok) return setError(res.msg);
            setError('');
            // An answer to "send" may already be newer
            setMessages(old => (old && (old.at(-1)?.id ?? 0) > (res.messages.at(-1)?.id ?? 0) ? old : res.messages));
            seen();
        });
        void load();
        const timer = setInterval(load, 10000);
        return () => {
            gone = true;
            clearInterval(timer);
        };
    }, [seen]);
    async function send(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        const res = await request<{ messages: Message[] }>('support', { text });
        setBusy(false);
        setError(res.msg);
        if (!res.ok) return;
        setMessages(res.messages);
        setText('');
    }
    return (
        <Dialog label="Support" onClose={close}>
            <h2 className="modal-title">Support</h2>
            <p className="modal-text">Apni dikkat likhein. Jawab yahin aayega. Password kabhi na bhejein, humein uski zaroorat nahi hoti.</p>
            <ol className="chat">
                {messages?.map(m => <li key={m.id} className={m.mine ? 'mine' : ''}><p>{m.text}</p><small>{m.mine ? 'Aap' : 'Support'} · {new Date(m.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small></li>)}
                <li ref={end} className="chat-end" />
            </ol>
            <form className="auth-form" onSubmit={send}>
                <div className="auth-field"><label htmlFor="support-text">Aapka message</label><textarea id="support-text" rows={3} maxLength={1000} required value={text} onChange={e => setText(e.target.value)} /></div>
                <p className="form-error" role="alert">{error}</p>
                <button className="btn-promo-action" disabled={busy || !text.trim()}>Bhejein</button>
            </form>
        </Dialog>
    );
}

export function SupportDialog() {
    const { user, dialog } = useClub();
    return dialog === 'support' && user ? <Conversation key={user.playerId} /> : null;
}
