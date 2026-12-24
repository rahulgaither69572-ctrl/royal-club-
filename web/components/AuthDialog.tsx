'use client';
import { useState } from 'react';
import type { FormEvent, InputHTMLAttributes } from 'react';
import { request, rupees } from '@/lib/api';
import type { User } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { Dialog } from './Dialog';

function Field({ label, ...input }: { label: string; name: string } & InputHTMLAttributes<HTMLInputElement>) {
    const id = `auth-${input.name}`;
    return <div className="auth-field"><label htmlFor={id}>{label}</label><input id={id} required {...input} /></div>;
}

const NEW_PASSWORD = { type: 'password', autoComplete: 'new-password', placeholder: 'Kam se kam 8 characters', minLength: 8, maxLength: 128 };
const PATHS = { login: 'login', register: 'register', reset: 'reset-password' };

export function AuthDialog() {
    const { dialog, open, close, signIn, toast, prefill, info } = useClub();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    if (dialog !== 'login' && dialog !== 'register' && dialog !== 'reset') return null;

    const show = (name: 'login' | 'register' | 'reset') => {
        setError('');
        open(name);
    };
    const asGuest = () => {
        setError('');
        close();
        toast('Guest mode: Tappy Bird aur Aim & Win khel sakte hain. Baaki games ke liye login karein.');
    };
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (busy) return;
        const kind = dialog as keyof typeof PATHS;
        const details = Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        setError('');
        const res = await request<{ user: User; bonus?: number }>(PATHS[kind], details);
        setBusy(false);
        if (!res.ok) {
            play('lose');
            setError(res.msg);
            return;
        }
        play('win');
        toast({
            login: `Welcome back ${res.user.username} (${res.user.playerId})!`,
            register: `Welcome ${res.user.username}! Player ID: ${res.user.playerId}${res.bonus ? ` (+${rupees(res.bonus)} referral bonus)` : ''}`,
            reset: 'Password badal gaya, aur aap login ho gaye. Baaki sab devices logout ho gaye hain.'
        }[kind], 'success');
        signIn(res.user);
    }

    return (
        <Dialog label="Log in or register" onClose={asGuest}>
            <h2 className="modal-title">Your Royal Club ID</h2>
            <p className="modal-text">Player ID banayein{info && info.signupChips > 0 ? ` aur ${rupees(info.signupChips)} demo chips se shuru karein` : ''}. Yeh test chips hain, inki koi cash value nahi hai.</p>
            <div className="auth-tabs">
                {(['register', 'login'] as const).map(name => (
                    <button key={name} type="button" className={`auth-tab-btn ${dialog === name ? 'active' : ''}`} onClick={() => show(name)}>{name === 'login' ? 'Log in' : 'Register'}</button>
                ))}
            </div>
            <form key={dialog} className="auth-form" onSubmit={submit}>
                {dialog === 'register' && <>
                    {info?.register === false && <p className="form-error">Naye accounts abhi band hain. Thodi der baad try karein.</p>}
                    <Field label="Player name" name="username" autoComplete="username" placeholder="Rahul_07" minLength={3} maxLength={20} />
                    <Field label="Mobile number ya email" name="mobile" placeholder="+44 7700 900123 ya email" />
                    <Field label="Password" name="password" {...NEW_PASSWORD} />
                    <Field label={`Referral code (optional${info && info.referralChips > 0 ? `, +${rupees(info.referralChips)} chips` : ''})`} name="referral" placeholder="RC-123456" required={false} defaultValue={prefill.referral} />
                </>}
                {dialog === 'login' && <>
                    <Field label="Player ID, mobile, email ya username" name="identifier" autoComplete="username" placeholder="RC-482910" />
                    <Field label="Password" name="password" type="password" autoComplete="current-password" />
                </>}
                {dialog === 'reset' && <>
                    <p className="modal-text">Support se reset code lein, phir yahan naya password banayein. Code 30 minute chalta hai.</p>
                    {info?.contact && <p className="modal-text">Support: <strong>{info.contact}</strong></p>}
                    <Field label="Player ID" name="playerId" autoComplete="username" placeholder="RC-482910" defaultValue={prefill.playerId} />
                    <Field label="Reset code" name="code" autoComplete="off" spellCheck={false} defaultValue={prefill.code} />
                    <Field label="Naya password" name="password" {...NEW_PASSWORD} />
                </>}
                <p className="form-error" role="alert">{error}</p>
                <button type="submit" className="btn-promo-action auth-submit-btn" disabled={busy}>{{ register: 'Create player ID', login: 'Log in', reset: 'Password badlein' }[dialog]}</button>
                {dialog === 'login' && <button type="button" className="btn-guest-link" onClick={() => show('reset')}>Password bhool gaye?</button>}
                {dialog !== 'reset' && <button type="button" className="btn-guest-link" onClick={asGuest}>Continue as guest</button>}
            </form>
        </Dialog>
    );
}
