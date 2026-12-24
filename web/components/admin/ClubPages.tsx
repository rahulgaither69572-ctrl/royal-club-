'use client';
// For owners: the settings of the club, and the other admins
import { api, chips, ROLES, time } from '@/lib/admin';
import type { Club, Invite, Team } from '@/lib/admin';
import { ReasonDialog } from './dialogs';
import { CloseButton, Dialog, Form, Labelled, Loaded, Stats, Table, Tag, useLoad, usePanel } from './ui';

const onOff = (on: boolean) => (on ? 'Chalu' : 'Band');

function ClubDialog({ club }: { club: Club }) {
    const amount = (id: 'signupChips' | 'referralChips' | 'chipsPerDay', label: string) => (
        <Labelled id={id} label={label}><input id={id} name={id} className="field-input" type="number" min={0} max={100000} step={1} defaultValue={club[id]} required inputMode="numeric" /></Labelled>
    );
    const choice = (id: 'maintenance' | 'register' | 'spin', label: string) => (
        <Labelled id={id} label={label}><select id={id} name={id} className="field-input" defaultValue={club[id] ? '1' : ''}><option value="1">Chalu</option><option value="">Band</option></select></Labelled>
    );
    return (
        <ReasonDialog title="Club settings" note="Save karte hi laagu hoga. Players ko notice aur naye amount page dobara kholne par dikhenge." button="Save karein" send={async v => {
            await api('club', {
                notice: v.notice, contact: v.contact, reason: v.reason, maintenance: !!v.maintenance, register: !!v.register, spin: !!v.spin,
                signupChips: Number(v.signupChips), referralChips: Number(v.referralChips), chipsPerDay: Number(v.chipsPerDay)
            });
        }}>
            {choice('maintenance', 'Maintenance (chalu karne par koi nayi bet nahi lagegi)')}
            <Labelled id="notice" label="Lobby mein notice (khaali chhodein to nahi dikhega)"><textarea id="notice" name="notice" className="field-input" rows={2} maxLength={300} defaultValue={club.notice} /></Labelled>
            <Labelled id="contact" label="Support ka email ya number (login page par dikhega)"><input id="contact" name="contact" className="field-input" maxLength={300} defaultValue={club.contact} autoComplete="off" /></Labelled>
            {choice('register', 'Naye accounts')}{choice('spin', 'Daily spin')}
            {amount('signupChips', 'Naye account ke chips')}{amount('referralChips', 'Referral code ka extra bonus')}{amount('chipsPerDay', 'Ek din mein zyada se zyada free chips')}
        </ReasonDialog>
    );
}

export function ClubPage() {
    const { show, role } = usePanel();
    const state = useLoad(() => api<{ club: Club }>('club'), []);
    return (
        <>
            <h1>Club settings</h1>
            <Loaded state={state}>{({ club }) => (
                <>
                    <Stats items={[['Maintenance', <Tag key="m" bad={club.maintenance}>{onOff(club.maintenance)}</Tag>], ['Naye accounts', <Tag key="r" bad={!club.register}>{onOff(club.register)}</Tag>], ['Daily spin', <Tag key="s" bad={!club.spin}>{onOff(club.spin)}</Tag>],
                        ['Signup chips', chips(club.signupChips)], ['Referral bonus', chips(club.referralChips)], ['Free chips roz', chips(club.chipsPerDay)]]} />
                    <h2>Lobby ka notice</h2><p>{club.notice || <span className="a-note">Koi notice nahi.</span>}</p>
                    <h2>Support contact</h2><p>{club.contact || <span className="a-note">Set nahi hai. Password bhoolne wale player ko pata nahi chalega ki kahan likhein.</span>}</p>
                    {role === 'owner' ? <div className="a-row"><button className="btn-promo-action" onClick={() => show(<ClubDialog club={club} />)}>Settings badlein</button></div> : <p className="a-note">Sirf owner badal sakta hai.</p>}
                </>
            )}</Loaded>
        </>
    );
}

const RoleSelect = ({ value }: { value: string }) => (
    <Labelled id="t-role" label="Role"><select id="t-role" name="role" className="field-input" defaultValue={value}>{Object.entries(ROLES).map(([id, [title]]) => <option key={id} value={id}>{title}</option>)}</select></Labelled>
);

function InviteCode({ invite }: { invite: Invite }) {
    return (
        <Dialog>
            <h2>Invite code ban gaya</h2>
            <p className="a-note">Sirf {invite.username} ko bhejein. {invite.hours} ghante chalega, ek hi baar, aur dobara nahi dikhega. Unhe {`${location.origin}/admin/`} par &quot;Mere paas invite code hai&quot; dabakar apna password khud banana hai.</p>
            <p>Username:</p><p className="a-key">{invite.username}</p>
            <p>Code:</p><p className="a-key">{invite.code}</p>
            <div className="a-row"><CloseButton /></div>
        </Dialog>
    );
}
// again: for an admin who lost the password or the phone
function InviteDialog({ again }: { again?: string }) {
    return (
        <ReasonDialog title={again ? `${again} ka naya password` : 'Naya admin'} button="Invite code banayein"
            note={again ? 'Code use hone tak purana password chalta rahega. Naya password banate hi purana password, app aur sab logins band ho jayenge.' : 'Naya admin code se apna password khud banayega. Aapko wo nahi dikhega.'}
            send={async v => <InviteCode invite={await api<Invite>('team/invite', { username: again || v.username, role: v.role || 'support', reason: v.reason })} />}>
            {!again && <><Labelled id="t-name" label="Username (a-z, 0-9, . _ -)"><input id="t-name" name="username" className="field-input" minLength={3} maxLength={30} required autoComplete="off" autoCapitalize="off" spellCheck={false} /></Labelled><RoleSelect value="support" /></>}
        </ReasonDialog>
    );
}
function MemberDialog({ member }: { member: Team['admins'][number] }) {
    return (
        <ReasonDialog title={member.username} note="Band karne par wo turant logout ho jayega. Uska purana kaam log mein rehta hai." button="Save karein"
            send={async v => { await api(`team/${encodeURIComponent(member.username)}`, { role: v.role, active: v.active === '1', reason: v.reason }); }}>
            <RoleSelect value={member.role} />
            <Labelled id="t-active" label="Account"><select id="t-active" name="active" className="field-input" defaultValue={member.active ? '1' : '0'}><option value="1">Chalu</option><option value="0">Band</option></select></Labelled>
        </ReasonDialog>
    );
}

export function TeamPage() {
    const { show, username, refresh } = usePanel();
    const state = useLoad(() => api<Team>('team'), [], 5000); // shows when an invite was used
    return (
        <>
            <h1>Team</h1>
            <div className="a-row"><button className="btn-promo-action" onClick={() => show(<InviteDialog />)}>Naya admin jodein</button></div>
            <Loaded state={state}>{({ admins, invites }) => (
                <>
                    <Table rows={admins} columns={[
                        ['Username', a => `${a.username}${a.username === username ? ' (aap)' : ''}`], ['Role', a => ROLES[a.role][0]], ['Account', a => <Tag bad={!a.active}>{onOff(a.active)}</Tag>],
                        ['2FA', a => (a.secondFactor ? 'Juda hai' : 'Nahi juda')], ['Aakhri login', a => (a.lastLogin ? time(a.lastLogin) : '–')],
                        ['', a => a.username !== username && <span className="a-buttons"><button className="btn-secondary" onClick={() => show(<MemberDialog member={a} />)}>Badlein</button>
                            {a.active && <button className="btn-secondary" onClick={() => show(<InviteDialog again={a.username} />)}>Naya password</button>}</span>]
                    ]} />
                    {invites.length > 0 && <>
                        <h2>Chalu invite codes</h2>
                        <Table rows={invites} columns={[['Username', i => i.username], ['Role', i => ROLES[i.role][0]], ['Kab tak', i => time(i.expiresAt)],
                            ['', i => <Form className="" button="Cancel karein" send={async () => { await api('team/invite/cancel', { username: i.username }); refresh(); }}>{null}</Form>]]} />
                    </>}
                </>
            )}</Loaded>
            <h2>Kaun kya kar sakta hai</h2>
            <Table rows={Object.values(ROLES)} columns={[['Role', r => r[0]], ['Kaam', r => r[1], 'wrap']]} />
        </>
    );
}
