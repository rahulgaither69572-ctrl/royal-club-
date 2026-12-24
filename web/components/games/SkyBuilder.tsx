'use client';
// Sky Builder. The server decides every floor (server/skyBuilder.js); the crane is only a picture of it
import { useCallback, useEffect, useRef, useState } from 'react';
import { SKY_BUILDER as SKY } from '@games/skyBuilderRules.js';
import type { Floor, Tower } from '@games/skyBuilderRules.js';
import { request, rupees } from '@/lib/api';
import { ART } from '@/lib/art';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { useSend } from '@/lib/useBets';
import { FairLink } from './FairLink';
import { GamePage } from './GamePage';
import { skyScene } from './skyScene';
import type { SkyScene } from './skyScene';
import { isCalm, Stage, useDirector } from './Stage';

type Round = Tower & { id: string; open: boolean };
interface Row { name: string; cost: number; payout: number; at: string }
type Tab = 'players' | 'mine' | 'top';
type Overview = Record<Tab, Row[]> & { round: Round | null };

const TABS: [Tab, string][] = [['players', 'Players'], ['mine', 'Mere rounds'], ['top', 'Top (24h)']];
const NAMES: Partial<Record<Floor['kind'], string>> = { triple: 'Teen floor ek saath! ', gold: 'Golden floor! ', gift: 'Gift floor! ', bonus: 'Bonus! ' };
const times = (total: number) => `${(Math.floor(total / 100) / 100).toFixed(2)}x`;
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const START = { text: 'Bet chunein aur BUILD dabayein.', look: '' };

export function SkyBuilder() {
    const { user, toast, open: openDialog, setWallet, addWallet } = useClub();
    const playerId = user?.playerId;
    const [amount, setAmount] = useState(100);
    const [typed, setTyped] = useState('100');
    const [boost, setBoost] = useState(false);
    const [auto, setAuto] = useState(false);
    const [target, setTarget] = useState('2.00');
    const [round, setRound] = useState<Round | null>(null); // as far as it has been shown; also after it is over
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(START);
    const [confirming, setConfirming] = useState(false);
    const [lists, setLists] = useState<Overview | null>(null);
    const [tab, setTab] = useState<Tab>('players');
    const director = useDirector<SkyScene>();
    const [make] = useState(() => skyScene(director));
    const running = useRef(false);
    const player = useRef(playerId);
    player.current = playerId;
    const playing = !!round?.open;
    const send = useSend(() => { if (playing) toast('Aapka Sky Builder round save hai. Wapas aakar wahin se khel sakte hain.'); });

    const work = (on: boolean) => {
        running.current = on;
        setBusy(on);
    };
    const takeOver = useCallback((next: Round) => {
        setRound(next);
        setAmount(next.amount);
        setTyped(String(next.amount));
        setBoost(next.boost);
        void director.act(scene => scene.show(next.floors));
    }, [director]);

    // The lists of rounds, and the round that was left open
    const load = useCallback(async (pickUp: boolean) => {
        const res = await request<Overview>('games/sky-builder');
        if (!res.ok || player.current !== playerId) return;
        setLists(res);
        if (!pickUp || running.current || !res.round) return;
        takeOver(res.round);
        setMessage({ text: 'Aapka pichhla round yahin se chalu hai.', look: '' });
    }, [playerId, takeOver]);
    useEffect(() => {
        if (!playerId) return;
        void load(true);
        return () => { // logged out
            setRound(null);
            setLists(null);
            setAuto(false);
            setMessage(START);
            void director.act(scene => scene.show([]));
        };
    }, [playerId, load, director]);

    async function act(path: 'start' | 'build' | 'cash-out', body: object, before: Round | null) {
        if (running.current || !playerId) return;
        work(true);
        setMessage({ text: '', look: '' });
        const res = await send<{ round: Round; balance: number }>(`games/sky-builder/${path}`, body);
        if (!res) return work(false);
        if (!res.ok) {
            work(false);
            setAuto(false);
            toast(res.msg, 'error');
            return void load(true); // it may have gone on in another window
        }
        const next = res.round;
        const prize = next.open ? 0 : next.payout;
        if (!next.open) saveBet(playerId, 'Sky Builder', next.cost, next.payout / next.cost, next.payout);
        setWallet(playerId, res.balance - prize);
        const seen = before ? before.floors.length : 0;
        if (!before && next.floors.length > 1) {
            takeOver(next);
            toast('Aapka pichhla round abhi chalu hai.');
        } else {
            for (let i = seen; i < next.floors.length; i++) {
                const floor = next.floors[i];
                await director.act(scene => scene.drop(floor));
                if (player.current !== playerId) return work(false);
                setRound({ ...next, open: true, floors: next.floors.slice(0, i + 1), total: floor.total });
                if (floor.kind === 'fall') break;
                play('chip');
                setMessage({ text: `${NAMES[floor.kind] ?? ''}${floor.factors.map(f => `×${f / 100}`).join(' ')}`, look: NAMES[floor.kind] ? 'won' : '' });
                await wait(isCalm() ? 50 : 240);
            }
            setRound(next);
        }
        addWallet(playerId, prize);
        work(false);
        if (next.open) return;
        const won = next.payout > 0;
        setMessage(won ? { text: `${rupees(next.payout)} mile (${times(next.total)})`, look: 'won' } : { text: 'Tower gir gaya!', look: 'lost' });
        play(won ? 'win' : 'lose');
        void load(false);
    }

    function start(bonus: boolean) {
        if (!user) return openDialog('login');
        if (running.current) return;
        setRound(null);
        void director.act(scene => scene.show([]));
        void act('start', { amount, boost, bonus }, null);
    }
    const build = () => (playing ? void act('build', { id: round!.id, floors: round!.floors.length }, round) : start(false));
    const cashOut = () => { if (playing) void act('cash-out', { id: round!.id }, round); };

    // Auto goes on with a round until the chosen multiplier; it never starts one
    const goal = limit(Math.round(parseFloat(target) * SKY.UNIT) || 2 * SKY.UNIT, 1.01 * SKY.UNIT, SKY.MAX);
    const goOn = useRef(() => {});
    goOn.current = () => (round!.total >= goal ? cashOut() : build());
    useEffect(() => {
        if (!auto || !playing || busy) return;
        const timer = setTimeout(() => goOn.current(), 350);
        return () => clearTimeout(timer);
    }, [auto, playing, busy, round]);

    // The bonus costs 10 bets, so it needs a second press
    useEffect(() => {
        if (!confirming) return;
        const timer = setTimeout(setConfirming, 4000, false);
        return () => clearTimeout(timer);
    }, [confirming]);
    function buyBonus() {
        if (user && !confirming) return setConfirming(true);
        setConfirming(false);
        start(true);
    }

    const fixed = playing || busy;
    function choose(value: number) {
        const next = limit(Math.round(value) || 0, SKY.MIN_BET, SKY.MAX_BET);
        setAmount(next);
        setTyped(String(next));
        setConfirming(false);
    }
    const step = playing ? SKY.nextStep(round!) : 1;
    const toGift = SKY.GIFT_EVERY - 1 - (step - 1) % SKY.GIFT_EVERY;
    const chance = SKY.chance(step, boost, playing && round!.bonus);
    const rows = lists?.[tab] ?? [];
    return (
        <GamePage id="sky-builder" side={<>RTP: <strong className="gold">97%</strong></>}>
            <div className="sb-layout">
                <div className="sb-game">
                    <div className="sb-scene">
                        <Stage make={make} director={director} />
                        <div className="sb-readout">
                            <div className={`sb-total ${round && round.total === 0 ? 'lost' : ''}`}>{times(round?.total ?? SKY.UNIT)}</div>
                            <div className={`sb-message ${message.look}`} role="status">{message.text}</div>
                        </div>
                        <div className="sb-meter" role="img" aria-label={`Gift floor tak ${toGift} floor baaki`}>
                            <svg viewBox="0 0 120 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ART['sky-gift'] }} />
                            <div><i style={{ height: `${100 - toGift / (SKY.GIFT_EVERY - 1) * 100}%` }} /></div>
                        </div>
                        <button className={`sb-side sb-boost ${boost ? 'active' : ''}`} aria-pressed={boost} disabled={fixed} onClick={() => { play('click'); setBoost(!boost); }}><b>2X</b><span>Chance</span></button>
                        <button className="sb-side sb-bonus" disabled={fixed} onClick={buyBonus}><b>Buy bonus</b><span>{confirming ? 'Pakka? Dabayein' : rupees(SKY.cost(amount, true))}</span></button>
                    </div>
                    <div className="sb-controls">
                        <div className="sb-bet">
                            <button className="btn-secondary" aria-label="Bet kam karein" disabled={fixed} onClick={() => choose(amount - 50)}>−</button>
                            <input className="field-input" type="number" min={SKY.MIN_BET} max={SKY.MAX_BET} step={10} inputMode="numeric" aria-label="Bet" disabled={fixed} value={typed}
                                onChange={e => setTyped(e.target.value)} onBlur={() => choose(Number(typed))} onKeyDown={e => { if (e.key === 'Enter') choose(Number(typed)); }} />
                            <button className="btn-secondary" aria-label="Bet badhayein" disabled={fixed} onClick={() => choose(amount + 50)}>+</button>
                            <button className="btn-secondary" disabled={fixed} onClick={() => choose(user?.wallet ?? 0)}>Max</button>
                            <button className="btn-secondary" disabled={fixed} onClick={() => choose(amount * 2)}>X2</button>
                        </div>
                        <div className="sb-auto-row">
                            <button className={`btn-secondary ${auto ? 'active' : ''}`} aria-pressed={auto} onClick={() => { play('click'); setAuto(!auto); }}>Auto</button>
                            <label htmlFor="sb-auto-target">Cash out</label>
                            <input className="field-input" id="sb-auto-target" type="number" min="1.01" max="5000" step="0.1" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} /> x
                        </div>
                        <div className="sb-actions">
                            {playing && <button className="btn-cashout-glow" disabled={busy} onClick={cashOut}>CASH OUT {rupees(SKY.payout(round!.amount, round!.total))}</button>}
                            <button className="btn-promo-action" disabled={busy} onClick={build}>{!user ? 'LOG IN' : playing ? 'BUILD' : `BUILD ${rupees(amount)}`}</button>
                        </div>
                        <div className="sb-chance">Agla floor tikne ka chance: {(chance * 100).toFixed(1)}%</div>
                    </div>
                </div>
                <aside className="sb-panel">
                    <div className="sb-tabs">
                        {TABS.map(([id, title]) => <button key={id} aria-pressed={tab === id} onClick={() => { play('click'); setTab(id); }}>{title}</button>)}
                    </div>
                    <table className="record-table">
                        <thead><tr><th>Player</th><th>Bet</th><th>Mila</th><th>Samay</th></tr></thead>
                        <tbody>
                            {rows.map((r, i) => (
                                <tr key={i}><td>{r.name}</td><td>{rupees(r.cost)}</td><td className={r.payout > r.cost ? 'payout-win' : ''}>{rupees(r.payout)}</td>
                                    <td>{new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td></tr>
                            ))}
                        </tbody>
                    </table>
                    {!rows.length && <p className="modal-text">Abhi koi round nahi hai.</p>}
                </aside>
            </div>
            <div className="gt-info">
                <p>Har floor tikne par multiplier badhta hai. Tower girne se pehle cash out karein, warna bet jaati hai. Floor tikega ya nahi, ye <strong>server ka random result</strong> hai: button dabane ki timing se farq nahi padta.</p>
                <p><strong>Golden floor</strong> 1.5x se 10x tak guna karta hai, aur <strong>teen floor</strong> ek saath lag sakte hain. Har 8va floor <strong>Gift floor</strong> hai: 1.2x se 3x, par uske girne ka khatra zyada hai.</p>
                <p><strong>2X Chance</strong> golden aur teen floor ka chance dugna karta hai, par tower thoda zyada girta hai. <strong>Buy bonus</strong> ki keemat 10 bet hai aur round bet ke 3x se 70x par shuru hota hai. Zyada se zyada 5,000x.</p>
                <FairLink<Tower> game="sky_builder" title="Sky Builder" columns={['Bet', 'Floors', 'Mila']}
                    cells={r => [rupees(r.cost), r.floors.map(f => (f.kind === 'fall' ? 'gira' : f.factors.map(x => `×${x / 100}`).join(' '))).join(', '), rupees(r.payout)]}
                    verify={(seeds, r) => {
                        // Builds the same number of floors again and compares every one
                        let again: Tower = { ...r, floors: [], total: SKY.UNIT };
                        while (again.floors.length < r.floors.length) again = SKY.build(again, seeds.serverSeed, seeds.clientSeed, sha256);
                        const same = (a: Floor, b: Floor) => a.kind === b.kind && a.total === b.total && a.factors.join() === b.factors.join();
                        return again.floors.every((f, i) => same(f, r.floors[i])) && SKY.payout(r.amount, again.total) === r.payout;
                    }} />
            </div>
        </GamePage>
    );
}
