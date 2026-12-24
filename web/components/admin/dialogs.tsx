'use client';
// Dialogs that change something. Each change needs a reason, which the server writes to the admin log
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, chips, gameName, HAND_STATUS, reasonName, time } from '@/lib/admin';
import type { GameSetting, Hand, Player } from '@/lib/admin';
import { newId } from '@/lib/api';
import { CloseButton, Dialog, Form, Labelled, Loaded, Signed, Table, useLoad, usePanel } from './ui';

const userPath = (player: Player) => `users/${encodeURIComponent(player.playerId)}`;

export function ReasonDialog({ title, note, button, send, children }: { title: string; note: string; button: string; send(values: Record<string, string>): Promise<unknown>; children?: ReactNode }) {
    const { show, refresh } = usePanel();
    return (
        <Dialog>
            <h2>{title}</h2>
            <Form button={button} cancel={<CloseButton>Cancel</CloseButton>} send={async values => {
                const next = await send(values);
                show(next === undefined ? null : next as ReactNode);
                refresh();
            }}>
                <p className="a-note">{note}</p>
                {children}
                <Labelled id="d-reason" label="Reason (admin log mein save hoga)"><input id="d-reason" name="reason" className="field-input" minLength={3} maxLength={200} required autoComplete="off" /></Labelled>
            </Form>
        </Dialog>
    );
}

export function StatusDialog({ player }: { player: Player }) {
    const block = player.status !== 'blocked';
    return <ReasonDialog title={`${player.username} ko ${block ? 'block' : 'unblock'} karein?`} button={block ? 'Block karein' : 'Unblock karein'}
        note={block ? 'Player turant logout hoga. Chalu hand pack ya drop hoga, aur Crash ki chalu bet cash out hogi.' : 'Player phir se login karke khel payega.'}
        send={async ({ reason }) => { await api(`${userPath(player)}/status`, { blocked: block, reason }); }} />;
}

export function ChipsDialog({ player }: { player: Player }) {
    // The same change keeps its id, so trying again after an error cannot count twice
    const sent = useRef<{ id: string; amount: number } | null>(null);
    return (
        <ReasonDialog title={`${player.username} ke chips`} note={`Abhi ${chips(player.balance)} hain.`} button="Chips badlein" send={async ({ kind, amount, reason }) => {
            const value = Number(amount) * Number(kind);
            if (sent.current?.amount !== value) sent.current = { id: newId(), amount: value };
            await api(`${userPath(player)}/chips`, { ...sent.current, reason });
        }}>
            <Labelled id="d-kind" label="Kya karna hai"><select id="d-kind" name="kind" className="field-input"><option value="1">Add karein (+)</option><option value="-1">Kam karein (−)</option></select></Labelled>
            <Labelled id="d-amount" label="Kitne chips"><input id="d-amount" name="amount" className="field-input" type="number" min={1} max={10000000} step={1} required inputMode="numeric" /></Labelled>
        </ReasonDialog>
    );
}

export function LogoutDialog({ player }: { player: Player }) {
    return <ReasonDialog title={`${player.username} ke devices logout karein?`} button="Logout karein" note="Password wahi rahega. Har phone aur computer par dobara login karna hoga, aur chalu hand pack ya drop hoga."
        send={async ({ reason }) => { await api(`${userPath(player)}/logout`, { reason }); }} />;
}

export function NoteDialog({ player }: { player: Player }) {
    const { show, refresh } = usePanel();
    return (
        <Dialog>
            <h2>{player.username} par note</h2>
            <Form button="Save karein" cancel={<CloseButton>Cancel</CloseButton>} send={async ({ text }) => {
                await api(`${userPath(player)}/notes`, { text });
                show(null);
                refresh();
            }}>
                <Labelled id="d-note" label="Sirf team ko dikhega, player ko nahi. Baad mein badal nahi sakte"><textarea id="d-note" name="text" className="field-input" rows={4} maxLength={500} required /></Labelled>
            </Form>
        </Dialog>
    );
}

function ResetCode({ player, code, minutes }: { player: Player; code: string; minutes: number }) {
    const [copied, setCopied] = useState(false);
    const url = `${location.origin}/#reset=${player.playerId}.${code}`;
    return (
        <Dialog>
            <h2>Reset code ban gaya</h2>
            <p className="a-note">Sirf {player.username} ko bhejein. {minutes} minute chalega, ek hi baar. Ye dobara nahi dikhega. Naya password aapko nahi dikhega.</p>
            <p>Link:</p><p className="a-key">{url}</p>
            <p>Ya code:</p><p className="a-key">{code}</p>
            <div className="a-row">
                <button className="btn-promo-action" onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {})}>{copied ? 'Copy ho gaya' : 'Link copy karein'}</button>
                <CloseButton />
            </div>
        </Dialog>
    );
}
export function ResetDialog({ player }: { player: Player }) {
    return <ReasonDialog title={`${player.username} ka password reset`} button="Reset code banayein"
        note="Pehle pakka karein ki maangne wala asli player hai, jaise uske registered contact se. Code jiske paas hoga, account uska ho jayega."
        send={async ({ reason }) => <ResetCode key="code" player={player} {...await api<{ code: string; minutes: number }>(`${userPath(player)}/reset-code`, { reason })} />} />;
}

export function GameDialog({ game }: { game: GameSetting }) {
    const [least, most] = game.bets || [0, 0];
    return (
        <ReasonDialog title={game.title} note="Players par turant laagu hoga." button="Save karein"
            send={async ({ open, max, reason }) => { await api(`games/${game.game}`, { open: open === '1', maxBet: Number(max || 0), reason }); }}>
            <Labelled id="d-open" label="Status"><select id="d-open" name="open" className="field-input" defaultValue={game.open ? '1' : '0'}><option value="1">Chalu</option><option value="0">Band</option></select></Labelled>
            {game.bets && <Labelled id="d-max" label={`Sabse badi bet (${chips(least)} se ${chips(most)})`}>
                <input id="d-max" name="max" className="field-input" type="number" min={least} max={most} step={1} defaultValue={game.maxBet} required inputMode="numeric" />
            </Labelled>}
        </ReasonDialog>
    );
}

export function HandDialog({ id }: { id: string }) {
    const state = useLoad(() => api<Hand>(`hands/${id}`), [id]);
    return (
        <Dialog>
            <Loaded state={state}>{hand => (
                <>
                    <h2>{gameName(hand.game)}: {time(hand.at)}</h2>
                    <p className="a-note">{HAND_STATUS[hand.status]} · ID {hand.id}</p>
                    <Table rows={hand.chips} columns={[['Player', c => c.username], ['Kya hua', c => reasonName(c.reason)], ['Chips', c => <Signed n={c.amount} />, 'num']]} />
                    {hand.detail ? <details open><summary>Poora record</summary><pre>{JSON.stringify(hand.detail, null, 1)}</pre></details>
                        : <p className="a-note">Cards aur moves hand khatam hone ke baad dikhenge.</p>}
                </>
            )}</Loaded>
            <div className="a-row"><CloseButton /></div>
        </Dialog>
    );
}
