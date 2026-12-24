'use client';
// Bets of the games that are played alone, by requests to the server
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestOnce } from './api';
import { play, saveBet } from './browser';
import { useClub } from './club';
import { beforeLeaving } from './leave';

// Sends bets one by one. A page that is left waits for the answer first, so that the lobby shows the right balance
export function useSend(onLeave?: () => void) {
    const { user } = useClub();
    const player = useRef(user?.playerId);
    player.current = user?.playerId;
    const pending = useRef<Promise<unknown>>(undefined);
    const leave = useRef(onLeave);
    leave.current = onLeave;
    useEffect(() => beforeLeaving(async () => {
        leave.current?.();
        await pending.current;
    }), []);

    // null: the player logged out or changed the account meanwhile
    return useCallback(async <T,>(path: string, body: object) => {
        const sender = player.current;
        const answer = requestOnce<T>(path, body);
        pending.current = answer;
        const res = await answer;
        return player.current === sender ? res : null;
    }, []);
}

interface Played { amount: number; payout: number; balance: number }

// Games that are over after one request. show() plays the animation; the prize is added to the balance after it
export function useInstant(title: string) {
    const { user, toast, open, setWallet, addWallet } = useClub();
    const send = useSend();
    const running = useRef(false);
    const [busy, setBusy] = useState(false);

    async function bet<T extends object>(path: string, body: object, show: (result: T & Played) => void | Promise<void>) {
        if (running.current) return false;
        if (!user) {
            open('login');
            return false;
        }
        running.current = true;
        setBusy(true);
        play('chip');
        const res = await send<T & Played>(path, body);
        if (res?.ok) {
            saveBet(user.playerId, title, res.amount, res.payout / res.amount, res.payout);
            setWallet(user.playerId, res.balance - res.payout);
            await show(res);
            addWallet(user.playerId, res.payout);
        } else if (res) toast(res.msg, 'error');
        running.current = false;
        setBusy(false);
        return !!res?.ok;
    }
    return { busy, bet };
}

// The last results of a game, kept until the tab is closed
export function useResults<T>(game: string, max: number) {
    const [results, setResults] = useState<T[]>([]);
    const key = `rc_history_${game}`;
    useEffect(() => setResults(JSON.parse(sessionStorage.getItem(key) || '[]')), [key]);
    const add = (result: T) => setResults(list => {
        const next = [result, ...list].slice(0, max); // newest first
        sessionStorage.setItem(key, JSON.stringify(next));
        return next;
    });
    return [results, add] as const;
}
