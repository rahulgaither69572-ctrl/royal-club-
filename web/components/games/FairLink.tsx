'use client';
// "Provably fair" of the games that use the player's seeds on the server (server/fairness.js)
import { useEffect, useState } from 'react';
import { request } from '@/lib/api';
import type { Answer } from '@/lib/api';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { Dialog } from '../Dialog';

export interface Seeds { serverSeed: string; clientSeed: string; nonce: number }
interface Fair<R> {
    serverHash: string; clientSeed: string; played: number; nextServerHash: string;
    previous: { serverSeed: string; serverHash: string; clientSeed: string; rounds: (R & { nonce: number })[] } | null;
}
interface Props<R> { game: string; title: string; columns: string[]; cells(round: R): (string | number)[]; verify(seeds: Seeds, round: R): boolean }

const newSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

function SeedDialog<R>({ game, title, columns, cells, verify, onClose }: Props<R> & { onClose(): void }) {
    const { toast } = useClub();
    const [fair, setFair] = useState<Fair<R> | null>(null);
    const [seed, setSeed] = useState('');
    const [busy, setBusy] = useState(false);
    const show = (res: Answer<Fair<R>>) => {
        if (!res.ok) return toast(res.msg, 'error');
        setFair(res);
        setSeed(newSeed());
    };
    useEffect(() => {
        void request<Fair<R>>(`fair?game=${game}`).then(show);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
    }, []);
    async function rotate() {
        setBusy(true);
        show(await request<Fair<R>>('fair/rotate', { clientSeed: seed.trim(), game }));
        setBusy(false);
    }
    const old = fair?.previous;
    return (
        <Dialog label="Provably fair" className="wide" onClose={onClose}>
            <h2 className="modal-title">{title}: provably fair</h2>
            <p className="modal-text">Har result server seed, aapke client seed aur round number ke SHA-256 se banta hai. Server seed ka hash aapko khelne se pehle dikhta hai, isliye server use baad mein badal nahi sakta. Seeds badalne par purana server seed khulta hai aur aapka browser uske rounds dobara ginta hai.</p>
            <dl className="fair-list">
                <div><dt>Server seed ka hash (abhi)</dt><dd className="mono">{fair?.serverHash}</dd></div>
                <div><dt>Aapka client seed</dt><dd className="mono">{fair?.clientSeed}</dd></div>
                <div><dt>In seeds se khele rounds</dt><dd className="mono">{fair?.played}</dd></div>
                <div><dt>Agle server seed ka hash</dt><dd className="mono">{fair?.nextServerHash}</dd></div>
            </dl>
            <label htmlFor="new-seed" className="field-label">Naya client seed (apni marzi ka)</label>
            <input id="new-seed" className="field-input" maxLength={64} autoComplete="off" spellCheck={false} value={seed} onChange={e => setSeed(e.target.value)} />
            <button className="btn-promo-action btn-block lf-rotate" disabled={busy || !fair} onClick={rotate}>Seeds badlein aur purane rounds jaanchein</button>
            {old && (
                <>
                    <dl className="fair-list">
                        <div><dt>Pichhla server seed (khul gaya)</dt><dd className="mono">{old.serverSeed}</dd></div>
                        <div><dt>Uska hash</dt><dd className="mono">{old.serverHash}</dd></div>
                        <div><dt>Uska client seed</dt><dd className="mono">{old.clientSeed}</dd></div>
                    </dl>
                    <table className="record-table">
                        <thead><tr>{['Round', ...columns, 'Jaanch'].map(c => <th key={c}>{c}</th>)}</tr></thead>
                        <tbody>
                            {old.rounds.length === 0 && <tr><td colSpan={columns.length + 2}>In seeds se is game ka koi round nahi khela gaya.</td></tr>}
                            {old.rounds.map(r => (
                                <tr key={r.nonce}><td>{r.nonce}</td>{cells(r).map((c, i) => <td key={i}>{c}</td>)}
                                    <td>{sha256(old.serverSeed) === old.serverHash && verify({ ...old, nonce: r.nonce }, r) ? <span className="payout-win">Sahi</span> : <span className="payout-loss">Galat</span>}</td></tr>
                            ))}
                        </tbody>
                    </table>
                </>
            )}
        </Dialog>
    );
}

export function FairLink<R>(props: Props<R>) {
    const { user, open } = useClub();
    const [shown, setShown] = useState(false);
    return (
        <>
            <button className="btn-guest-link limbo-fair-link" onClick={() => (user ? setShown(true) : open('login'))}>Provably fair: rounds jaanchein</button>
            {shown && <SeedDialog {...props} onClose={() => setShown(false)} />}
        </>
    );
}
