'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

interface Props { label: string; onClose(): void; className?: string; children: ReactNode }

export function Dialog({ label, onClose, className = '', children }: Props) {
    const card = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        card.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close.current();
            if (e.key !== 'Tab' || !card.current) return;
            // Keep the keyboard inside the dialog
            const items = [...card.current.querySelectorAll<HTMLElement>('button:enabled, input, textarea, a[href]')];
            const edge = e.shiftKey ? items[0] : items[items.length - 1];
            if (document.activeElement === edge || (e.shiftKey && document.activeElement === card.current)) {
                e.preventDefault();
                (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
            }
        };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            before?.focus();
        };
    }, []);

    return (
        <div className="app-modal-overlay active" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`modal-card ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={card}>
                <button className="modal-close-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
                {children}
            </div>
        </div>
    );
}
