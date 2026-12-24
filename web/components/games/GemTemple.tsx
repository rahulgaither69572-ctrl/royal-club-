'use client';
// Gem Temple: a 3x3 slot with 5 lines, a multiplier reel and a prize wheel. The server plays each spin
import { useRef, useState } from 'react';
import { GEM_TEMPLE } from '@games/gemTempleRules.js';
import type { Gem, Spin } from '@games/gemTempleRules.js';
import { rupees } from '@/lib/api';
import { ART } from '@/lib/art';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { useInstant } from '@/lib/useBets';
import { FairLink } from './FairLink';
import { Chips, GamePage, useChip } from './GamePage';
import { gemTempleScene } from './gemTempleScene';
import type { GemScene } from './gemTempleScene';
import { Stage, useDirector } from './Stage';

type Played = Spin & { amount: number; extra: boolean; cost: number };
const NAMES: Record<Gem, string> = { wild: 'Wild', ruby: 'Ruby', sapphire: 'Sapphire', emerald: 'Emerald', a: 'A', k: 'K', q: 'Q', j: 'J' };

export function GemTemple() {
    const { user } = useClub();
    const [chip, setChip] = useChip('gt', 100);
    const [extra, setExtra] = useState(false);
    const [fast, setFast] = useState(false);
    const [auto, showAuto] = useState(0);
    const [message, setMessage] = useState({ text: 'Spin dabayein. 5 lines: 3 rows aur 2 diagonals.', look: '' });
    const [win, setWin] = useState(0);
    const { busy, bet } = useInstant('Gem Temple');
    const director = useDirector<GemScene>();
    const [make] = useState(() => gemTempleScene(director));

    const now = useRef({ chip, extra, fast, bet }); // auto spins go on with what is chosen then
    now.current = { chip, extra, fast, bet };
    const left = useRef(0);
    const running = useRef(false);
    const setAuto = (spins: number) => {
        left.current = spins;
        showAuto(spins);
    };

    const spinOnce = () => now.current.bet<Played>('games/gem-temple', { amount: now.current.chip, extra: now.current.extra }, async ({ grid, special, wheel, payout, amount }) => {
        await director.act(scene => scene.spin(grid, special, now.current.extra, now.current.fast));
        const wins = GEM_TEMPLE.wins(grid);
        await director.act(scene => scene.showWins(wins.map(w => w.cells), wins.length > 0 || wheel > 0, payout >= amount * 5));
        if (wheel) {
            setMessage({ text: 'Lucky wheel!', look: '' });
            await director.act(scene => scene.turnWheel(wheel));
        }
        setWin(payout);
        const factor = special === 'wheel' ? 1 : special;
        const parts = [...(wins.length ? [`${wins.length} line${factor > 1 ? ` × ${factor}` : ''}`] : []), ...(wheel ? [`wheel ${wheel}x`] : [])];
        setMessage(payout > 0 ? { text: `${rupees(payout)} mile (${parts.join(' + ')})`, look: 'won' } : { text: 'Is baar nahi.', look: '' });
        play(payout > 0 ? 'win' : 'lose');
    });
    async function spin() {
        if (running.current) return;
        running.current = true;
        do {
            if (left.current) setAuto(left.current - 1);
            setWin(0);
            if (user) setMessage({ text: left.current ? `Auto spin: ${left.current} baaki` : 'Good luck!', look: '' });
            if (!await spinOnce()) {
                setAuto(0);
                setMessage({ text: '', look: '' });
            } else if (left.current) await new Promise(resolve => setTimeout(resolve, now.current.fast ? 400 : 1000));
        } while (left.current);
        running.current = false;
    }
    const toggle = (text: string, on: boolean, change: () => void, off = false) => (
        <button className={`btn-secondary ${on ? 'active' : ''}`} aria-pressed={on} disabled={off} onClick={() => { play('click'); change(); }}>{text}</button>
    );
    return (
        <GamePage id="gem-temple" side={<>RTP: <strong className="gold">97%</strong></>}>
            <div className="gt-stage">
                <div className="gt-machine"><Stage make={make} director={director} /></div>
                <div className={`gt-message ${message.look}`} role="status">{message.text}</div>
                <div className="gt-controls">
                    {toggle('Extra bet +50%', extra, () => setExtra(!extra), busy)}
                    <dl><div><dt>Spin ki keemat</dt><dd>{rupees(GEM_TEMPLE.cost(chip, extra))}</dd></div><div><dt>Jeet</dt><dd>{rupees(win)}</dd></div></dl>
                    {toggle('Turbo', fast, () => setFast(!fast))}
                    {toggle(auto ? `Stop (${auto})` : 'Auto 10', auto > 0, () => {
                        setAuto(left.current ? 0 : 10);
                        void spin();
                    })}
                    <button className="gt-spin" disabled={busy} onClick={spin}>{user ? 'SPIN' : 'LOG IN'}</button>
                </div>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
            </div>
            <div className="gt-info">
                <div className="gt-paytable">
                    {(Object.keys(NAMES) as Gem[]).map(name => (
                        <div key={name}><div className={`gt-cell gt-${name}`}><svg viewBox="0 0 100 100" role="img" aria-label={NAMES[name]} dangerouslySetInnerHTML={{ __html: ART[`gem-${name}`] }} /></div><b>{GEM_TEMPLE.SYMBOLS[name].pays}x</b></div>
                    ))}
                </div>
                <p>Ek line par teen same symbols par bet ka itna guna milta hai. Wild kisi bhi symbol ki jagah leta hai. Special reel ke beech wala multiplier poori line jeet par lagta hai. <strong>WHEEL</strong> aaye to lucky wheel 3x se 1000x tak ka inaam deta hai, line na bane tab bhi.</p>
                <p><strong>Extra bet:</strong> spin 50% mehnga hota hai, special reel se 1x hat jaata hai, aur wheel zyada baar aata hai. Sabse badi jeet bet ka 15,000x hai.</p>
                <FairLink<Played> game="gem_temple" title="Gem Temple" columns={['Bet', 'Reel', 'Mila']}
                    cells={r => [rupees(r.cost), r.special === 'wheel' ? `Wheel ${r.wheel}x` : `${r.special}x`, rupees(r.payout)]}
                    verify={(seeds, r) => {
                        const again = GEM_TEMPLE.play(seeds.serverSeed, seeds.clientSeed, seeds.nonce, r.amount, r.extra, sha256);
                        return again.payout === r.payout && again.special === r.special && again.wheel === r.wheel && again.grid.join() === r.grid.join();
                    }} />
            </div>
        </GamePage>
    );
}
