// The admin API and the words for what it returns
export class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T = unknown>(path: string, body?: object): Promise<T> {
    let res: Response;
    let data;
    try {
        res = await fetch(`/api/admin/${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        data = await res.json();
    } catch {
        throw new ApiError('Server se connection nahi ho paya.', 0);
    }
    if (!res.ok) throw new ApiError(data.error, res.status);
    return data;
}

export interface Page<T> { rows: T[]; next: number | null }
export interface Player { playerId: string; username: string; status: string; balance: number; createdAt: string }
export interface PlayerDetails extends Player { contact: string; totalWins: number; referredBy: string | null; referred: number; devices: number; notes: { at: string; admin: string; text: string }[]; hands: { id: string; game: string; status: string; at: string; net: number }[] }
export type Role = 'support' | 'manager' | 'owner';
export interface Club { maintenance: boolean; notice: string; contact: string; register: boolean; spin: boolean; signupChips: number; referralChips: number; chipsPerDay: number }
export interface Team {
    admins: { username: string; role: Role; active: boolean; secondFactor: boolean; lastLogin: string | null }[];
    invites: { username: string; role: Role; expiresAt: string }[];
}
export interface Invite { username: string; role: Role; code: string; hours: number }
export interface Thread { playerId: string; username: string; waiting: boolean; at: string; last: string; mine: boolean }
export interface Conversation { playerId: string; username: string; status: string; waiting: boolean; messages: { id: number; at: string; admin: string | null; text: string }[] }
export interface Round { id: string; game: string; status: string; at: string; players: number; bet: number; won: number }
export interface LedgerRow { at: string; reason: string; amount: number; balance: number }
export interface Hand { id: string; game: string; status: string; at: string; detail: unknown; chips: { username: string; reason: string; amount: number }[] }
export interface GameSetting { game: string; title: string; open: boolean; maxBet: number; bets: [number, number] | null }
export interface GameTotals { rounds: number; players: number; bet: number; won: number; house: number }
export interface Winner { playerId: string; username: string; rounds: number; bet: number; won: number; net: number }
export interface Report {
    total: GameTotals; games: (GameTotals & { game: string })[]; days: (GameTotals & { day: string; joined: number })[];
    winners: Winner[]; losers: Winner[]; given: { reason: string; times: number; chips: number }[];
}
export interface LogRow { at: string; admin: string; action: string; playerId: string | null; detail: Record<string, any> }

export const ROLES: Record<Role, [title: string, may: string]> = {
    support: ['Support', 'Players aur rounds dekhna, messages ke jawab, notes, aur player ke devices logout karna'],
    manager: ['Manager', 'Support ka sab kaam, aur block, chips, password reset, games ki limit, reports aur dashboard'],
    owner: ['Owner', 'Sab kuch: club settings, team aur admin log bhi']
};

export const GAMES: Record<string, string> = { teen_patti: '3 Patti', rummy: 'Rummy', coin_flip: 'Coin Flip', limbo: 'Limbo', gem_temple: 'Gem Temple', sky_builder: 'Sky Builder', dice: 'Dice', mines: 'Mines', chicken_road: 'Chicken Road', tower_rush: 'Tower Rush', balloon: 'Balloon Mania', dragon_tiger: 'Dragon vs Tiger', andar_bahar: 'Andar Bahar', aviator: 'Aviator', fortune_gems: 'Fortune Gems', wheelout: 'Wheel Out', scratch: 'Scratch & Win', color: 'Win Go', k3: 'K3 Lotre', '5d': '5D Lotre', trx: 'TRX Win Go', crash: 'Crash' };
const REASONS: Record<string, string> = { signup: 'Signup bonus', browser_game: 'Browser game (purana)', daily_spin: 'Daily spin', free_chips: 'Free chips', admin: 'Admin ne badla' };
const STEPS: Record<string, string> = { boot: 'boot', bet: 'bet', win: 'jeet', return: 'wapas', refund: 'refund' };
export const ACTIONS: Record<string, string> = { setup: 'Admin banaya / password badla', login: 'Login', login_failed: 'Galat password', code_failed: 'Galat 2FA code', backup_code: 'Backup code se login / badlav', '2fa': 'Authenticator app joda', export: 'Report download', reset_code: 'Password reset code banaya', reset_used: 'Player ne reset code se password badla', block: 'Block', unblock: 'Unblock', chips: 'Chips badle', game: 'Game setting', club: 'Club settings', invite: 'Invite code banaya', invite_cancel: 'Invite code cancel', team: 'Admin badla', support_done: 'Message bina jawab band', logout_devices: 'Player ke devices logout' };
const CLUB: Record<string, string> = { maintenance: 'maintenance', notice: 'notice', contact: 'contact', register: 'naye accounts', spin: 'daily spin', signupChips: 'signup chips', referralChips: 'referral bonus', chipsPerDay: 'free chips roz' };
const shown = (value: unknown) => (typeof value === 'boolean' ? (value ? 'chalu' : 'band') : typeof value === 'number' ? chips(value) : `"${value}"`);
export const PHASES: Record<string, string> = { waiting: 'Intezaar', starting: 'Shuru ho raha hai', betting: 'Khel rahe hain', playing: 'Khel rahe hain', show: 'Hand khatam' };
export const HAND_STATUS: Record<string, string> = { open: 'Chal raha hai', done: 'Poora', refunded: 'Refund hua' };

export const chips = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const time = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
export const gameName = (game: string) => GAMES[game] || game;
export function reasonName(reason: string) {
    if (REASONS[reason]) return REASONS[reason];
    const cut = reason.lastIndexOf('_');
    return `${gameName(reason.slice(0, cut))}: ${STEPS[reason.slice(cut + 1)] || reason.slice(cut + 1)}`;
}
export function logDetail({ action, detail: d }: LogRow) {
    if (action === 'export') return `${d.file}: ${d.from} se ${d.to}`;
    if (action === 'game') return `${d.game} ${d.open ? 'chalu' : 'band'}, sabse badi bet ${chips(d.maxBet)}: ${d.reason}`;
    if (action === 'club') return `${Object.entries(d.changes).map(([name, value]) => `${CLUB[name] || name} ${shown(value)}`).join(', ') || 'koi badlav nahi'}: ${d.reason}`;
    if (action === 'invite' || action === 'team') return `${d.username}, ${ROLES[d.role as Role]?.[0] || d.role}${d.active === false ? ', band' : ''}: ${d.reason}`;
    if (action === 'invite_cancel') return d.username;
    return [d.amount ? `${d.amount > 0 ? '+' : '−'}${chips(Math.abs(d.amount))}` : '', d.reason].filter(Boolean).join(': ');
}
