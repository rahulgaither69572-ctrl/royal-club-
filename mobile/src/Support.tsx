import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { request } from './api';
import { useClub } from './club';
import { Button, C, Dialog, Field, T } from './ui';

interface Message { id: number; at: string; mine: boolean; text: string }

export function SupportDialog() {
    const { open, seen } = useClub();
    const [messages, setMessages] = useState<Message[]>([]);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        let gone = false;
        const load = () => request<{ messages: Message[] }>('support').then(res => {
            if (gone) return;
            if (!res.ok) return setError(res.msg);
            setError('');
            setMessages(old => ((old.at(-1)?.id ?? 0) > (res.messages.at(-1)?.id ?? 0) ? old : res.messages));
            seen();
        });
        void load();
        const timer = setInterval(load, 10000);
        return () => {
            gone = true;
            clearInterval(timer);
        };
    }, [seen]);
    async function send() {
        setBusy(true);
        const res = await request<{ messages: Message[] }>('support', { text });
        setBusy(false);
        setError(res.msg);
        if (!res.ok) return;
        setMessages(res.messages);
        setText('');
    }
    return (
        <Dialog title="Support" onClose={() => open(null)}>
            <T look="note">Apni dikkat likhein. Jawab yahin aayega. Password kabhi na bhejein.</T>
            {messages.slice(-20).map(m => (
                <View key={m.id} style={[s.message, m.mine && s.mine]}>
                    <T selectable>{m.text}</T>
                    <T look="label">{m.mine ? 'Aap' : 'Support'} · {new Date(m.at).toLocaleString()}</T>
                </View>
            ))}
            <Field label="Aapka message" multiline maxLength={1000} autoCapitalize="sentences" value={text} onChangeText={setText} />
            {!!error && <T style={{ color: C.loss }}>{error}</T>}
            <Button title="Bhejein" busy={busy} disabled={!text.trim()} onPress={send} />
        </Dialog>
    );
}

const s = StyleSheet.create({
    message: { alignSelf: 'flex-start', maxWidth: '88%', padding: 12, borderRadius: 12, backgroundColor: C.surface3 },
    mine: { alignSelf: 'flex-end', backgroundColor: C.felt }
});
