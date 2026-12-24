// What the lobby and the game screens (js/) share through the browser
type Sound = 'click' | 'win' | 'lose' | 'cardFlip' | 'chip' | 'tick';
declare global {
    interface Window { soundSystem?: Record<Sound, () => void> & { muted: boolean; toggleMute(): boolean } }
}
export const play = (sound: Sound) => window.soundSystem?.[sound]();

function read<T>(key: string): T[] {
    try {
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(list) ? list : [];
    } catch { return []; }
}
export interface Bet { game: string; bet: number; mult: number; payout: number }
export const myBets = (playerId: string) => read<Bet>(`gp_bets_${playerId}`); // also written by js/fairness.js
export function saveBet(playerId: string, game: string, bet: number, mult: number, payout: number) {
    const bets = [{ game, bet, mult: payout > 0 ? Number(mult.toFixed(2)) : 0, payout: Math.floor(payout) }, ...myBets(playerId)];
    localStorage.setItem(`gp_bets_${playerId}`, JSON.stringify(bets.slice(0, 30)));
}
export const recentGames = () => read<string>('rc_recent'); // newest first, also written by js/app.js
export const rememberGame = (id: string) => localStorage.setItem('rc_recent', JSON.stringify([id, ...recentGames().filter(g => g !== id)].slice(0, 6)));
