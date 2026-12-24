// Requests to the server (api/). The session is a cookie that the system keeps, and the game window (Game.tsx) uses the same one
import Constants from 'expo-constants';

// A published app gets its server from EXPO_PUBLIC_SERVER. While developing, it is the computer that Expo runs on
const computer = Constants.expoConfig?.hostUri?.split(':')[0];
export const SERVER = (process.env.EXPO_PUBLIC_SERVER || (computer ? `http://${computer}:3000` : '')).replace(/\/+$/, '');

export interface User {
    playerId: string; username: string; mobile: string; wallet: number; totalWins: number; vipLevel: string; createdAt: string;
}
export type Answer<T> = { status: number; msg: string } & ((T & { ok: true }) | ({ ok: false } & Partial<T>));

export async function request<T = object>(path: string, body?: object): Promise<Answer<T>> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
        const res = await fetch(`${SERVER}/api/${path}`, {
            credentials: 'include', signal: stop.signal,
            ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        });
        const data = await res.json();
        return { ...data, ok: res.ok, status: res.status, msg: data.error || '' };
    } catch {
        return { ok: false, status: 0, msg: 'Server se connection nahi ho paya. Thodi der baad try karein.' } as Answer<T>;
    } finally { clearTimeout(timer); }
}

// Only has to be different every time; it is not a secret
const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// For requests that give chips: the same id is sent again after a lost connection, so one press never counts twice
export async function requestOnce<T>(path: string, body: object): Promise<Answer<T>> {
    const sent = { id: newId(), ...body };
    let res = await request<T>(path, sent);
    for (let attempt = 1; attempt < 3 && (res.status === 0 || res.status >= 500); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        res = await request<T>(path, sent);
    }
    return res;
}

export const rupees = (n: number) => `₹${String(Math.trunc(n)).replace(/\B(?=(\d{3})+$)/g, ',')}`;
