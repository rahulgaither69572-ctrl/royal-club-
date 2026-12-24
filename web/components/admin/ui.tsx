'use client';
// Building blocks of the admin pages
import { createContext, Fragment, useContext, useEffect, useRef, useState } from 'react';
import type { DependencyList, FormEvent, ReactNode } from 'react';
import { api, ApiError, chips } from '@/lib/admin';
import type { Page, Role } from '@/lib/admin';

interface Panel {
    username: string;
    role: Role;
    version: number;   // goes up when something was changed, and pages load again
    refresh(): void;
    show(dialog: ReactNode): void; // null closes it
    loggedOut(): void;
}
export const PanelContext = createContext<Panel | null>(null);
export const usePanel = () => useContext(PanelContext)!;

export const Signed = ({ n }: { n: number }) => <span className={n > 0 ? 'a-plus' : n < 0 ? 'a-minus' : ''}>{n > 0 ? '+' : n < 0 ? '−' : ''}{chips(Math.abs(n))}</span>;
export const PlayerLink = ({ id, name = id }: { id: string; name?: string }) => <a href={`#user/${encodeURIComponent(id)}`}>{name}</a>;
export const Tag = ({ bad, children }: { bad: boolean; children: ReactNode }) => <span className={`a-tag ${bad ? 'blocked' : ''}`}>{children}</span>;
export const StatusTag = ({ status }: { status: string }) => <Tag bad={status === 'blocked'}>{status === 'blocked' ? 'Blocked' : 'Active'}</Tag>;
export const Stats = ({ items }: { items: [string, ReactNode][] }) => <dl className="a-stats">{items.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;

export type Column<T> = [heading: string, cell: (row: T) => ReactNode, className?: string];
export function Table<T>({ columns, rows, empty = 'Kuch nahi mila.' }: { columns: Column<T>[]; rows: T[]; empty?: string }) {
    return (
        <div className="a-scroll">
            <table className="record-table">
                <thead><tr>{columns.map(([name, , cls], i) => <th key={i} className={cls}>{name}</th>)}</tr></thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan={columns.length}>{empty}</td></tr>}
                    {rows.map((row, r) => <tr key={r}>{columns.map(([, cell, cls], i) => <td key={i} className={cls}>{cell(row)}</td>)}</tr>)}
                </tbody>
            </table>
        </div>
    );
}

// Loads data for a page, again after every change, and every `repeat` milliseconds while the page is seen.
// An answer that is no longer wanted is dropped
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList, repeat = 0) {
    const { version, loggedOut } = usePanel();
    const [state, setState] = useState<{ data?: T; error?: string }>({});
    useEffect(() => {
        let current = true;
        const run = (again: boolean) => load().then(data => { if (current) setState({ data }); }, (err: ApiError) => {
            if (!current) return;
            if (err.status === 401) loggedOut();
            else if (!again) setState({ error: err.message }); // a failed repeat keeps what is shown, and what is being typed
        });
        void run(false);
        const timer = repeat ? setInterval(() => { if (!document.hidden) void run(true); }, repeat) : undefined;
        return () => {
            current = false;
            clearInterval(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says when to load again
    }, [version, ...deps]);
    return state;
}
export const Loaded = <T,>({ state, children }: { state: { data?: T; error?: string }; children: (data: T) => ReactNode }) => (
    state.error ? <p className="a-error">{state.error}</p> : state.data ? <Fragment>{children(state.data)}</Fragment> : <p className="a-note">Load ho raha hai...</p>
);

// A table that loads older rows on request
export function PagedTable<T>({ path, columns, empty }: { path: string; columns: Column<T>[]; empty?: string }) {
    const { loggedOut } = usePanel();
    const first = useLoad(() => api<Page<T>>(path), [path]);
    const [more, setMore] = useState<{ after: Page<T>; rows: T[]; next: number | null } | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    return (
        <Loaded state={first}>{data => {
            const older = more?.after === data ? more : { after: data, rows: [], next: data.next }; // rows of an earlier search do not count
            const load = async () => {
                setBusy(true);
                setError('');
                try {
                    const page = await api<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}before=${older.next}`);
                    setMore({ after: data, rows: [...older.rows, ...page.rows], next: page.next });
                } catch (err) {
                    if ((err as ApiError).status === 401) loggedOut();
                    setError((err as Error).message);
                }
                setBusy(false);
            };
            return (
                <>
                    <Table columns={columns} rows={[...data.rows, ...older.rows]} empty={empty} />
                    {error && <p className="a-error">{error}</p>}
                    {older.next && <button className="btn-secondary a-more" disabled={busy} onClick={load}>Aur dikhayein</button>}
                </>
            );
        }}</Loaded>
    );
}

export function Dialog({ children }: { children: ReactNode }) {
    const { show } = usePanel();
    const box = useRef<HTMLDialogElement>(null);
    useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
    return <dialog className="a-dialog" ref={box} onClose={() => show(null)}>{children}</dialog>;
}
export function CloseButton({ children = 'Band karein' }: { children?: ReactNode }) {
    const { show } = usePanel();
    return <button type="button" className="btn-secondary" onClick={() => show(null)}>{children}</button>;
}

// A form that shows its error and cannot be sent twice at once
export function Form({ className = 'a-form', button, cancel, send, children }: {
    className?: string; button: string; cancel?: ReactNode; send(values: Record<string, string>): Promise<unknown>; children: ReactNode;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const submit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setBusy(true);
        setError('');
        try { await send(values); } catch (err) { setError((err as Error).message); }
        setBusy(false);
    };
    return (
        <form className={className} onSubmit={submit}>
            {children}
            <p className="a-error" role="alert">{error}</p>
            <div className="a-row"><button className="btn-promo-action" disabled={busy}>{button}</button>{cancel}</div>
        </form>
    );
}
export const Labelled = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => <div><label htmlFor={id}>{label}</label>{children}</div>;
