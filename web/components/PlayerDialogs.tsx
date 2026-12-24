'use client';
import { rupees } from '@/lib/api';
import { useClub } from '@/lib/club';
import type { ToastType } from '@/lib/club';
import { Dialog } from './Dialog';

// Without https there is no clipboard, so the text is shown instead
async function copy(text: string, done: string, toast: (text: string, type?: ToastType) => void) {
    try {
        await navigator.clipboard.writeText(text);
        toast(done, 'success');
    } catch { toast(text); }
}

export function ProfileDialog() {
    const { user, dialog, open, close, logout, toast, unread } = useClub();
    if (dialog !== 'profile' || !user) return null;
    const leave = async () => {
        const res = await logout();
        if (!res.ok) return toast(res.msg, 'error');
        toast('Aap logout ho gaye.');
        open('login');
    };
    const facts = [
        ['Contact', user.mobile], ['Balance', rupees(user.wallet)], ['Total won', rupees(user.totalWins)],
        ['Member since', new Date(user.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })]
    ];
    return (
        <Dialog label="Player profile" onClose={close}>
            <div className="profile-hero">
                <div className="profile-avatar-lg">{user.username.charAt(0).toUpperCase()}</div>
                <div><h2 className="modal-title">{user.username}</h2><span className="vip-level-pill">{user.vipLevel}</span></div>
            </div>
            <div className="player-id-box">
                <div><span className="pstat-label">Player ID</span><strong>{user.playerId}</strong></div>
                <button className="btn-secondary" onClick={() => copy(user.playerId, 'Player ID copy ho gaya.', toast)}>Copy ID</button>
            </div>
            <dl className="profile-stats">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <div className="modal-actions">
                <button className="btn-promo-action" onClick={() => open('chips')}>Add chips</button>
                <button className="btn-secondary" onClick={() => open('support')}>{unread ? 'Support: naya jawab' : 'Support'}</button>
                <button className="btn-secondary" onClick={leave}>Log out</button>
            </div>
        </Dialog>
    );
}

export function InviteDialog() {
    const { user, dialog, close, toast, info } = useClub();
    if (dialog !== 'invite' || !user) return null;
    return (
        <Dialog label="Invite a friend" onClose={close}>
            <h2 className="modal-title">Invite a friend</h2>
            <p className="modal-text">Dost is code se register karega{info && info.referralChips > 0 ? ` to use ${rupees(info.referralChips)} extra demo chips milenge` : ''}.</p>
            <div className="player-id-box"><div><span className="pstat-label">Your invite code</span><strong>{user.playerId}</strong></div></div>
            <button className="btn-promo-action btn-block" onClick={() => copy(`${location.origin}/?invite=${user.playerId}`, 'Invite link copy ho gaya.', toast)}>Copy invite link</button>
        </Dialog>
    );
}

export function FairDialog() {
    const { dialog, close } = useClub();
    if (dialog !== 'fair') return null;
    return (
        <Dialog label="Provably fair" className="wide" onClose={close}>
            <h2 className="modal-title">Provably fair</h2>
            <p className="modal-text">Bet wale games ke result server banata hai. Limbo, Crash, Mines, Win Go jaise games mein aap khud jaanch sakte hain ki result bet ke baad badla nahi gaya: game kholein aur neeche <strong>&quot;Provably fair: rounds jaanchein&quot;</strong> dabayein.</p>
            <p className="modal-text">Server apne seed ka hash khelne se pehle dikhata hai aur seed baad mein. Aapka browser usse har round dobara ginkar milata hai.</p>
            <p className="modal-text">3 Patti, Rummy, Coin Flip aur Daily spin mein ye jaanch abhi nahi hai.</p>
        </Dialog>
    );
}
