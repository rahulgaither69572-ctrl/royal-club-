import { useState } from 'react';
import { View } from 'react-native';
import { request, rupees } from './api';
import type { User } from './api';
import { useClub } from './club';
import { Button, C, Dialog, Field, T } from './ui';

type Kind = 'login' | 'register' | 'reset';
const PATHS = { login: 'login', register: 'register', reset: 'reset-password' };
const TITLES = { login: 'Log in', register: 'Player ID banayein', reset: 'Naya password' };
const NEW_PASSWORD = { placeholder: 'Kam se kam 8 characters', secureTextEntry: true, autoComplete: 'new-password', textContentType: 'newPassword', maxLength: 128 } as const;

export function Auth({ kind }: { kind: Kind }) {
    const { open, signIn, toast, info } = useClub();
    const [values, setValues] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const input = (name: string) => ({ value: values[name] ?? '', onChangeText: (text: string) => setValues(v => ({ ...v, [name]: text })) });
    const show = (next: Kind) => {
        setError('');
        setValues({});
        open(next);
    };
    async function submit() {
        if (busy) return;
        setBusy(true);
        setError('');
        const res = await request<{ user: User; bonus?: number }>(PATHS[kind], values);
        setBusy(false);
        if (!res.ok) return setError(res.msg);
        toast({
            login: `Welcome back ${res.user.username}!`,
            register: `Welcome ${res.user.username}! Player ID: ${res.user.playerId}${res.bonus ? ` (+${rupees(res.bonus)} referral bonus)` : ''}`,
            reset: 'Password badal gaya, aur aap login ho gaye.'
        }[kind]);
        signIn(res.user);
    }
    return (
        <Dialog title={TITLES[kind]} onClose={() => open(null)}>
            {kind === 'register' && <>
                <T look="note">{info?.register === false ? 'Naye accounts abhi band hain. ' : info && info.signupChips > 0 ? `${rupees(info.signupChips)} demo chips se shuru karein. ` : ''}Yeh test chips hain, inki koi cash value nahi hai.</T>
                <Field label="Player name" placeholder="Rahul_07" autoComplete="username-new" maxLength={20} {...input('username')} />
                <Field label="Mobile number ya email" placeholder="+44 7700 900123 ya email" keyboardType="email-address" {...input('mobile')} />
                <Field label="Password" {...NEW_PASSWORD} {...input('password')} />
                <Field label={`Referral code (optional${info && info.referralChips > 0 ? `, +${rupees(info.referralChips)} chips` : ''})`} placeholder="RC-123456" autoCapitalize="characters" {...input('referral')} />
            </>}
            {kind === 'login' && <>
                <Field label="Player ID, mobile, email ya username" placeholder="RC-482910" autoComplete="username" textContentType="username" {...input('identifier')} />
                <Field label="Password" secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} {...input('password')} />
            </>}
            {kind === 'reset' && <>
                <T look="note">Support se reset code lein, phir yahan naya password banayein. Code 30 minute chalta hai.{info?.contact ? ` Support: ${info.contact}` : ''}</T>
                <Field label="Player ID" placeholder="RC-482910" autoCapitalize="characters" {...input('playerId')} />
                <Field label="Reset code" {...input('code')} />
                <Field label="Naya password" {...NEW_PASSWORD} {...input('password')} />
            </>}
            {!!error && <View accessibilityRole="alert"><T style={{ color: C.loss }}>{error}</T></View>}
            <Button title={{ login: 'Log in', register: 'Create player ID', reset: 'Password badlein' }[kind]} busy={busy} onPress={submit} />
            {kind === 'login' && <Button title="Naya account banayein" kind="plain" onPress={() => show('register')} />}
            {kind !== 'login' && <Button title="Pehle se account hai? Log in" kind="link" onPress={() => show('login')} />}
            {kind === 'login' && <Button title="Password bhool gaye?" kind="link" onPress={() => show('reset')} />}
        </Dialog>
    );
}
