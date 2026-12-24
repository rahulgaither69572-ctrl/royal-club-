'use client';
// Mines, Chicken Road, Tower Rush and Balloon Mania: rounds of several steps, kept by the server (server/stepGames.js, rules in games/stepRules.js)
import { useCallback, useEffect, useRef, useState } from 'react';
import { STEP_GAMES } from '@games/stepRules.js';
import type { StepName } from '@games/stepRules.js';
import { request, rupees } from './api';
import { play, saveBet } from './browser';
import { useClub } from './club';
import { useSend } from './useBets';

export interface Round<L> {
    id: string; option: string | number; amount: number; picks: number[]; multiplier: number; payout: number; open: boolean; lost: boolean;
    layout: L | null; // what was hidden, known once the round is over
}
export const times = (multiplier: number) => `${(multiplier / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}x`;

export function useStepGame<L>(game: StepName, first: string | number, chip: number) {
    const { user, toast, open, setWallet } = useClub();
    const playerId = user?.playerId;
    const { title } = STEP_GAMES[game];
    const [round, setRound] = useState<Round<L> | null>(null);
    const [option, setOption] = useState(first);
    const [busy, setBusy] = useState(false);
    const running = useRef(false);
    const work = (on: boolean) => {
        running.current = on;
        setBusy(on);
    };
    const playing = !!round?.open;
    const send = useSend(() => { if (playing) toast(`Aapka ${title} round save hai. Wapas aakar wahin se khel sakte hain.`); });

    const takeOver = useCallback((next: Round<L> | null) => {
        setRound(next);
        if (next) setOption(next.option);
    }, []);

    // Picks up a round that was left open
    useEffect(() => {
        if (!playerId) return;
        let current = true;
        work(true);
        void request<{ round: Round<L> | null }>(`games/rounds/${game}`).then(res => {
            if (!current) return;
            work(false);
            if (!res.ok || !res.round) return;
            takeOver(res.round);
            toast('Aapka pichhla round yahin se chalu hai.');
        });
        return () => {
            current = false;
            work(false);
            setRound(null);
        };
    }, [game, playerId, takeOver, toast]);

    async function act(action: 'start' | 'step' | 'cash-out', body: { choice?: number | null; [key: string]: unknown }) {
        if (running.current || !playerId) return;
        work(true);
        const res = await send<{ round: Round<L>; balance: number }>(`games/rounds/${game}/${action}`, body);
        if (!res) return;
        if (!res.ok) {
            toast(res.msg, 'error');
            // The round may have gone on in another window
            const now = action === 'start' ? null : await request<{ round: Round<L> | null }>(`games/rounds/${game}`);
            if (now?.ok) takeOver(now.round);
            return work(false);
        }
        work(false);
        const next = res.round;
        setWallet(playerId, res.balance);
        takeOver(next);
        if (next.open) {
            if (action === 'start' && next.picks.length > (body.choice === null ? 0 : 1)) toast('Aapka pichhla round abhi chalu hai.');
            if (next.picks.length) play('tick');
            return;
        }
        saveBet(playerId, title, next.amount, next.payout / next.amount, next.payout);
        play(next.lost ? 'lose' : 'win');
        toast(next.lost ? 'Is baar nahi. Bet gayi.' : `${rupees(next.payout)} mile (${times(next.multiplier)})`, next.lost ? 'error' : 'success');
    }

    const steps = round?.picks.length ?? 0;
    const amount = playing ? round!.amount : chip;
    return {
        round, option, busy, playing, steps, amount,
        multiplier: round?.multiplier ?? 100,
        prize: STEP_GAMES.payout(amount, round?.multiplier ?? 100),
        choose(next: string | number) {
            setOption(next);
            setRound(null);
        },
        start(choice: number | null = null) { // choice: the first step, when it is made together with the bet
            if (!user) return open('login');
            if (running.current || playing) return;
            play('chip');
            setRound(null);
            void act('start', { amount: chip, option, choice });
        },
        step(choice = 0) { if (playing) void act('step', { id: round!.id, steps, choice }); },
        cashOut() { if (playing && steps > 0) void act('cash-out', { id: round!.id }); }
    };
}
