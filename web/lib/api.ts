export interface User {
    playerId: string; username: string; mobile: string; wallet: number; totalWins: number; vipLevel: string; createdAt: string;
}
export type Answer<T> = { status: number; msg: string } & ((T & { ok: true }) | ({ ok: false } & Partial<T>));

// keepalive: a bet is still sent when the page closes
export async function request<T = object>(path: string, body?: object): Promise<Answer<T>> {
    try {
        const res = await fetch(`/api/${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
        const data = await res.json();
        return { ...data, ok: res.ok, status: res.status, msg: data.error || '' };
    } catch {
        return { ok: false, status: 0, msg: 'Server se connection nahi ho paya. Thodi der baad try karein.' } as Answer<T>;
    }
}

// crypto.randomUUID only exists on https and localhost, and phones may test over plain http
export function newId() {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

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

export const rupees = (n: number) => `₹${n.toLocaleString()}`;
