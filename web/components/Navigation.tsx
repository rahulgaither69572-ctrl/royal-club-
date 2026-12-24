'use client';
import { useClub } from '@/lib/club';
import type { DialogName } from '@/lib/club';
import { CATEGORIES, GAMES } from '@/lib/games';
import { Icon } from './Icon';

const LINKS: { dialog: DialogName; icon: string; title: string }[] = [
    { dialog: 'spin', icon: 'wheel', title: 'Daily spin' },
    { dialog: 'invite', icon: 'gift', title: 'Invite a friend' },
    { dialog: 'profile', icon: 'user', title: 'My player ID' },
    { dialog: 'fair', icon: 'shield', title: 'Provably fair' }
];

export function Sidebar() {
    const { category, setCategory, open } = useClub();
    return (
        <aside className="app-sidebar" aria-label="Main navigation">
            {CATEGORIES.map(c => (
                <button key={c.id} className={`sidebar-nav-item ${category === c.id ? 'active' : ''}`} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                    <Icon name={c.icon} />{c.title}
                    <span className="nav-count">{GAMES.filter(g => c.id === 'all' || g.cats.includes(c.id)).length}</span>
                </button>
            ))}
            <div className="sidebar-divider" />
            {LINKS.map(l => <button key={l.dialog} className="sidebar-nav-item" onClick={() => open(l.dialog)}><Icon name={l.icon} />{l.title}</button>)}
            <p className="sidebar-note">Demo chips only. They have no cash value and cannot be withdrawn.</p>
        </aside>
    );
}

export function MobileNav() {
    const { setCategory, open } = useClub();
    return (
        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
            <button className="mbn-item active" onClick={() => { setCategory('all'); window.scrollTo(0, 0); }}><Icon name="home" />Lobby</button>
            <a className="mbn-item" href="/play/aviator"><Icon name="trend" />Aviator</a>
            <a className="mbn-item" href="/play/teen-patti"><Icon name="cards" />3 Patti</a>
            <button className="mbn-item" onClick={() => open('spin')}><Icon name="wheel" />Spin</button>
            <button className="mbn-item" onClick={() => open('profile')}><Icon name="user" />Profile</button>
        </nav>
    );
}
