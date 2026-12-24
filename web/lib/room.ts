// The connection of a game that is played live with others. The server decides everything (server/table.js, server/liveRounds.js);
// a screen only shows the state and sends choices
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

export interface RoomState { type: 'state'; phase: string; msLeft: number; balance: number }
type Message<S> = S | { type: 'error'; message: string } | { type: 'left' | 'ready'; message?: string; balance?: number; settled?: Settled[] };

export interface Settled { round: number; slot: number; amount: number; payout: number } // a bet that ended because the player left

export interface RoomView<S> {
    table: S | null;    // the last state, null while not seated
    connected: boolean;
    waiting: boolean;   // a choice was sent and the server has not answered yet
    notice: string;     // shown instead of the state, such as "connection lost"
    deadline: number;
}
export const NOT_CONNECTED: RoomView<never> = { table: null, connected: false, waiting: false, notice: '', deadline: 0 };

export interface RoomEvents<S> {
    balance(balance: number): void;
    toast(text: string, type: 'error' | 'warning'): void;
    state(before: S | null, now: S): void;
    left(last: S): void;     // the seat was given up or lost
    leaving(last: S): void;  // the player is about to leave with this state
    settled(bets: Settled[]): void;
}

const FINAL: Record<string, string> = {
    elsewhere: 'Game doosri window mein khul gaya hai. Yahan khelne ke liye page refresh karein.',
    blocked: 'Yeh account block hai. Support se baat karein.',
    logout: 'Aapko support ne logout kiya hai. Page refresh karke dobara login karein.',
    password: 'Is account ka password badla gaya hai. Page refresh karke dobara login karein.'
};

export class Room<S extends RoomState> {
    view: RoomView<S> = NOT_CONNECTED;
    private listeners = new Set<() => void>();
    private socket: Socket | null = null;
    private closing: Promise<void> | null = null;
    private closed = () => {};
    private retry?: ReturnType<typeof setTimeout>;
    private retryDelay = 1000;
    private lastBalance?: number;

    // seats: a table, which confirms leaving. In live rounds a late "left" of the round before means nothing
    constructor(private game: string, private seats: boolean, private events: RoomEvents<S>) {}

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };
    getView = () => this.view;
    private set(change: Partial<RoomView<S>>) {
        this.view = { ...this.view, ...change };
        this.listeners.forEach(listener => listener());
    }

    open() {
        // Reconnecting is done here, because after some reasons it must not happen
        const socket = io({ transports: ['websocket'], reconnection: false, forceNew: true, auth: { game: this.game } });
        this.socket = socket;
        let reason = '';
        let ended = false;
        socket.on('message', (message: Message<S>) => {
            if (this.closing) {
                if (message.type !== 'left') return;
                this.showBalance(message.balance);
                if (message.settled) this.events.settled(message.settled);
                socket.close();
                this.closed();
                return;
            }
            this.retryDelay = 1000;
            this.receive(message);
        });
        socket.on('closed', (why: string) => { reason = why; });
        const lost = () => {
            if (ended) return;
            ended = true;
            socket.close();
            if (this.closing) return this.closed();
            this.set({ connected: false, waiting: false });
            if (FINAL[reason]) return this.set({ table: null, notice: FINAL[reason] });
            this.set({ notice: 'Server se connection toot gaya. Dobara jod rahe hain...' });
            this.retry = setTimeout(() => this.open(), this.retryDelay);
            this.retryDelay = Math.min(this.retryDelay * 2, 10000);
        };
        socket.on('disconnect', lost);
        socket.on('connect_error', lost);
    }

    send(message: object) {
        if (!this.view.connected || this.view.waiting || this.closing) return;
        this.set({ waiting: true });
        this.socket!.send(message);
    }

    // For screens with several things to send at once; they do the waiting themselves
    sendNow(message: object) {
        if (this.view.connected && !this.closing) this.socket!.send(message);
    }

    private receive(message: Message<S>) {
        if (message.type === 'error') {
            this.set({ connected: true, waiting: false });
            this.events.toast(message.message, 'error');
            return;
        }
        const before = this.view.table;
        if (message.type === 'state') {
            this.set({ table: message, connected: true, waiting: false, notice: '', deadline: Date.now() + message.msLeft });
            this.events.state(before, message); // first, because a screen may hold back the prize in the balance
            this.showBalance(message.balance);
            return;
        }
        if (message.type === 'left' && !this.seats) return;
        // 'left': the seat was given up. 'ready': connected, and no seat is held
        this.showBalance(message.balance);
        this.set({ table: null, connected: true, waiting: false, notice: message.type === 'ready' && before ? 'Connection tootne ki wajah se seat chali gayi.' : '' });
        if (before) this.events.left(before);
        if (message.message) this.events.toast(message.message, 'warning');
    }

    // The same balance again says nothing new: the player may have taken free chips meanwhile
    private showBalance(balance?: number) {
        if (balance === undefined || balance === this.lastBalance) return;
        this.lastBalance = balance;
        this.events.balance(balance);
    }

    // Gives up the seat or the open bets. Done when the server has answered
    close(): Promise<void> {
        if (this.closing) return this.closing;
        this.closing = new Promise(resolve => { this.closed = resolve; });
        clearTimeout(this.retry);
        const { socket, view: { table } } = this;
        if (table) this.events.leaving(table);
        if (!socket || !table || !socket.connected) {
            socket?.close();
            this.closed();
        } else {
            socket.send({ type: 'leave' });
            setTimeout(() => socket.close(), 10000);
        }
        return this.closing;
    }
}
