// What all screens share: the player, closed games, the open dialog, the open game and messages
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Game } from '../../web/lib/games';
import { request } from './api';
import type { User } from './api';

export type DialogName = 'login' | 'register' | 'reset' | 'spin' | 'chips' | 'support';
export interface ClubInfo { maintenance: boolean; notice: string; contact: string; register: boolean; signupChips: number; referralChips: number }
interface GameState { game: string; open: boolean }
interface Club {
    user: User | null;
    info: ClubInfo | null;
    unread: boolean; // support has answered
    seen(): void;
    status: 'loading' | 'ready' | 'offline';
    refresh(): Promise<void>;
    signIn(user: User): void;
    logout(): Promise<void>;
    dialog: DialogName | null;
    open(name: DialogName | null): void;
    game: Game | null;
    enter(game: Game): void;
    leave(notice?: string): void;
    isClosed(id: string): boolean;
    message: string;
    toast(text: string): void;
}
const Context = createContext<Club | null>(null);
export const useClub = () => useContext(Context)!;

const isFree = (game: Game) => game.cats.every(c => c === 'arcade'); // no bets, so no login

export function ClubProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [status, setStatus] = useState<Club['status']>('loading');
    const [info, setInfo] = useState<ClubInfo | null>(null);
    const [unread, setUnread] = useState(false);
    const seen = useCallback(() => setUnread(false), []);
    const [closed, setClosed] = useState<string[]>([]);
    const [dialog, open] = useState<DialogName | null>(null);
    const [game, setGame] = useState<Game | null>(null);
    const [wanted, setWanted] = useState<Game | null>(null); // the game that asked for the login
    const [message, setMessage] = useState('');
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const asked = useRef(0);

    const toast = useCallback((text: string) => {
        clearTimeout(timer.current);
        setMessage(text);
        timer.current = setTimeout(setMessage, 3500, '');
    }, []);

    const refresh = useCallback(async () => {
        const turn = ++asked.current; // an older answer must not replace a newer one, or a login
        const [me, games] = await Promise.all([request<{ user: User; unread: boolean }>('me'), request<{ games: GameState[]; club: ClubInfo }>('games')]);
        if (turn !== asked.current) return;
        if (games.ok) {
            setClosed(games.games.filter(g => !g.open).map(g => g.game));
            setInfo(games.club);
        }
        setUnread(me.ok && me.unread);
        if (me.ok) setUser(me.user);
        else if (me.status === 401) setUser(null);
        setStatus(me.ok || me.status === 401 ? 'ready' : 'offline');
    }, []);

    useEffect(() => {
        void refresh();
        const watcher = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
        return () => watcher.remove();
    }, [refresh]);

    const club = useMemo<Club>(() => {
        const isClosed = (id: string) => closed.includes(id.replaceAll('-', '_'));
        return {
            user, info, unread, seen, status, refresh, dialog, game, message, toast, isClosed,
            open(name) {
                if (!name) setWanted(null);
                open(!user && (name === 'spin' || name === 'chips' || name === 'support') ? 'login' : name);
            },
            signIn(player) {
                asked.current++;
                setUser(player);
                setStatus('ready');
                open(null);
                if (wanted) setGame(wanted);
                setWanted(null);
            },
            async logout() {
                const res = await request('logout', {});
                if (!res.ok) return toast(res.msg);
                asked.current++;
                setUser(null);
                toast('Aap logout ho gaye.');
            },
            enter(next) {
                if (isClosed(next.id)) return toast('Yeh game abhi band hai.');
                if (user || isFree(next)) return setGame(next);
                setWanted(next);
                open('login');
            },
            leave(notice) {
                setGame(null);
                if (notice) toast(notice);
                void refresh(); // the balance has changed
            }
        };
    }, [user, info, unread, seen, status, closed, dialog, game, wanted, message, toast, refresh]);
    return <Context.Provider value={club}>{children}</Context.Provider>;
}
