'use client';
import { useClub } from '@/lib/club';

export function Toasts() {
    const { toasts } = useClub();
    return (
        <div id="toast-container" aria-live="polite">
            {toasts.map(t => <div key={t.id} className={`app-toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>{t.text}</div>)}
        </div>
    );
}
