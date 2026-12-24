'use client';
// Daily spin and free chips. The server decides and limits both (server/rewards.js); this file shows them
import { useEffect, useState } from 'react';
import { request, requestOnce, rupees } from '@/lib/api';
import type { User } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { Dialog } from './Dialog';

interface Rewards { open: boolean; spun: boolean; chipsLeft: number; wheel: number[]; choices: number[] }

function useRewards(open: boolean) {
    const { toast, close } = useClub();
    const [state, setState] = useState<Rewards | null>(null);
    useEffect(() => {
        if (!open) return setState(null);
        let gone = false;
        request<Rewards>('rewards').then(res => {
            if (gone) return;
            if (res.ok) return setState(res);
            toast(res.msg, 'error');
            close();
        });
        return () => { gone = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
    }, [open]);
    return [state, setState] as const;
}

const COLORS: Record<number, string> = { 0: '#3a4045', 20: '#2f5d50', 30: '#a4622f' };
const point = (degrees: number, r: number) => [Math.sin(degrees * Math.PI / 180) * r, -Math.cos(degrees * Math.PI / 180) * r].map(n => n.toFixed(2)).join(' ');

// Slice 0 starts at the top; the rest follow clockwise
function Wheel({ prizes, rotation }: { prizes: number[]; rotation: number }) {
    const angle = 360 / prizes.length;
    return (
        <div className="wheel-frame">
            <div className="wheel-pointer" />
            <div className="wheel-disc" style={{ transform: `rotate(${rotation}deg)`, transition: rotation ? 'transform 3.8s cubic-bezier(0.12, 0.9, 0.22, 1)' : 'none' }}>
                <svg viewBox="-150 -150 300 300" width="100%" height="100%">
                    {prizes.map((prize, i) => (
                        <g key={i}>
                            <path d={`M0 0L${point(i * angle, 142)}A142 142 0 0 1 ${point((i + 1) * angle, 142)}Z`} fill={COLORS[prize] || '#31507a'} stroke="#15191c" strokeWidth="2" />
                            <text transform={`rotate(${(i + 0.5) * angle}) translate(0 -91)`} fill="#fff" fontSize="15" fontWeight="700" textAnchor="middle" dominantBaseline="central">{rupees(prize)}</text>
                        </g>
                    ))}
                    <circle r="22" fill="#15191c" stroke="#dcb15c" strokeWidth="3" />
                </svg>
            </div>
        </div>
    );
}

export function SpinDialog() {
    const { user, dialog, close, setWallet } = useClub();
    const isOpen = dialog === 'spin' && !!user;
    const [rewards, setRewards] = useRewards(isOpen);
    const [spinning, setSpinning] = useState(false);
    const [rotation, setRotation] = useState(0);
    const [text, setText] = useState('');
    useEffect(() => {
        if (isOpen) return;
        setRotation(0);
        setText('');
        setSpinning(false);
    }, [isOpen]);
    if (!isOpen || !rewards) return null;
    const { wheel, spun, open } = rewards;

    async function spin() {
        const { playerId } = user!;
        setSpinning(true);
        setText('Wheel ghoom raha hai...');
        const res = await requestOnce<{ slice: number; prize: number }>('rewards/spin', {});
        if (!res.ok) {
            setSpinning(false);
            setText(res.msg);
            if (res.status === 409) setRewards(r => r && { ...r, spun: true });
            return;
        }
        play('cardFlip');
        // Until the middle of the slice, give or take a little, is under the pointer
        const angle = 360 / wheel.length;
        setRotation(360 * 7 - (res.slice + 0.5) * angle + (Math.random() - 0.5) * angle * 0.4);
        await new Promise(resolve => setTimeout(resolve, 3950));
        setSpinning(false);
        setText(res.prize ? `Aapko ${rupees(res.prize)} mile!` : 'Aaj ₹0. Kal phir try karein.');
        setRewards(r => r && { ...r, spun: true });
        play(res.prize ? 'win' : 'lose');
        const me = await request<{ user: User }>('me');
        if (me.ok) setWallet(playerId, me.user.wallet);
    }

    const prizes = [...new Set(wheel)].sort((a, b) => a - b).map(rupees).join(', ');
    return (
        <Dialog label="Daily spin" className="center" onClose={close}>
            <h2 className="modal-title">Daily spin</h2>
            <p className="modal-text">Roz ek free spin. Inaam: {prizes}. Har hisse ka chance barabar hai.</p>
            <div className="spin-wheel-container">
                <Wheel prizes={wheel} rotation={rotation} />
                <div className="spin-result" aria-live="polite">{text}</div>
                <button className="btn-spin-now" disabled={spinning || spun || !open} onClick={spin}>{!open && !spun ? 'Spin abhi band hai' : spun ? 'Kal phir aayein' : 'Spin karein'}</button>
            </div>
        </Dialog>
    );
}

export function ChipsDialog() {
    const { user, dialog, close, setWallet, toast } = useClub();
    const isOpen = dialog === 'chips' && !!user;
    const [rewards, setRewards] = useRewards(isOpen);
    const [busy, setBusy] = useState(false);
    if (!isOpen || !rewards) return null;

    async function take(amount: number) {
        const { playerId } = user!;
        setBusy(true);
        const res = await requestOnce<{ balance: number; chipsLeft: number }>('rewards/chips', { amount });
        setBusy(false);
        if (!res.ok) return toast(res.msg, 'error');
        setRewards(r => r && { ...r, chipsLeft: res.chipsLeft });
        setWallet(playerId, res.balance);
        play('win');
        toast(`${rupees(amount)} test chips mil gaye.`, 'success');
        close();
    }
    return (
        <Dialog label="Free test chips" onClose={close}>
            <h2 className="modal-title">Free test chips</h2>
            <p className="modal-text">Sirf yahan khelne ke liye, koi payment nahi. Aaj {rupees(rewards.chipsLeft)} aur le sakte hain.</p>
            <div className="deposit-options-grid">
                {rewards.choices.map(c => <button key={c} className="deposit-option-btn" disabled={busy || c > rewards.chipsLeft} onClick={() => take(c)}>{rupees(c)}</button>)}
            </div>
        </Dialog>
    );
}
