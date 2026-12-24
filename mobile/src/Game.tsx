// A game, shown by the website in a window of the app. It uses the app's login cookie
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Game } from '../../web/lib/games';
import { decide } from './address';
import { SERVER } from './api';
import { useClub } from './club';
import { Button, C, T } from './ui';

// The page's own way back gives up a seat or a bet first, and then goes to the lobby
const GO_BACK = "document.querySelector('.btn-back')?.click(); true;";
// What the page wanted to say in the lobby, such as "your round is saved" (web/lib/leave.ts)
const SAY_NOTICE = "window.ReactNativeWebView.postMessage(sessionStorage.getItem('rc_notice') || ''); true;";

export function GameWindow({ game }: { game: Game }) {
    const { leave } = useClub();
    const web = useRef<WebView<object>>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const state = useRef({ loaded: false, leaving: false, asked: 0 }).current;

    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []); // it must not close the next game
    const toLobby = useCallback(() => {
        if (state.leaving) return;
        state.leaving = true;
        web.current?.injectJavaScript(SAY_NOTICE);
        timer.current = setTimeout(leave, 700); // the page did not answer
    }, [leave, state]);

    useEffect(() => {
        const button = BackHandler.addEventListener('hardwareBackPress', () => {
            // The second press does not wait for the page
            if (!state.loaded || Date.now() - state.asked < 4000) leave();
            else web.current?.injectJavaScript(GO_BACK);
            state.asked = Date.now();
            return true;
        });
        return () => button.remove();
    }, [leave, state]);

    if (failed) return (
        <View style={s.middle}>
            <T look="heading">Game nahi khul paya</T>
            <T look="note">Internet dekhein aur phir try karein. Chalu round server par save rehta hai.</T>
            <Button title="Phir try karein" onPress={() => { state.loaded = false; setFailed(false); setAttempt(attempt + 1); }} />
            <Button title="Lobby" kind="plain" onPress={() => leave()} />
        </View>
    );
    return (
        <WebView<object> key={attempt} ref={web} style={s.web} source={{ uri: `${SERVER}/play/${game.id}` }} sharedCookiesEnabled
            originWhitelist={['*']} // every address is decided below; others would be opened in the browser
            onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
                if (isTopFrame === false) return true;
                const answer = decide(url, SERVER);
                if (answer === 'lobby') toLobby();
                return answer === 'show';
            }}
            onNavigationStateChange={({ url }) => { if (decide(url, SERVER) === 'lobby') toLobby(); }}
            onMessage={({ nativeEvent }) => { if (state.leaving && nativeEvent.url.startsWith(`${SERVER}/`)) leave(nativeEvent.data.slice(0, 200)); }}
            onLoadEnd={() => { state.loaded = true; }}
            onError={() => setFailed(true)} onHttpError={({ nativeEvent }) => { if (nativeEvent.url.startsWith(`${SERVER}/play/`)) setFailed(true); }}
            onRenderProcessGone={() => setFailed(true)} onContentProcessDidTerminate={() => setFailed(true)}
            startInLoadingState renderLoading={() => <View style={[s.middle, StyleSheet.absoluteFill]}><ActivityIndicator size="large" color={C.accent} /></View>}
            mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback setSupportMultipleWindows={false} overScrollMode="never" bounces={false} allowFileAccess={false} />
    );
}

const s = StyleSheet.create({
    web: { flex: 1, backgroundColor: C.bg },
    middle: { flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: C.bg }
});
