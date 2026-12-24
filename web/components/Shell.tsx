'use client';
// Everything around the content of a page: header, menus, dialogs and messages. The lobby and the games share it
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import Script from 'next/script';
import { ClubProvider } from '@/lib/club';
import { goTo, leaveNow } from '@/lib/leave';
import { SPRITE } from '@/lib/sprite';
import { AuthDialog } from './AuthDialog';
import { Header } from './Header';
import { MobileNav, Sidebar } from './Navigation';
import { FairDialog, InviteDialog, ProfileDialog } from './PlayerDialogs';
import { ChipsDialog, SpinDialog } from './RewardDialogs';
import { SupportDialog } from './SupportDialog';
import { Toasts } from './Toasts';

// Every link out of a game gives up the seat first
function useCarefulLinks(active: boolean) {
    useEffect(() => {
        if (!active) return;
        const onClick = (e: MouseEvent) => {
            const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
            if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab does not leave this one
            e.preventDefault();
            void goTo(link.href);
        };
        document.addEventListener('click', onClick);
        window.addEventListener('pagehide', leaveNow);
        return () => {
            document.removeEventListener('click', onClick);
            window.removeEventListener('pagehide', leaveNow);
        };
    }, [active]);
}

export function Shell({ game = false, children }: { game?: boolean; children: ReactNode }) {
    useCarefulLinks(game);
    return (
        <ClubProvider inGame={game}>
            <Script src="/js/sound.js" />
            <svg className="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE }} />
            <Header />
            <div className="app-shell">
                <Sidebar />
                <main className="main-content">{children}</main>
            </div>
            <MobileNav />
            <AuthDialog />
            <ProfileDialog />
            <InviteDialog />
            <FairDialog />
            <SupportDialog />
            <SpinDialog />
            <ChipsDialog />
            <Toasts />
        </ClubProvider>
    );
}
