'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useClub } from './club';
import { beforeLeaving } from './leave';
import { NOT_CONNECTED, Room } from './room';
import type { RoomEvents, RoomState, RoomView } from './room';

type Handlers<S> = Pick<RoomEvents<S>, 'state' | 'left' | 'leaving'> & Partial<Pick<RoomEvents<S>, 'settled'>> & {
    heldBack?(): number; // part of the balance that is not shown yet
    refused?(): void;    // the server said no
};
const never = () => () => {};
const nothing = () => NOT_CONNECTED;

// Joins a live game while the component is on screen and a player is logged in
export function useRoom<S extends RoomState>(game: string, seats: boolean, handlers: Handlers<S>) {
    const { user, setWallet, toast } = useClub();
    const playerId = user?.playerId;
    const [room, setRoom] = useState<Room<S> | null>(null);
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!playerId) return;
        const next = new Room<S>(game, seats, {
            balance: balance => setWallet(playerId, balance - (latest.current.heldBack?.() ?? 0)),
            toast(text, type) {
                if (type === 'error') latest.current.refused?.();
                toast(text, type);
            },
            settled: bets => latest.current.settled?.(bets),
            state: (before, now) => latest.current.state(before, now),
            left: last => latest.current.left(last),
            leaving: last => latest.current.leaving(last)
        });
        setRoom(next);
        next.open();
        const forget = beforeLeaving(() => next.close());
        return () => {
            forget();
            void next.close();
            setRoom(null);
        };
    }, [game, seats, playerId, setWallet, toast]);

    const view: RoomView<S> = useSyncExternalStore(room?.subscribe ?? never, room?.getView ?? nothing, nothing);
    return { ...view, send: (message: object) => room?.send(message), sendNow: (message: object) => room?.sendNow(message) };
}

// Whole seconds until the deadline
export function useSeconds(deadline: number) {
    const left = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    const [, tick] = useState(0);
    useEffect(() => {
        const clock = setInterval(() => tick(left()), 250); // draws again only when the number changes
        return () => clearInterval(clock);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- left depends on the deadline only
    }, [deadline]);
    return left();
}
