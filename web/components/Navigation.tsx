'use client';
import { usePathname } from 'next/navigation';
import { useClub } from '@/lib/club';
import type { DialogName } from '@/lib/club';
import { CATEGORIES, GAMES } from '@/lib/games';
import { Icon } from './Icon';

const LINKS: { dialog: DialogName; icon: string; title: string }[] = [
    { dialog: 'spin', icon: 'wheel', title: 'Daily spin' },
    { dialog: 'invite', icon: 'gift', title: 'Invite a friend' },
    { dialog: 'profile', icon: 'user', title: 'My player ID' },
    { dialog: 'support', icon: 'chat', title: 'Support' },
    { dialog: 'fair', icon: 'shield', title: 'Provably fair' }
];

export function Sidebar() {
    const { inGame, category, setCategory, open, unread } = useClub();
    return (
        <aside className="app-sidebar" aria-label="Main navigation">
            {CATEGORIES.map(c => {
                const content = <><Icon name={c.icon} />{c.title}<span className="nav-count">{GAMES.filter(g => c.id === 'all' || g.cats.some(cat => cat === c.id)).length}</span></>;
                if (inGame) return <a key={c.id} className="sidebar-nav-item" href={c.id === 'all' ? '/' : `/?cat=${c.id}`}>{content}</a>;
                return <button key={c.id} className={`sidebar-nav-item ${category === c.id ? 'active' : ''}`} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{content}</button>;
            })}
            <div className="sidebar-divider" />
            {LINKS.map(l => <button key={l.dialog} className="sidebar-nav-item" onClick={() => open(l.dialog)}><Icon name={l.icon} />{l.title}{l.dialog === 'support' && unread && <span className="nav-count unread">Naya</span>}</button>)}
            <p className="sidebar-note">Demo chips only. They have no cash value and cannot be withdrawn.</p>
        </aside>
    );
}

export function MobileNav() {
    const { inGame, setCategory, open } = useClub();
    const here = usePathname();
    const game = (id: string, icon: string, title: string) => <a className={`mbn-item ${here.startsWith(`/play/${id}`) ? 'active' : ''}`} href={`/play/${id}`}><Icon name={icon} />{title}</a>;
    return (
        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
            {inGame ? <a className="mbn-item" href="/"><Icon name="home" />Lobby</a>
                : <button className="mbn-item active" onClick={() => { setCategory('all'); window.scrollTo(0, 0); }}><Icon name="home" />Lobby</button>}
            {game('aviator', 'trend', 'Aviator')}
            {game('teen-patti', 'cards', '3 Patti')}
            <button className="mbn-item" onClick={() => open('spin')}><Icon name="wheel" />Spin</button>
            <button className="mbn-item" onClick={() => open('profile')}><Icon name="user" />Profile</button>
        </nav>
    );
}
