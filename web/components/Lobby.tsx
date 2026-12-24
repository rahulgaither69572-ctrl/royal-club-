'use client';
import { useEffect, useState } from 'react';
import { rupees } from '@/lib/api';
import { myBets, recentGames } from '@/lib/browser';
import type { Bet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { CATEGORIES, GAMES, GROUPS } from '@/lib/games';
import type { Game } from '@/lib/games';

const HERO_ART = '<g stroke="#2a4f43" stroke-width="1"><path d="M0 52H520M0 104H520M0 156H520M0 208H520"/></g><path d="M0 236C190 232 320 190 420 72V260H0Z" fill="#1e4a3c"/><path d="M0 236C190 232 320 190 420 72" fill="none" stroke="#dcb15c" stroke-width="4"/><g transform="translate(420 72) rotate(-46) scale(2)"><path d="M-22 0Q0-8 22 0Q0 8-22 0Z" fill="#f6efe0"/><path d="M-4 0L-14-20H-6L8 0L-6 20H-14Z" fill="#dcb15c"/><path d="M-20 0L-26-9H-20L-13 0Z" fill="#dcb15c"/></g><g stroke="#cfc8b6"><g transform="rotate(-12 150 150)"><rect x="96" y="66" width="84" height="120" rx="9" fill="#fbf8f0"/><text x="108" y="98" font-size="28" font-weight="800" fill="#1c1f22" stroke="none">K</text><path d="M138 112c18 14 24 22 24 31 0 10-13 14-20 5l4 14h-16l4-14c-7 9-20 5-20-5 0-9 6-17 24-31Z" fill="#1c1f22" stroke="none"/></g><g transform="rotate(8 230 150)"><rect x="182" y="70" width="84" height="120" rx="9" fill="#fbf8f0"/><text x="194" y="102" font-size="28" font-weight="800" fill="#c5423f" stroke="none">A</text><path d="M224 168c-28-20-27-44-13-44 8 0 13 8 13 12 0-4 5-12 13-12 14 0 15 24-13 44Z" fill="#c5423f" stroke="none"/></g></g>';

function Hero() {
    const { open } = useClub();
    return (
        <section className="hero">
            <div className="hero-copy">
                <h1>Pick a table.<br />The chips are on us.</h1>
                <p>Twenty-four card, crash, lottery and arcade games, all played with free demo chips.</p>
                <div className="hero-cta-row">
                    <a className="btn-promo-action" href="/play/aviator">Play Aviator</a>
                    <button className="btn-secondary" onClick={() => open('spin')}>Take today&apos;s spin</button>
                </div>
            </div>
            <svg className="hero-art" viewBox="0 0 520 260" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: HERO_ART }} />
        </section>
    );
}

function Card({ game }: { game: Game }) {
    const { isClosed, canEnter, toast } = useClub();
    const closed = isClosed(game.id);
    return (
        <a className={`game-card ${closed ? 'closed' : ''}`} href={`/play/${game.id}`}
            onClick={e => {
                if (canEnter(game.id)) return;
                e.preventDefault();
                toast('Yeh game abhi band hai.');
            }}>
            <svg className="game-art" viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" style={{ background: game.color }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: game.art }} />
            <span className="game-title">{game.title}</span>
            <span className="game-tag">{closed ? 'Abhi band' : game.tag}</span>
        </a>
    );
}
const Grid = ({ games }: { games: Game[] }) => <div className="games-grid">{games.map(g => <Card key={g.id} game={g} />)}</div>;
const byIds = (ids: string[]) => ids.map(id => GAMES.find(g => g.id === id)).filter(g => g !== undefined);

function Section({ title, note, games }: { title: string; note: string; games: Game[] }) {
    return (
        <section className="game-section">
            <div className="game-section-head"><h2>{title}</h2><p>{note}</p></div>
            <Grid games={games} />
        </section>
    );
}

function Games() {
    const { category, setCategory, query } = useClub();
    const [recent, setRecent] = useState<Game[]>([]);
    useEffect(() => setRecent(byIds(recentGames())), []);
    const wanted = query.trim().toLowerCase();
    const found = GAMES.filter(g => (category === 'all' || g.cats.some(c => c === category)) && `${g.title} ${g.words}`.toLowerCase().includes(wanted));
    return (
        <>
            <div className="category-filter" role="group" aria-label="Game categories">
                {CATEGORIES.map(c => <button key={c.id} className={`cat-pill ${category === c.id ? 'active' : ''}`} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.title}</button>)}
            </div>
            {wanted || category !== 'all' ? <Grid games={found} /> : (
                <>
                    {recent.length > 0 && <Section title="Phir se khelein" note="Jo aapne haal mein khole." games={recent} />}
                    {GROUPS.map(g => <Section key={g.title} title={g.title} note={g.note} games={byIds(g.ids)} />)}
                </>
            )}
            {found.length === 0 && <p className="games-empty">No game matches that search. Try &quot;patti&quot;, &quot;dice&quot; or &quot;crash&quot;.</p>}
        </>
    );
}

// The browser remembers the last bets of each player
function Results() {
    const { user } = useClub();
    const [bets, setBets] = useState<Bet[]>([]);
    const playerId = user?.playerId;
    useEffect(() => setBets(playerId ? myBets(playerId).slice(0, 8) : []), [playerId]);
    return (
        <section className="live-feed-panel">
            <div className="lfp-header"><h2>Meri pichhli bets</h2></div>
            <div className="lfp-table-wrap">
                <table className="lfp-table">
                    <thead><tr><th>Game</th><th>Bet</th><th>Multiplier</th><th>Net</th></tr></thead>
                    <tbody>
                        {bets.length === 0 && <tr><td colSpan={4} className="feed-empty">No bets yet. Play any game and your results will appear here.</td></tr>}
                        {bets.map((b, i) => {
                            const net = b.payout - b.bet;
                            return (
                                <tr key={i}>
                                    <td><strong>{b.game}</strong></td>
                                    <td>{rupees(b.bet)}</td>
                                    <td>{b.bet > 0 ? `${b.mult.toFixed(2)}x` : '–'}</td>
                                    <td className={net > 0 ? 'payout-win' : 'payout-loss'}>{net >= 0 ? '+' : '−'}{rupees(Math.abs(net))}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function Notice() {
    const { info } = useClub();
    if (!info || (!info.maintenance && !info.notice)) return null;
    return (
        <div className="club-notice" role="status">
            {info.maintenance && <p><strong>Maintenance chal raha hai.</strong> Abhi nayi bet nahi lagegi. Chalu round poore kar sakte hain.</p>}
            {info.notice && <p>{info.notice}</p>}
        </div>
    );
}

export const Lobby = () => <div className="lobby"><Notice /><Hero /><Games /><Results /></div>;
