'use client';
// What all parts of the lobby share: the player, open and closed games, the open dialog, search and messages
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { request } from './api';
import type { Answer, User } from './api';
import { play } from './browser';
import { CATEGORIES, GAMES } from './games';
import { isGoing, NOTICE } from './leave';

export type DialogName = 'login' | 'register' | 'reset' | 'profile' | 'invite' | 'fair' | 'spin' | 'chips' | 'support';
const DIALOGS: DialogName[] = ['login', 'register', 'profile', 'invite', 'fair', 'spin', 'chips', 'support'];
const NEEDS_LOGIN: DialogName[] = ['profile', 'invite', 'spin', 'chips', 'support'];
export type ToastType = 'info' | 'success' | 'error' | 'warning';
export interface Toast { id: number; text: string; type: ToastType }
interface GameState { game: string; open: boolean; bets: [number, number] | null }

// What admins set for the whole club (server/settings.js)
export interface ClubInfo { maintenance: boolean; notice: string; contact: string; register: boolean; signupChips: number; referralChips: number }

interface Club {
    info: ClubInfo | null; // null until it is loaded
    unread: boolean;       // support has answered
    seen(): void;
    inGame: boolean;
    user: User | null;
    ready: boolean; // whether it is known who the player is
    signIn(user: User): void;
    logout(): Promise<Answer<object>>;
    setWallet(playerId: string, wallet: number): void;
    addWallet(playerId: string, amount: number): void; // shows a prize that was held back until its animation ended
    isClosed(id: string): boolean;
    canEnter(id: string): boolean;
    dialog: DialogName | null;
    open(name: DialogName): void;
    close(): void;
    prefill: { referral: string; playerId: string; code: string };
    category: string;
    setCategory(id: string): void;
    query: string;
    setQuery(text: string): void;
    toasts: Toast[];
    toast(text: string, type?: ToastType): void;
}
const Context = createContext<Club | null>(null);
export const useClub = () => useContext(Context)!;

export function ClubProvider({ inGame, children }: { inGame: boolean; children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [ready, setReady] = useState(false);
    const [states, setStates] = useState<Record<string, GameState>>({});
    const [info, setInfo] = useState<ClubInfo | null>(null);
    const [unread, setUnread] = useState(false);
    const [dialog, setDialog] = useState<DialogName | null>(null);
    const [next, setNext] = useState<string | null>(null); // the game to go back to
    const [prefill, setPrefill] = useState({ referral: '', playerId: '', code: '' });
    const [category, pickCategory] = useState('all');
    const [query, search] = useState('');
    const [toasts, setToasts] = useState<Toast[]>([]);
    const toastId = useRef(0);
    const started = useRef(false);

    const toast = useCallback((text: string, type: ToastType = 'info') => {
        if (isGoing()) return sessionStorage.setItem(NOTICE, text); // the next page shows it
        const id = ++toastId.current;
        setToasts(list => [...list.slice(-2), { id, text, type }]);
        setTimeout(() => setToasts(list => list.filter(t => t.id !== id)), 3200);
    }, []);

    useEffect(() => {
        if (started.current) return; // React runs effects twice while developing
        started.current = true;

        // Links: ?invite=RC-1, ?cat=card, ?open=login&next=mines from a game, and #reset=RC-1.code from support
        const params = new URLSearchParams(location.search);
        const reset = /^#reset=(RC-\d+)\.([0-9a-f]+)$/i.exec(location.hash);
        const wanted = DIALOGS.find(name => name === params.get('open'));
        if (location.search || reset) history.replaceState(null, '', location.pathname); // codes do not stay in the address bar
        if (CATEGORIES.some(c => c.id === params.get('cat'))) pickCategory(params.get('cat')!);
        if (GAMES.some(g => g.id === params.get('next'))) setNext(params.get('next'));
        setPrefill({ referral: (params.get('invite') || '').slice(0, 20), playerId: reset?.[1] || '', code: reset?.[2] || '' });
        const notice = sessionStorage.getItem(NOTICE); // said by a game while it closed
        if (notice) {
            sessionStorage.removeItem(NOTICE);
            toast(notice);
        }

        request<{ games: GameState[]; club: ClubInfo }>('games').then(res => {
            if (!res.ok) return;
            setStates(Object.fromEntries(res.games.map(g => [g.game, g])));
            setInfo(res.club);
        });
        request<{ user: User; unread: boolean }>('me').then(res => {
            setUnread(res.ok && res.unread);
            const player = res.ok ? res.user : null;
            setUser(player);
            setReady(true);
            if (reset) return setDialog('reset');
            if (wanted) return setDialog(!player && NEEDS_LOGIN.includes(wanted) ? 'login' : player && wanted === 'login' ? 'profile' : wanted);
            // Ask a new visitor of the lobby once per tab
            if (player || inGame || sessionStorage.getItem('gp_auth_prompted')) return;
            sessionStorage.setItem('gp_auth_prompted', '1');
            setDialog('register');
        });
        // Coming back with the browser's back button shows the page as it was, with an old balance
        window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
    }, [toast, inGame]);

    const setWallet = useCallback((playerId: string, wallet: number) => setUser(u => (u && u.playerId === playerId ? { ...u, wallet } : u)), []);

    const addWallet = useCallback((playerId: string, amount: number) => setUser(u => (u && u.playerId === playerId ? { ...u, wallet: u.wallet + amount } : u)), []);

    const seen = useCallback(() => setUnread(false), []);

    const club = useMemo<Club>(() => {
        const state = (id: string) => states[id.replaceAll('-', '_')];
        const finish = () => { // done with the dialog a game asked for
            setDialog(null);
            if (next) location.href = `/play/${next}`;
        };
        return {
            info, unread, seen, inGame, setWallet, addWallet, user, ready, dialog, prefill, category, query, toasts, toast,
            signIn(player) {
                setUser(player);
                finish();
            },
            async logout() {
                const res = await request('logout', {});
                if (res.ok) {
                    setUser(null);
                    setUnread(false);
                }
                return res;
            },
            isClosed: id => state(id)?.open === false,
            // Games with bets can still be opened to finish a round; they refuse new bets
            canEnter: id => state(id)?.open !== false || !!state(id).bets,
            open(name) {
                play('click');
                if (!user && NEEDS_LOGIN.includes(name)) {
                    toast('Pehle login karein.');
                    setDialog('login');
                } else setDialog(name);
            },
            close() {
                // From a game's "Add chips", closing also goes back to it. Without a login the game would only ask again
                if (user) finish();
                else {
                    setDialog(null);
                    setNext(null);
                }
            },
            setCategory(id) {
                play('click');
                pickCategory(id);
                search('');
            },
            setQuery(text) {
                search(text);
                if (text.trim()) pickCategory('all');
            }
        };
    }, [info, unread, seen, inGame, setWallet, addWallet, user, ready, states, dialog, next, prefill, category, query, toasts, toast]);

    return <Context value={club}>{children}</Context>;
}
