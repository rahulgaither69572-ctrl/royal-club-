// Colours, texts, buttons and dialogs of the app. The colours are those of style.css
import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { Icon } from './art';

export const C = {
    bg: '#101316', surface: '#171b1f', surface2: '#20262b', surface3: '#2b3238', line: '#2b3137', text: '#f2f0ea', muted: '#9aa0a3',
    accent: '#dcb15c', ink: '#1d1608', win: '#45c486', loss: '#ef6a6a', felt: '#17382d'
};

type Look = 'body' | 'title' | 'heading' | 'note' | 'label';
export const T = ({ look = 'body', style, children, ...rest }: { look?: Look; style?: StyleProp<TextStyle>; children: ReactNode; selectable?: boolean; numberOfLines?: number }) => (
    <Text style={[s.text, s[look], style]} accessibilityRole={look === 'title' || look === 'heading' ? 'header' : undefined} {...rest}>{children}</Text>
);

export function Button({ title, onPress, kind = 'main', busy = false, disabled = false, style }: {
    title: string; onPress(): void; kind?: 'main' | 'plain' | 'link'; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
    const off = disabled || busy;
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
            style={({ pressed }) => [s.button, s[kind], off && s.off, pressed && s.pressed, style]}>
            {busy ? <ActivityIndicator color={kind === 'main' ? C.ink : C.text} /> : <Text style={[s.buttonText, { color: kind === 'main' ? C.ink : kind === 'link' ? C.muted : C.text }]}>{title}</Text>}
        </Pressable>
    );
}

export const Field = ({ label, ...input }: { label: string } & TextInputProps) => (
    <View style={s.field}>
        <T look="label">{label}</T>
        <TextInput accessibilityLabel={label} placeholderTextColor="#6d7477" autoCapitalize="none" autoCorrect={false} selectionColor={C.accent} style={s.input} {...input} />
    </View>
);

export const Dialog = ({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) => (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView behavior="padding" style={s.shade}>
            <View style={s.card} accessibilityViewIsModal>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.cardInside}>
                    <View style={s.cardHead}>
                        <T look="heading" style={s.grow}>{title}</T>
                        <Pressable accessibilityRole="button" accessibilityLabel="Band karein" hitSlop={12} onPress={onClose}><Icon name="close" color={C.muted} /></Pressable>
                    </View>
                    {children}
                </ScrollView>
            </View>
        </KeyboardAvoidingView>
    </Modal>
);

const s = StyleSheet.create({
    text: { color: C.text, fontSize: 15, lineHeight: 22 },
    body: {},
    title: { fontSize: 28, lineHeight: 32, fontWeight: '800' },
    heading: { fontSize: 19, lineHeight: 25, fontWeight: '700' },
    note: { color: C.muted, fontSize: 14, lineHeight: 20 },
    label: { color: C.muted, fontSize: 13, lineHeight: 18 },
    grow: { flex: 1 },
    button: { minHeight: 48, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    buttonText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
    main: { backgroundColor: C.accent },
    plain: { backgroundColor: C.surface3 },
    link: { minHeight: 44 },
    off: { opacity: 0.45 },
    pressed: { opacity: 0.75 },
    field: { gap: 4 },
    input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, color: C.text, fontSize: 16 },
    shade: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0, 0, 0, 0.7)' },
    card: { maxHeight: '88%', width: '100%', maxWidth: 460, alignSelf: 'center', borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface },
    cardInside: { padding: 20, gap: 14 },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 }
});
