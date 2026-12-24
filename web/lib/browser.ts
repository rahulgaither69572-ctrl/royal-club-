// What the lobby and the game screens (js/) share through the browser
type Sound = 'click' | 'win' | 'lose' | 'cardFlip' | 'chip';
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
export const myBets = (playerId: string) => read<Bet>(`gp_bets_${playerId}`); // written by js/fairness.js
export const recentGames = () => read<string>('rc_recent'); // written by js/app.js, newest first
