'use client';
import { useEffect, useRef, useState } from 'react';
import { rupees } from '@/lib/api';
import { useClub } from '@/lib/club';
import { Icon } from './Icon';

// The balance, with the last change floating away under it
function Wallet() {
    const { user, open } = useClub();
    const last = useRef(user);
    const [change, setChange] = useState<{ amount: number; key: number } | null>(null);
    useEffect(() => {
        const before = last.current;
        last.current = user;
        if (!user || before?.playerId !== user.playerId || before.wallet === user.wallet) return;
        setChange({ amount: user.wallet - before.wallet, key: Date.now() });
    }, [user]);
    return (
        <div className="wallet-badge">
            <span className="wallet-balance" title="Demo chips">{rupees(user?.wallet ?? 0)}</span>
            <button className="btn-add-chips" onClick={() => open('chips')}>Add chips</button>
            {change && (
                <div key={change.key} className={`floating-balance-indicator ${change.amount > 0 ? 'positive' : 'negative'}`} onAnimationEnd={() => setChange(null)}>
                    {change.amount > 0 ? '+' : '−'}{rupees(Math.abs(change.amount))}
                </div>
            )}
        </div>
    );
}

function SoundButton() {
    const [muted, setMuted] = useState(false);
    useEffect(() => setMuted(localStorage.getItem('rc_muted') === '1'), []); // see js/sound.js
    return (
        <button className={`btn-icon ${muted ? 'is-muted' : ''}`} aria-label="Mute sound" aria-pressed={muted}
            onClick={() => setMuted(window.soundSystem?.toggleMute() ?? muted)}><Icon name="sound" /></button>
    );
}

export function Header() {
    const { inGame, user, ready, open, unread, query, setQuery, setCategory } = useClub();
    const brand = <><Icon name="crown" className="brand-mark" /><span className="brand-name">Royal Club</span></>;
    return (
        <header className="app-header">
            {inGame ? <a className="brand-wrap" href="/" aria-label="Royal Club lobby">{brand}</a> : (
                <>
                    <button className="brand-wrap" onClick={() => { setCategory('all'); window.scrollTo(0, 0); }} aria-label="Royal Club lobby">{brand}</button>
                    <label className="header-search-wrap">
                        <Icon name="search" />
                        <input type="search" placeholder="Search games" aria-label="Search games" value={query} onChange={e => setQuery(e.target.value)} />
                    </label>
                </>
            )}
            <div className="header-actions">
                <Wallet />
                <SoundButton />
                {user && (
                    <button className={`user-profile-badge ${unread ? 'unread' : ''}`} onClick={() => open('profile')} aria-label={unread ? 'Player profile, naya message' : 'Player profile'}>
                        <span className="user-avatar">{user.username.charAt(0).toUpperCase()}</span>
                        <span className="user-info-mini">
                            <span className="username">{user.username}</span>
                            <span className="player-id-tag">ID: {user.playerId}</span>
                        </span>
                    </button>
                )}
                {ready && !user && <button className="btn-auth-header" onClick={() => open('login')}>Log in</button>}
            </div>
        </header>
    );
}
