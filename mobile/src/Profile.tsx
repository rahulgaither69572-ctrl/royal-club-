import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { rupees, SERVER } from './api';
import { useClub } from './club';
import { Button, C, T } from './ui';

export function Profile() {
    const { user, info, unread, open, logout, toast } = useClub();
    if (!user) return (
        <View style={s.guest}>
            <T look="heading">Aap login nahi hain</T>
            <T look="note" style={s.center}>Account banayein{info && info.signupChips > 0 ? ` aur ${rupees(info.signupChips)} demo chips se shuru karein` : ''}. Tappy Bird aur Aim &amp; Win bina login ke chalte hain.</T>
            <Button title="Player ID banayein" onPress={() => open('register')} />
            <Button title="Log in" kind="plain" onPress={() => open('login')} />
        </View>
    );
    const invite = () => Share.share({ message: `Royal Club par mere saath khelein: ${SERVER}/?invite=${user.playerId}` }).catch(() => toast(`Aapka invite code: ${user.playerId}`));
    const facts = [
        ['Contact', user.mobile], ['Balance', rupees(user.wallet)], ['Total won', rupees(user.totalWins)], ['Member since', new Date(user.createdAt).toDateString().slice(4)]
    ];
    return (
        <ScrollView contentContainerStyle={s.page}>
            <View style={s.head}>
                <View style={s.avatar}><T look="title" style={s.letter}>{[...user.username][0].toUpperCase()}</T></View>
                <View style={s.grow}><T look="heading">{user.username}</T><T look="note">{user.vipLevel}</T></View>
            </View>
            <View style={s.box}><T look="label">Player ID aur invite code</T><T look="heading" selectable>{user.playerId}</T></View>
            <View style={s.box}>{facts.map(([name, value]) => <View key={name} style={s.fact}><T look="note">{name}</T><T style={s.value} selectable>{value}</T></View>)}</View>
            <Button title="Add chips" onPress={() => open('chips')} />
            <Button title={`Dost ko bulayein${info && info.referralChips > 0 ? ` (unhe +${rupees(info.referralChips)} chips)` : ''}`} kind="plain" onPress={invite} />
            <Button title={unread ? 'Support: naya jawab' : 'Support'} kind="plain" onPress={() => open('support')} />
            <Button title="Log out" kind="link" onPress={logout} />
        </ScrollView>
    );
}

const s = StyleSheet.create({
    page: { padding: 16, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
    guest: { flex: 1, justifyContent: 'center', padding: 24, gap: 14, width: '100%', maxWidth: 460, alignSelf: 'center' },
    center: { marginBottom: 6 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1f5c4c' },
    letter: { fontSize: 24 },
    grow: { flex: 1 },
    box: { padding: 16, gap: 10, borderRadius: 12, backgroundColor: C.surface },
    fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
    value: { flexShrink: 1, fontWeight: '600', textAlign: 'right' }
});
