import Script from 'next/script';
import { AuthDialog } from '@/components/AuthDialog';
import { Header } from '@/components/Header';
import { Lobby } from '@/components/Lobby';
import { InviteDialog, FairDialog, ProfileDialog } from '@/components/PlayerDialogs';
import { ChipsDialog, SpinDialog } from '@/components/RewardDialogs';
import { MobileNav, Sidebar } from '@/components/Navigation';
import { Toasts } from '@/components/Toasts';
import { ClubProvider } from '@/lib/club';
import { SPRITE } from '@/lib/sprite';

export default function Page() {
    return (
        <ClubProvider>
            <Script src="/js/sound.js" />
            <svg className="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE }} />
            <Header />
            <div className="app-shell">
                <Sidebar />
                <main className="main-content"><Lobby /></main>
            </div>
            <MobileNav />
            <AuthDialog />
            <ProfileDialog />
            <InviteDialog />
            <FairDialog />
            <SpinDialog />
            <ChipsDialog />
            <Toasts />
        </ClubProvider>
    );
}
