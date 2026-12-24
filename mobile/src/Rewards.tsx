// Daily spin and free chips. The server decides and limits both (server/rewards.js)
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { request, requestOnce, rupees } from './api';
import { useClub } from './club';
import { Button, C, Dialog, T } from './ui';

interface State { open: boolean; spun: boolean; chipsLeft: number; wheel: number[]; choices: number[] }

function useRewards() {
    const [rewards, setRewards] = useState<State | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        let gone = false;
        void request<State>('rewards').then(res => {
            if (gone) return;
            if (res.ok) setRewards(res); else setError(res.msg);
        });
        return () => { gone = true; };
    }, []);
    return { rewards, setRewards, error, setError };
}

const COLORS: Record<number, string> = { 0: '#3a4045', 20: '#2f5d50', 30: '#a4622f' };
const point = (degrees: number, r: number) => [Math.sin(degrees * Math.PI / 180) * r, -Math.cos(degrees * Math.PI / 180) * r].map(n => n.toFixed(2)).join(' ');

// Slice 0 starts at the top; the rest follow clockwise
function wheelXml(prizes: number[]) {
    const angle = 360 / prizes.length;
    return `<svg viewBox="-150 -150 300 300"><circle r="148" fill="${C.accent}"/>${prizes.map((prize, i) => {
        const middle = (i + 0.5) * angle;
        return `<path d="M0 0L${point(i * angle, 142)}A142 142 0 0 1 ${point((i + 1) * angle, 142)}Z" fill="${COLORS[prize] ?? '#31507a'}" stroke="#15191c" stroke-width="2"/><text transform="rotate(${middle}) translate(0 -86)" fill="#fff" font-size="17" font-weight="700" text-anchor="middle">${rupees(prize)}</text>`;
    }).join('')}<circle r="22" fill="#15191c" stroke="${C.accent}" stroke-width="3"/></svg>`;
}

export function SpinDialog() {
    const { open, refresh } = useClub();
    const { rewards, setRewards, error, setError } = useRewards();
    const [spinning, setSpinning] = useState(false);
    const [text, setText] = useState('');
    const turn = useRef(new Animated.Value(0)).current;

    async function spin() {
        setSpinning(true);
        setError('');
        setText('Wheel ghoom raha hai...');
        const res = await requestOnce<{ slice: number; prize: number }>('rewards/spin', {});
        if (!res.ok) {
            setSpinning(false);
            setText('');
            setError(res.msg);
            if (res.status === 409) setRewards(r => r && { ...r, spun: true });
            return;
        }
        // Until the middle of the slice, give or take a little, is under the pointer
        const size = 1 / rewards!.wheel.length;
        const toValue = 7 - (res.slice + 0.5) * size + (Math.random() - 0.5) * size * 0.4;
        const calm = await AccessibilityInfo.isReduceMotionEnabled();
        Animated.timing(turn, { toValue, duration: calm ? 1 : 3800, easing: Easing.out(Easing.poly(4)), useNativeDriver: true }).start(() => {
            setSpinning(false);
            setText(res.prize ? `Aapko ${rupees(res.prize)} mile!` : 'Aaj ₹0. Kal phir try karein.');
            setRewards(r => r && { ...r, spun: true });
            void refresh();
        });
    }
    return (
        <Dialog title="Daily spin" onClose={() => open(null)}>
            {rewards && <>
                <T look="note">Roz ek free spin. Inaam: {[...new Set(rewards.wheel)].sort((a, b) => a - b).map(rupees).join(', ')}. Har hisse ka chance barabar hai.</T>
                <View style={s.wheel}>
                    <Animated.View style={[s.disc, { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
                        <SvgXml width="100%" height="100%" xml={wheelXml(rewards.wheel)} />
                    </Animated.View>
                    <View style={s.pointer} />
                </View>
            </>}
            <View accessibilityLiveRegion="polite"><T style={[s.center, error ? { color: C.loss } : null]}>{error || text || ' '}</T></View>
            <Button title={rewards?.spun ? 'Kal phir aayein' : rewards && !rewards.open ? 'Spin abhi band hai' : 'Spin karein'} disabled={!rewards || !rewards.open || rewards.spun || spinning} onPress={spin} />
        </Dialog>
    );
}

export function ChipsDialog() {
    const { open, refresh, toast } = useClub();
    const { rewards, error, setError } = useRewards();
    const [busy, setBusy] = useState(false);
    async function take(amount: number) {
        setBusy(true);
        setError('');
        const res = await requestOnce('rewards/chips', { amount });
        setBusy(false);
        if (!res.ok) return setError(res.msg);
        toast(`${rupees(amount)} test chips mil gaye.`);
        open(null);
        void refresh();
    }
    return (
        <Dialog title="Free test chips" onClose={() => open(null)}>
            {rewards && <>
                <T look="note">Sirf yahan khelne ke liye, koi payment nahi. Aaj {rupees(rewards.chipsLeft)} aur le sakte hain.</T>
                <View style={s.choices}>{rewards.choices.map(c => <Button key={c} title={rupees(c)} kind="plain" style={s.choice} disabled={busy || c > rewards.chipsLeft} onPress={() => take(c)} />)}</View>
            </>}
            {!!error && <T style={{ color: C.loss }}>{error}</T>}
        </Dialog>
    );
}

const s = StyleSheet.create({
    wheel: { width: 260, height: 268, alignSelf: 'center', justifyContent: 'flex-end' },
    disc: { width: 260, height: 260 },
    pointer: { position: 'absolute', top: 0, left: 117, borderLeftWidth: 13, borderRightWidth: 13, borderTopWidth: 24, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: C.text },
    center: { textAlign: 'center', fontWeight: '600' },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    choice: { flexGrow: 1, minWidth: '30%' }
});
