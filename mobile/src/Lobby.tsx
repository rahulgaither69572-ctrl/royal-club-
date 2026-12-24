import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { CATEGORIES, GAMES, GROUPS } from '../../web/lib/games';
import type { Game } from '../../web/lib/games';
import { Icon, Picture } from './art';
import { useClub } from './club';
import { Button, C, T } from './ui';

function Card({ game, width }: { game: Game; width: number }) {
    const { enter, isClosed } = useClub();
    const closed = isClosed(game.id);
    const tag = closed ? 'Abhi band' : game.tag;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={`${game.title}, ${tag}`} onPress={() => enter(game)} style={({ pressed }) => [{ width }, closed && s.closed, pressed && s.pressed]}>
            <View style={s.picture}><Picture game={game} /></View>
            <T style={s.name} numberOfLines={1}>{game.title}</T>
            <T look="label" numberOfLines={1}>{tag}</T>
        </Pressable>
    );
}
function Grid({ games }: { games: Game[] }) {
    const room = Math.min(useWindowDimensions().width, 1000) - 32;
    const columns = Math.max(2, Math.floor(room / 190));
    return <View style={s.grid}>{games.map(g => <Card key={g.id} game={g} width={Math.floor((room - (columns - 1) * 12) / columns)} />)}</View>;
}

export function Lobby() {
    const { open, enter, refresh, info } = useClub();
    const [category, setCategory] = useState<string>('all');
    const [query, setQuery] = useState('');
    const [pulling, setPulling] = useState(false);
    const wanted = query.trim().toLowerCase();
    const found = GAMES.filter(g => (category === 'all' || g.cats.some(c => c === category)) && `${g.title} ${g.words}`.toLowerCase().includes(wanted));
    const pull = async () => {
        setPulling(true);
        await refresh();
        setPulling(false);
    };
    return (
        <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={C.accent} />}>
            <View style={s.search}>
                <Icon name="search" color={C.muted} />
                <TextInput accessibilityLabel="Search games" placeholder="Search games" placeholderTextColor={C.muted} autoCorrect={false} value={query} onChangeText={setQuery} style={s.searchText} />
            </View>
            {info?.maintenance && <T style={s.notice}>Maintenance chal raha hai. Abhi nayi bet nahi lagegi.</T>}
            {!!info?.notice && <T style={s.notice}>{info.notice}</T>}
            {!wanted && category === 'all' && (
                <View style={s.hero}>
                    <T look="title">{'Pick a table.\nThe chips are on us.'}</T>
                    <T style={s.heroText}>Twenty-four card, crash, lottery and arcade games, all played with free demo chips.</T>
                    <View style={s.row}>
                        <Button title="Play Aviator" onPress={() => enter(GAMES.find(g => g.id === 'aviator')!)} />
                        <Button title="Daily spin" kind="plain" style={s.heroButton} onPress={() => open('spin')} />
                    </View>
                </View>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pills} contentContainerStyle={s.pillsInside}>
                {CATEGORIES.map(c => {
                    const on = c.id === category;
                    return <Pressable key={c.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setCategory(c.id)} style={[s.pill, on && s.pillOn]}><T style={[s.pillText, on && s.pillTextOn]}>{c.title}</T></Pressable>;
                })}
            </ScrollView>
            {wanted || category !== 'all' ? <Grid games={found} /> : GROUPS.map(group => (
                <View key={group.title} style={s.group}>
                    <View><T look="heading">{group.title}</T><T look="note">{group.note}</T></View>
                    <Grid games={GAMES.filter(g => group.ids.includes(g.id))} />
                </View>
            ))}
            {!found.length && <T look="note">Is naam ka koi game nahi mila.</T>}
            <T look="label">Demo chips only. They have no cash value and cannot be withdrawn.</T>
        </ScrollView>
    );
}

const s = StyleSheet.create({
    page: { padding: 16, gap: 18, width: '100%', maxWidth: 1000, alignSelf: 'center' },
    search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 8, backgroundColor: C.surface2 },
    searchText: { flex: 1, minHeight: 48, color: C.text, fontSize: 16 },
    notice: { padding: 14, borderLeftWidth: 3, borderColor: C.accent, borderRadius: 8, backgroundColor: C.surface2 },
    hero: { padding: 22, gap: 12, borderRadius: 16, backgroundColor: C.felt },
    heroText: { color: '#c5d8cf' },
    heroButton: { backgroundColor: '#24503f' },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    pills: { marginHorizontal: -16, flexGrow: 0 },
    pillsInside: { gap: 8, paddingHorizontal: 16 },
    pill: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: C.surface2 },
    pillOn: { backgroundColor: C.text },
    pillText: { fontSize: 14, fontWeight: '600', color: C.muted },
    pillTextOn: { color: C.bg },
    group: { gap: 12 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    picture: { aspectRatio: 160 / 110, borderRadius: 12, overflow: 'hidden', marginBottom: 6 },
    name: { fontWeight: '700' },
    closed: { opacity: 0.45 },
    pressed: { opacity: 0.75 }
});
