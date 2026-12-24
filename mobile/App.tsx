import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { rupees, SERVER } from './src/api';
import { Icon } from './src/art';
import { Auth } from './src/Auth';
import { ClubProvider, useClub } from './src/club';
import { GameWindow } from './src/Game';
import { Lobby } from './src/Lobby';
import { Profile } from './src/Profile';
import { ChipsDialog, SpinDialog } from './src/Rewards';
import { SupportDialog } from './src/Support';
import { Button, C, T } from './src/ui';

type Tab = 'lobby' | 'profile';

function Header() {
    const { user, status, open } = useClub();
    return (
        <View style={s.header}>
            <Icon name="crown" color={C.accent} size={26} />
            <T look="heading" style={s.brand} numberOfLines={1}>Royal Club</T>
            {user ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Balance ${rupees(user.wallet)}. Add chips`} onPress={() => open('chips')} style={s.wallet}>
                    <T style={s.bold}>{rupees(user.wallet)}</T><T style={s.plus}>+</T>
                </Pressable>
            ) : status === 'ready' && <Button title="Log in" onPress={() => open('login')} />}
        </View>
    );
}

function Screens() {
    const { user, status, refresh, game, dialog, open, message } = useClub();
    const [tab, setTab] = useState<Tab>('lobby');
    const edge = useSafeAreaInsets();
    useEffect(() => {
        if (tab === 'lobby' || game) return;
        const button = BackHandler.addEventListener('hardwareBackPress', () => {
            setTab('lobby');
            return true;
        });
        return () => button.remove();
    }, [tab, game]);

    const tabs: [string, string, boolean, () => void][] = [
        ['home', 'Lobby', tab === 'lobby', () => setTab('lobby')], ['wheel', 'Spin', false, () => open('spin')], ['user', 'Profile', tab === 'profile', () => setTab('profile')]
    ];
    return (
        <View style={[s.screen, { paddingTop: edge.top, paddingLeft: edge.left, paddingRight: edge.right, paddingBottom: edge.bottom }]}>
            <StatusBar style="light" />
            {game ? <GameWindow key={game.id} game={game} /> : <>
                <Header />
                <View style={s.fill}>
                    {status === 'loading' ? <View style={s.middle}><ActivityIndicator size="large" color={C.accent} /></View>
                        : status === 'offline' && !user ? (
                            <View style={s.middle}>
                                <T look="heading">Server se connection nahi hua</T>
                                <T look="note">{SERVER ? `Internet dekhein aur phir try karein. Server: ${SERVER}` : 'App mein server ka address set nahi hai (EXPO_PUBLIC_SERVER).'}</T>
                                <Button title="Phir try karein" onPress={refresh} />
                            </View>
                        ) : tab === 'lobby' ? <Lobby /> : <Profile />}
                </View>
                <View style={s.tabs}>
                    {tabs.map(([icon, title, on, press]) => (
                        <Pressable key={title} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={press} style={s.tab}>
                            <Icon name={icon} color={on ? C.accent : C.muted} /><T style={[s.tabText, on && s.tabOn]}>{title}</T>
                        </Pressable>
                    ))}
                </View>
            </>}
            {(dialog === 'login' || dialog === 'register' || dialog === 'reset') && <Auth kind={dialog} />}
            {dialog === 'spin' && <SpinDialog />}
            {dialog === 'chips' && <ChipsDialog />}
            {dialog === 'support' && <SupportDialog />}
            {!!message && <View style={[s.toast, { top: edge.top + 70 }]} pointerEvents="none" accessibilityLiveRegion="polite"><T>{message}</T></View>}
        </View>
    );
}

export default function App() {
    return <SafeAreaProvider><ClubProvider><Screens /></ClubProvider></SafeAreaProvider>;
}

const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    fill: { flex: 1 },
    middle: { flex: 1, justifyContent: 'center', padding: 24, gap: 14 },
    header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: C.line, backgroundColor: C.surface },
    brand: { flex: 1 },
    wallet: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, borderRadius: 8, overflow: 'hidden', backgroundColor: C.bg },
    bold: { fontWeight: '700', fontVariant: ['tabular-nums'] },
    plus: { alignSelf: 'stretch', paddingHorizontal: 14, lineHeight: 44, fontSize: 20, fontWeight: '800', color: C.ink, backgroundColor: C.accent },
    tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: C.line, backgroundColor: C.surface },
    tab: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 2 },
    tabText: { fontSize: 12, lineHeight: 16, color: C.muted },
    tabOn: { color: C.accent },
    toast: { position: 'absolute', alignSelf: 'center', maxWidth: '90%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, borderLeftWidth: 3, borderColor: C.accent, backgroundColor: C.surface3 }
});
