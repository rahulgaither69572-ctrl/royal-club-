'use client';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ACTIONS, api, chips, gameName, GAMES, HAND_STATUS, logDetail, PHASES, reasonName, time } from '@/lib/admin';
import type { GameSetting, GameTotals, LedgerRow, LogRow, Player, PlayerDetails, Report, Role, Round, Winner } from '@/lib/admin';
import { Bars } from './Bars';
import type { Day } from './Bars';
import { ClubPage, TeamPage } from './ClubPages';
import { ChipsDialog, GameDialog, HandDialog, LogoutDialog, NoteDialog, ResetDialog, StatusDialog } from './dialogs';
import { ReplaceAppDialog } from './SecondFactor';
import { SupportList } from './SupportPages';
import { Loaded, PagedTable, PlayerLink, Signed, Stats, StatusTag, Table, Tag, useLoad, usePanel } from './ui';
import type { Column } from './ui';

function Dashboard() {
    const state = useLoad(() => api<{
        maintenance: boolean; register: boolean; waiting: number; closed: string[]; days: Day[];
        users: { total: number; fresh: number; blocked: number; chips: number };
        games: { game: string; rounds: number; players: number; house: number }[];
        live: { online: number; tables: { game: string; stake: number; phase: string; players: string[] }[] };
    }>('dashboard'), [], 30000);
    return (
        <>
            <h1>Dashboard</h1>
            <Loaded state={state}>{({ users, games, live, days, ...d }) => (
                <>
                    {d.maintenance && <p className="a-alert">Maintenance chalu hai: abhi koi bet nahi lag sakti. <a href="#club">Settings</a></p>}
                    {!d.register && <p className="a-alert">Naye accounts band hain. <a href="#club">Settings</a></p>}
                    {d.closed.length > 0 && <p className="a-alert">Band games: {d.closed.join(', ')}. <a href="#games">Games</a></p>}
                    {d.waiting > 0 && <p className="a-alert">{d.waiting} player jawab ka intezaar kar rahe hain. <a href="#support">Support</a></p>}
                    <Stats items={[['Kul players', users.total], ['Naye (24 ghante)', users.fresh], ['Blocked', users.blocked], ['Live games mein abhi', live.online], ['Sab players ke chips', chips(users.chips)]]} />
                    <h2>House ka fayda, 7 din</h2>
                    <Bars days={days} />
                    <h2>Chalu tables</h2>
                    <Table rows={live.tables} empty="Abhi koi table nahi chal rahi."
                        columns={[['Game', t => gameName(t.game)], ['Boot / point', t => chips(t.stake)], ['Haalat', t => PHASES[t.phase] || t.phase], ['Players', t => t.players.join(', '), 'wrap']]} />
                    <h2>Server wale games (24 ghante)</h2>
                    <Table rows={games} empty="Pichhle 24 ghante mein koi game nahi hua."
                        columns={[['Game', g => gameName(g.game)], ['Rounds', g => g.rounds, 'num'], ['Players', g => g.players, 'num'], ['House ka fayda', g => <Signed n={g.house} />, 'num']]} />
                </>
            )}</Loaded>
        </>
    );
}

function Players() {
    const [path, setPath] = useState('users?q=');
    const search = (form: HTMLFormElement) => {
        const values = new FormData(form);
        setPath(`users?q=${encodeURIComponent(String(values.get('q')))}${values.get('blocked') ? '&blocked=1' : ''}${values.get('sort') ? '&sort=chips' : ''}`);
    };
    return (
        <>
            <h1>Players</h1>
            <form className="a-row" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); search(e.currentTarget); }}>
                <input className="field-input" type="search" name="q" placeholder="Player ID, naam, email ya mobile" aria-label="Player dhoondhein" />
                <label><input type="checkbox" name="blocked" onChange={e => search(e.currentTarget.form!)} /> Sirf blocked</label>
                <label><input type="checkbox" name="sort" onChange={e => search(e.currentTarget.form!)} /> Sabse zyada chips wale 50</label>
                <button className="btn-promo-action">Dhoondhein</button>
            </form>
            <PagedTable<Player> path={path} columns={[
                ['Player ID', u => <PlayerLink id={u.playerId} />], ['Naam', u => u.username], ['Status', u => <StatusTag status={u.status} />],
                ['Chips', u => chips(u.balance), 'num'], ['Bana', u => time(u.createdAt)]
            ]} />
        </>
    );
}

function PlayerPage({ id }: { id: string }) {
    const { show, role } = usePanel();
    const path = `users/${encodeURIComponent(id)}`;
    const state = useLoad(() => api<PlayerDetails>(path), [path]);
    return (
        <Loaded state={state}>{user => {
            const isBlocked = user.status === 'blocked';
            return (
                <>
                    <h1>{user.username} <StatusTag status={user.status} /></h1>
                    <Stats items={[['Player ID', user.playerId], ['Chips', chips(user.balance)], ['Kul jeet', chips(user.totalWins)], ['Contact', user.contact], ['Kiske referral se', user.referredBy ? <PlayerLink key="r" id={user.referredBy} /> : '–'], ['Kitno ko bulaya', user.referred], ['Login devices', user.devices], ['Account bana', time(user.createdAt)]]} />
                    <div className="a-row">
                        {role !== 'support' && <button className="btn-promo-action" onClick={() => show(<ChipsDialog player={user} />)}>Chips badlein</button>}
                        <a className="btn-secondary" href={`#support/${encodeURIComponent(user.playerId)}`}>Message</a>
                        <button className="btn-secondary" onClick={() => show(<NoteDialog player={user} />)}>Note likhein</button>
                        {user.devices > 0 && <button className="btn-secondary" onClick={() => show(<LogoutDialog player={user} />)}>Devices logout</button>}
                        {role !== 'support' && !isBlocked && <button className="btn-secondary" onClick={() => show(<ResetDialog player={user} />)}>Password reset</button>}
                        {role !== 'support' && <button className={`btn-secondary ${isBlocked ? '' : 'a-danger'}`} onClick={() => show(<StatusDialog player={user} />)}>{isBlocked ? 'Unblock karein' : 'Block karein'}</button>}
                    </div>
                    {user.notes.length > 0 && <><h2>Team ke notes</h2><Table rows={user.notes} columns={[['Samay', n => time(n.at)], ['Admin', n => n.admin], ['Note', n => n.text, 'wrap']]} /></>}
                    <h2>Server wale games (aakhri 50)</h2>
                    <Table rows={user.hands} empty="Abhi koi game nahi khela." columns={[
                        ['Samay', h => time(h.at)], ['Game', h => gameName(h.game)], ['Haalat', h => HAND_STATUS[h.status]], ['Jeet / haar', h => <Signed n={h.net} />, 'num'],
                        ['', h => <button className="btn-secondary" onClick={() => show(<HandDialog id={h.id} />)}>Dekhein</button>]
                    ]} />
                    <h2>Chips ka hisaab</h2>
                    <PagedTable<LedgerRow> path={`${path}/ledger`} columns={[
                        ['Samay', l => time(l.at)], ['Wajah', l => reasonName(l.reason)], ['Badlav', l => <Signed n={l.amount} />, 'num'], ['Uske baad chips', l => chips(l.balance), 'num']
                    ]} />
                </>
            );
        }}</Loaded>
    );
}

function Rounds() {
    const { show } = usePanel();
    const [filter, setFilter] = useState('');
    return (
        <>
            <h1>Rounds</h1>
            <form className="a-row" onSubmit={e => {
                e.preventDefault();
                setFilter(new URLSearchParams([...new FormData(e.currentTarget)].map(([name, value]) => [name, String(value)])).toString());
            }}>
                <select className="field-input" name="game" aria-label="Game"><option value="">Sab games</option>{Object.entries(GAMES).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select>
                <input className="field-input" name="player" placeholder="Player ID, jaise RC-123456" aria-label="Player ID" />
                <input className="field-input" name="won" type="number" min={0} step={1} placeholder="Kam se kam jeet (₹)" aria-label="Kam se kam jeet" />
                <button className="btn-promo-action">Dikhayein</button>
            </form>
            <p className="a-note">Pichhle 90 din, naye pehle. Player ID dalne par bet aur jeet sirf usi player ki dikhti hai.</p>
            <PagedTable<Round> path={`rounds?${filter}`} empty="Aisa koi round nahi mila." columns={[
                ['Samay', r => time(r.at)], ['Game', r => gameName(r.game)], ['Haalat', r => HAND_STATUS[r.status]], ['Players', r => r.players, 'num'], ['Lagaya', r => chips(r.bet), 'num'], ['Jeeta', r => chips(r.won), 'num'],
                ['', r => <button className="btn-secondary" onClick={() => show(<HandDialog id={r.id} />)}>Dekhein</button>]
            ]} />
        </>
    );
}

function Games() {
    const { show } = usePanel();
    const state = useLoad(() => api<{ games: GameSetting[] }>('games'), []);
    const list = (games: GameSetting[], withBets: boolean) => {
        const limit: Column<GameSetting>[] = withBets ? [['Sabse badi bet', g => chips(g.maxBet), 'num']] : [];
        return <Table rows={games.filter(g => !!g.bets === withBets)} columns={[
            ['Game', g => g.title], ['Status', g => <Tag bad={!g.open}>{g.open ? 'Chalu' : 'Band'}</Tag>], ...limit,
            ['', g => <button className="btn-secondary" onClick={() => show(<GameDialog game={g} />)}>Badlein</button>]
        ]} />;
    };
    return (
        <>
            <h1>Games</h1>
            <Loaded state={state}>{({ games }) => (
                <>
                    <h2>Bet wale games</h2>
                    <p className="a-note">Band karne par nayi bet turant ruk jaati hai. Chalu round aur hands poore ho sakte hain.</p>
                    {list(games, true)}
                    <h2>Free games</h2>
                    <p className="a-note">Inme na bet lagti hai, na chips milte hain. Band karne par ye lobby mein band dikhte hain.</p>
                    {list(games, false)}
                </>
            )}</Loaded>
        </>
    );
}

const utcDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10); // as on the server
function Reports() {
    const [from, setFrom] = useState(() => utcDay(6));
    const [to, setTo] = useState(() => utcDay(0));
    const [range, setRange] = useState(() => `from=${utcDay(6)}&to=${utcDay(0)}`);
    const state = useLoad(() => api<Report>(`reports?${range}`), [range]);
    const quick = (label: string, days: number) => (
        <button type="button" className="btn-secondary" onClick={() => {
            const [a, b] = [utcDay(days - 1), utcDay(0)];
            setFrom(a);
            setTo(b);
            setRange(`from=${a}&to=${b}`);
        }}>{label}</button>
    );
    const heading = (text: string, file?: string) => (
        <div className="a-heading"><h2>{text}</h2>{file && <a className="btn-secondary" href={`/api/admin/reports/${file}.csv?${range}`} download>CSV download</a>}</div>
    );
    const totals: Column<GameTotals>[] = [['Lagaya', x => chips(x.bet), 'num'], ['Jeeta', x => chips(x.won), 'num'], ['House ka fayda', x => <Signed n={x.house} />, 'num']];
    const people = (rows: Winner[]) => <Table rows={rows} empty="Koi nahi." columns={[
        ['Player', p => <PlayerLink id={p.playerId} name={p.username} />], ['Rounds', p => p.rounds, 'num'], ['Lagaya', p => chips(p.bet), 'num'], ['Jeeta', p => chips(p.won), 'num'], ['Jeet / haar', p => <Signed n={p.net} />, 'num']
    ]} />;
    const date = (label: string, value: string, set: (value: string) => void) => (
        <input className="field-input" type="date" aria-label={label} value={value} max={utcDay(0)} required onChange={e => set(e.target.value)} />
    );
    return (
        <>
            <h1>Reports</h1>
            <form className="a-row" onSubmit={e => { e.preventDefault(); setRange(`from=${from}&to=${to}`); }}>
                {date('Kab se', from, setFrom)}{date('Kab tak', to, setTo)}
                <button className="btn-promo-action">Dikhayein</button>
                {quick('Aaj', 1)}{quick('7 din', 7)}{quick('30 din', 30)}
            </form>
            <p className="a-note">Din UTC ke hisaab se hain. Round us din gina jaata hai jab khatam hua. 3 Patti aur Rummy mein players aapas mein khelte hain, isliye wahan house ka fayda ₹0 hota hai.</p>
            <Loaded state={state}>{r => (
                <>
                    <Stats items={[['House ka fayda', <Signed key="h" n={r.total.house} />], ['Lagaya', chips(r.total.bet)], ['Jeeta', chips(r.total.won)], ['Rounds', r.total.rounds], ['Khelne wale players', r.total.players],
                        ['Games ke bahar diye chips', chips(r.given.reduce((sum, g) => sum + g.chips, 0))]]} />
                    {heading('Har game', 'games')}
                    <Table rows={r.games} empty="In dino mein koi game nahi hua." columns={[['Game', g => gameName(g.game)], ['Rounds', g => g.rounds, 'num'], ['Players', g => g.players, 'num'], ...totals]} />
                    {heading('Har din', 'days')}
                    <Table rows={[...r.days].reverse()} columns={[['Din', d => d.day], ['Naye players', d => d.joined, 'num'], ['Rounds', d => d.rounds, 'num'], ['Players', d => d.players, 'num'], ...totals]} />
                    {heading('Sabse zyada jeetne wale', 'players')}{people(r.winners)}
                    {heading('Sabse zyada haarne wale')}{people(r.losers)}
                    {heading('Games ke bahar chips')}
                    <Table rows={r.given} columns={[['Wajah', g => reasonName(g.reason)], ['Kitni baar', g => g.times, 'num'], ['Chips', g => <Signed n={g.chips} />, 'num']]} />
                </>
            )}</Loaded>
        </>
    );
}

interface Pair { players: { playerId: string; username: string; net: number }[]; together: number; share: number; referred: boolean }
function Suspicious() {
    const state = useLoad(() => api<{ rows: Pair[] }>('suspicious'), []);
    const player = (i: number) => (r: Pair) => <><PlayerLink id={r.players[i].playerId} name={r.players[i].username} /> <Signed n={r.players[i].net} /></>;
    return (
        <>
            <h1>Shak: baar-baar saath khelne wale</h1>
            <p className="a-note">Pichhle 30 din mein 3 Patti ya Rummy ke 5 ya zyada hands saath khelne wale jode. Ye sirf ishara hai, saboot nahi: kam players hon to wahi log baar-baar milte hain. Ek lagataar haare aur doosra jeete to dhyan se dekhein.</p>
            <Loaded state={state}>{({ rows }) => <Table rows={rows} empty="Aisa koi joda nahi mila." columns={[
                ['Player 1 (saath mein jeet / haar)', player(0)], ['Player 2 (saath mein jeet / haar)', player(1)], ['Saath hands', r => r.together, 'num'],
                ['Kam khelne wale ke hands ka hissa', r => `${r.share}%`, 'num'], ['Referral', r => (r.referred ? 'Haan' : '–')]
            ]} />}</Loaded>
        </>
    );
}

function Log() {
    const [filter, setFilter] = useState('');
    return (
        <>
            <h1>Admin log</h1>
            <form className="a-row" onSubmit={e => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                setFilter(new URLSearchParams({ admin: String(values.get('admin')).trim().toLowerCase(), action: String(values.get('action')) }).toString());
            }}>
                <input className="field-input" name="admin" placeholder="Admin ka username" aria-label="Admin" autoCapitalize="off" />
                <select className="field-input" name="action" aria-label="Kaam"><option value="">Sab kaam</option>{Object.entries(ACTIONS).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select>
                <button className="btn-promo-action">Dikhayein</button>
            </form>
            <PagedTable<LogRow> path={`log?${filter}`} columns={[
                ['Samay', g => time(g.at)], ['Admin', g => g.admin], ['Kaam', g => ACTIONS[g.action] || g.action],
                ['Player', g => (g.playerId ? <PlayerLink id={g.playerId} /> : '–')], ['Detail', logDetail, 'wrap']
            ]} />
        </>
    );
}

function Security() {
    const { show } = usePanel();
    const state = useLoad(() => api<{ backupCodes: number }>('security'), []);
    return (
        <>
            <h1>Security</h1>
            <p>Authenticator app juda hua hai. Har login mein uska code lagta hai.</p>
            <Loaded state={state}>{({ backupCodes: left }) => <p className={left < 3 ? 'a-error' : ''}>{left} backup code bache hain.{left < 3 && ' Naye bana lein.'}</p>}</Loaded>
            <div className="a-row"><button className="btn-promo-action" onClick={() => show(<ReplaceAppDialog />)}>Naya phone ya naye backup codes</button></div>
            <p className="a-note">Naya app jodne par purana app aur purane backup codes band ho jaate hain.</p>
        </>
    );
}

export const MENU: [name: string, title: string, Page: () => ReactNode, role: Role][] = [
    ['dashboard', 'Dashboard', Dashboard, 'manager'], ['support', 'Support', SupportList, 'support'], ['users', 'Players', Players, 'support'], ['rounds', 'Rounds', Rounds, 'support'],
    ['games', 'Games', Games, 'manager'], ['reports', 'Reports', Reports, 'manager'], ['suspicious', 'Shak', Suspicious, 'manager'], ['club', 'Club settings', ClubPage, 'manager'],
    ['team', 'Team', TeamPage, 'owner'], ['log', 'Admin log', Log, 'owner'], ['security', 'Security', Security, 'support']
];
export { PlayerPage };
