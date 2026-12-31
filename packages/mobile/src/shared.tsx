import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appId, del, patch, post, put, serverIsFixed, session, setLanguage, setServer, signOut, updateUser } from './api';
import { DeleteAccount, DeleteCode } from './closing';
import { call, google } from './device';
import { sendPhoto, usePhoto } from './photo';
import { confirm, toast, unread, useAction, useData, useSecondsTo } from './hooks';
import { versionTime } from './updates';
import { dateTime, language, phoneText, t, time } from './i18n';
import { privacy, terms } from './legal';
import { nav, openLink } from './shell';
import { color, PAD, x } from './theme';
import { Btn, Card, Chip, Empty, Field, Header, Icon, IndiaFlag, LinkText, Load, MenuRow, Photo, PickSheet, Pill, Round, Screen, Tap, Toggle, Txt } from './ui';

// ---------- sign-in helpers ----------
export const validPhone = (p: string) => /^[6-9]\d{9}$/.test(p);
export const cleanPhone = (s: string) => { const d = s.replace(/\D/g, ''); return (d.length > 10 && d.startsWith('91') ? d.slice(2) : d.length > 10 && d.startsWith('0') ? d.slice(1) : d).slice(0, 10); };
/** Sends, resends and checks a login code. */
export function useOtpLogin(phone: string, channel: 'sms' | 'whatsapp' = 'sms') {
  const [until, setUntil] = useState(() => Date.now() + 25_000);
  const left = useSecondsTo(until);
  const { busy, run } = useAction();
  const [error, setError] = useState<string | null>(null);
  return {
    left, busy, error, clear: () => setError(null), clock: `00:${String(left).padStart(2, '0')}`,
    resend: () => run('resend', async () => { const r = await sendOtp(phone, channel); setUntil(Date.now() + r.resendIn * 1000); setError(null); toast('A new OTP was sent'); }),
    verify: (code: string, then: (r: any) => void) => run('verify', async () => {
      try {
        const r = await post('/auth/otp/verify', { phone, role: appId.role, code, google: google.proof });
        google.proof = undefined;
        then(r);
        if (r.google) toast('Google is connected. Next time you can log in with it.');
        else if (r.google === false) toast('Google was not connected. Please check the email of this account and try again.', 'error');
      } catch (e: any) { setError(e.message); }
    }),
  };
}
/** Asks for a login code. The answer says how many digits it has: a server from before the 6 digit codes sends a restaurant only 4 and does not say it. */
export const sendOtp = async (phone: string, channel: 'sms' | 'whatsapp' = 'sms') => ({ digits: appId.role === 'owner' ? 4 : 6, ...(await post<{ resendIn: number; digits?: number }>('/auth/otp', { phone, role: appId.role, channel, digits: 6 })) });

/** Phone field with flag and country code. Burpsly works only in India. */
export function PhoneField({ value, onChange, error, big, onSubmit }: { value: string; onChange: (s: string) => void; error?: string | null; big?: boolean; onSubmit?: () => void }) {
  const [open, setOpen] = useState(false);
  return <><Field value={phoneText(value).trim()} onChangeText={(s) => onChange(cleanPhone(s))} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="Mobile number" error={error} onSubmitEditing={onSubmit} style={{ fontSize: 17, height: big ? 58 : 50 }}
    left={<Tap label="Country code" onPress={() => setOpen(true)} style={[x.row, x.g8, { paddingRight: 6 }]}><IndiaFlag /><Txt v="big">+91</Txt><Icon name="chevron-down" size={20} c="primary" /></Tap>} />
    <PickSheet open={open} onClose={() => setOpen(false)} title="Country code" value="+91" onPick={() => {}} options={[{ value: '+91', label: 'India (+91)', body: 'Burpsly works only in India.' }]} /></>;
}
export const LegalLine = ({ join = 'and' }: { join?: string }) => {
  const nav = useNavigation<any>();
  return <View style={[x.center, x.g2]}><Txt v="small" c="text2">By continuing, you agree to our</Txt><View style={[x.row, x.g4, x.wrap, x.center]}><Txt v="smallB" c="primary" onPress={() => nav.navigate('Legal', { page: 'terms' })}>Terms & Conditions</Txt><Txt v="small" c="text2">{join}</Txt><Txt v="smallB" c="primary" onPress={() => nav.navigate('Legal', { page: 'privacy' })}>Privacy Policy</Txt></View></View>;
};

/** First start of a test build that has no fixed server. */
export function ServerAddress() {
  const [url, setUrl] = useState(session.get().server);
  const { busy, run } = useAction();
  const { top } = useSafeAreaInsets();
  
  return <Screen style={{ paddingTop: top + 48 }}><Txt v="h1">Server address</Txt><Txt c="text2">Enter the address of your Burpsly server. The phone and the server must be on the same network, or the server must be on the internet.</Txt>
    <Field label="Address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.10:4000" />
    <Btn title="Connect" busy={Boolean(busy)} disabled={url.trim().length < 4} onPress={() => run('go', async () => { try { await setServer(url.trim()); } catch { throw new Error('No Burpsly server was found at this address'); } toast('Connected'); if (nav.isReady() && nav.canGoBack()) nav.goBack(); })} /></Screen>;
}

function Legal() {
  const { page } = useRoute<any>().params;
  return <Screen header={<Header title={page === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'} />}>{(page === 'terms' ? terms : privacy).map(([h, b]) => <View key={h} style={x.g4}><Txt v="sub">{h}</Txt><Txt c="text2">{b}</Txt></View>)}</Screen>;
}
function About() {
  const nav = useNavigation<any>();
  return <Screen header={<Header title="About Us" />}><Card><Txt v="h2" c="primary">Burpsly</Txt><Txt c="text2" style={x.mt4}>Local Food Delivered Fast</Txt><Txt style={x.mt12}>Burpsly brings food from restaurants near you to your door. You can order from more than one restaurant and receive everything together.</Txt></Card>
    <Card pad={14} style={{ paddingVertical: 2 }}><MenuRow icon="file-document-outline" title="Terms & Conditions" onPress={() => nav.navigate('Legal', { page: 'terms' })} /><MenuRow icon="shield-check-outline" title="Privacy Policy" onPress={() => nav.navigate('Legal', { page: 'privacy' })} last /></Card>
    <Txt v="small" c="text2" style={x.textC}>{t('Version {v}', { v: '1.0.0' })}</Txt></Screen>;
}

function Notifications() {
  const d = useData<any[]>('/notifications', { live: ['notification'] });
  useEffect(() => { if (d.data?.some((n) => !n.read)) post('/notifications/read').then(() => unread.set(0)).catch(() => {}); else if (d.data) unread.set(0); }, [d.data]);
  return <Screen header={<Header title="Notifications" />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }}><Load from={d}>{() => d.data!.length ? d.data!.map((n) => (
    <Card key={n.id} tone={n.read ? 'surface' : 'tintSoft'} onPress={n.link ? () => openLink(n.link) : undefined}><View style={[x.top, x.g12]}><Round icon="bell-outline" size={36} /><View style={x.flex}><Txt raw v="bodyB">{n.title}</Txt>{n.body ? <Txt raw c="text2">{n.body}</Txt> : null}<Txt v="small" c="text3" style={x.mt4}>{dateTime(n.created_at)}</Txt></View></View></Card>
  )) : <Empty icon="bell-outline" title="No notifications yet" body="Updates about your orders appear here." />}</Load></Screen>;
}

// ---------- help ----------
const FAQ: Record<string, [string, string][]> = {
  customer: [['How do I cancel an order?', 'Open the order and choose Cancel Order. This is possible until the rider collects your food.'], ['When do I get my refund?', 'Refunds for online payments are sent automatically after a cancellation. Your bank may need 5 to 7 days.'], ['Where is my delivery code?', 'It is shown on the Track Order page. Tell it to the rider only when you receive your food.'], ['How do I use GreenPoints?', 'Rate your orders to earn points. Open GreenPoints and change them into a coupon.']],
  owner: [['How do I receive orders?', 'Switch your restaurant to OPEN on the home page. New orders must be accepted within the time shown.'], ['Which code do I ask the rider for?', 'The rider sees a 4-digit pickup code. Enter it in the order before you hand over the food.'], ['When do I get my money?', 'Your balance is settled every day in the evening. You can also ask for a withdrawal yourself.']],
  rider: [['How do I get orders?', 'Go online on the home page and keep the app open. New orders come to the nearest free rider.'], ['The customer does not have the code', 'Use Resend OTP. If it still does not work, call the customer or write to support.'], ['What happens to the cash I collect?', 'It is shown in your wallet. Hand it in at the Burpsly office before you withdraw your earnings.']],
};
function Help() {
  const nav = useNavigation<any>(), params = useRoute<any>().params ?? {};
  const d = useData<any[]>('/tickets', { live: ['ticket'] }), config = useData('/config');
  const [open, setOpen] = useState<number | null>(null);
  return <Screen header={<Header title="Help & Support" />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }} footer={<View style={[x.row, x.g10]}>{config.data?.supportPhone ? <Btn title="Call" icon="phone-outline" kind="line" style={x.flex} onPress={() => call(config.data.supportPhone)} /> : null}<Btn title="Chat with us" icon="message-text-outline" style={x.flex} onPress={() => nav.navigate('NewTicket', params)} /></View>}>
    <Txt v="sub">Common questions</Txt>
    <Card style={{ paddingVertical: 2 }}>{FAQ[appId.role].map(([q, a], i, l) => <Tap key={q} label={q} onPress={() => setOpen(open === i ? null : i)} style={[{ paddingVertical: 12 }, i < l.length - 1 && x.bb]}><View style={[x.between, x.g8]}><Txt v="bodyM" style={x.flex}>{q}</Txt><Icon name={open === i ? 'chevron-up' : 'chevron-down'} c="text2" /></View>{open === i ? <Txt c="text2" style={x.mt8}>{a}</Txt> : null}</Tap>)}</Card>
    <Txt v="sub" style={x.mt8}>Your requests</Txt>
    <Load from={d}>{() => d.data!.length ? d.data!.map((k) => <Card key={k.id} onPress={() => nav.navigate('Ticket', { id: k.id })}><View style={[x.between, x.g8]}><Txt raw v="bodyB" style={x.flex} n={1}>{k.subject}</Txt><Status s={k.status} /></View><Txt raw c="text2" n={2} style={x.mt4}>{k.last}</Txt><Txt v="small" c="text3" style={x.mt4}>{dateTime(k.updated_at)}</Txt></Card>) : <Empty icon="message-text-outline" title="No requests yet" body="Write to us and we will answer here." />}</Load>
  </Screen>;
}
const Status = ({ s }: { s: string }) => <Chip text={{ open: 'Waiting for answer', answered: 'Answered', resolved: 'Solved' }[s]!} c={s === 'open' ? 'warning' : s === 'answered' ? 'primary' : 'text2'} bg={s === 'open' ? 'cream' : s === 'answered' ? 'tint' : 'grey'} />;
function NewTicket() {
  const nav = useNavigation<any>(), p = useRoute<any>().params ?? {};
  const [subject, setSubject] = useState<string>(p.subject ?? ''), [body, setBody] = useState(''), [kind, setKind] = useState<string>(p.kind ?? 'help');
  const { busy, run } = useAction();
  return <Screen header={<Header title={kind === 'feedback' ? 'Send Feedback' : 'Write to us'} />} footer={<Btn title="Send" big busy={Boolean(busy)} disabled={!subject.trim() || !body.trim()} onPress={() => run('send', async () => { const k = await post('/tickets', { subject, body, kind, orderId: p.orderId }); toast('Your message was sent'); nav.replace('Ticket', { id: k.id }); })} />}>
    {p.orderNo ? <Chip text={t('Order #{no}', { no: p.orderNo })} icon="receipt-text-outline" /> : null}
    <View style={[x.row, x.wrap, x.g8]}>{[['help', 'I need help'], ['complaint', 'Complaint'], ['feedback', 'Feedback']].map(([k, l]) => <Pill key={k} text={l} on={k === kind} onPress={() => setKind(k)} />)}</View>
    <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="What is it about?" maxLength={100} required /><Field label="Message" value={body} onChangeText={setBody} placeholder="Write your message" multiline count={1000} required style={{ minHeight: 140 }} />
  </Screen>;
}

type Msg = { id: number; sender: string; sender_name: string; body: string; created_at: string };
/** Message list with an input. Used for support and for restaurant and rider chat. */
function Chat({ d, mine, send, closed, title, sub }: { d: any; mine: string; send: (body: string) => Promise<unknown>; closed: string | null; title: string; sub?: string }) {
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  const list = useRef<any>(null);
  const go = () => run('send', async () => { const b = text.trim(); if (!b) return; await send(b); setText(''); await d.reload(); });
  return <Screen fixed header={<Header title={title} sub={sub} />} footer={closed ? <Txt c="text2" style={x.textC}>{closed}</Txt> : <View style={[x.row, x.g8, { alignItems: 'flex-end' }]}><Field box={x.flex} value={text} onChangeText={setText} placeholder="Write a message" maxLength={1000} onSubmitEditing={go} returnKeyType="send" /><Btn title="Send" busy={Boolean(busy)} disabled={!text.trim()} onPress={go} /></View>}>
    <Load from={d}>{() => <ScrollView ref={list} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: PAD, gap: 10, flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled">{(d.data.messages as Msg[]).length ? (d.data.messages as Msg[]).map((m) => { const me = m.sender === mine; return <View key={m.id} style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: me ? color.tint : color.white, borderWidth: 1, borderColor: me ? '#CFE5D8' : color.line, borderRadius: 14, padding: 10, gap: 2 }}>{!me ? <Txt raw v="smallB" c="primary">{m.sender_name || t('Rider')}</Txt> : null}<Txt raw>{m.body}</Txt><Txt v="tiny" c="text3" style={x.textR}>{time(m.created_at)}</Txt></View>; }) : <Empty icon="message-text-outline" title="No messages yet" />}</ScrollView>}</Load>
  </Screen>;
}
function Ticket() {
  const { id } = useRoute<any>().params;
  const d = useData(`/tickets/${id}`, { live: ['ticket'], every: 30_000 });
  return <Chat d={d} title={d.data?.subject ?? 'Support'} sub={d.data ? { open: 'Waiting for answer', answered: 'Answered', resolved: 'Solved' }[d.data.status as string] : undefined} mine={appId.role} closed={d.data?.status === 'resolved' ? 'This request is solved.' : null} send={(body) => post(`/tickets/${id}/messages`, { body })} />;
}
function OrderChat() {
  const { id, title } = useRoute<any>().params;
  const d = useData(`/chats/${id}`, { live: ['chat'], every: 30_000 });
  return <Chat d={d} title={title ?? 'Chat'} mine={appId.role} closed={d.data && !d.data.open ? 'This order is closed.' : null} send={(body) => post(`/chats/${id}`, { body })} />;
}
/** Help for people who cannot sign in. */
function LoginHelp() {
  const nav = useNavigation<any>();
  const [phone, setPhone] = useState(''), [body, setBody] = useState('');
  const { busy, run } = useAction();
  return <Screen header={<Header title="Contact Support" />} footer={<Btn big title="Send" busy={Boolean(busy)} disabled={!validPhone(phone) || !body.trim()} onPress={() => run('send', async () => { await post('/support/public', { phone, body, role: appId.role }); toast('Your message was sent. We will call you.'); nav.goBack(); })} />}>
    <Txt c="text2">Write what the problem is. Our team will call you on this number.</Txt><PhoneField value={phone} onChange={setPhone} /><Field label="Message" value={body} onChangeText={setBody} multiline count={1000} placeholder="Write your message" />
  </Screen>;
}

// ---------- account ----------
function EditProfile() {
  const nav = useNavigation<any>(), user = session.use().user, first = useRoute<any>().params?.first;
  const [name, setName] = useState(user?.name ?? ''), [email, setEmail] = useState(user?.email ?? ''), [photo, setPhoto] = useState(user?.photo ?? null), [referral, setReferral] = useState('');
  const { busy, run } = useAction(), pic = usePhoto();
  if (!user) return null;
  const save = () => run('save', async () => { await updateUser(await put('/me', { name, email: email.trim(), photo: photo ?? undefined, referral: referral.trim() || undefined })); toast('Saved'); if (first) nav.reset({ index: 0, routes: [{ name: 'Tabs' }] }); else nav.goBack(); });
  return <Screen header={<Header title={first ? 'Complete your profile' : 'Edit Profile'} back={!first} />} footer={<Btn big title={first ? 'Continue' : 'Save'} busy={busy === 'save'} disabled={!name.trim() || busy === 'photo'} onPress={save} />}>
    <View style={[x.center, x.g8]}><Photo src={photo} name={name || 'B'} w={96} r={48} /><Btn small kind="soft" icon="camera-outline" title={photo ? 'Change photo' : 'Add photo'} busy={busy === 'photo'} onPress={() => pic.choose({ title: 'Your photo', self: true, onPhoto: (p) => run('photo', async () => { const u = await sendPhoto(p); if (u) setPhoto(u); }) })} />{pic.sheet}</View>
    <Field label="Your name" value={name} onChangeText={setName} maxLength={60} required placeholder="Enter your name" autoComplete="name" />
    <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="Enter your email (optional)" autoComplete="email" maxLength={120} />
    {user.phone ? <Field label="Mobile Number" value={`+91 ${phoneText(user.phone)}`} editable={false} hint="To change this number, please contact support." /> : null}
    {appId.role === 'customer' && !user.referred ? <Field label="Invite code" value={referral} onChangeText={(s) => setReferral(s.toUpperCase())} autoCapitalize="characters" maxLength={12} placeholder="Code from a friend (optional)" hint="You both get GreenPoints after your first delivered order." /> : null}
  </Screen>;
}
export async function logout() { if (await confirm({ title: 'Log out?', body: 'You will need an OTP to sign in again.', ok: 'Log Out', danger: true })) await signOut(); }
function Settings() {
  const nav = useNavigation<any>(), { user } = session.use(), lang = language.use();
  const [open, setOpen] = useState(false);
  const { run } = useAction();
  const change = (k: 'orders' | 'offers', v: boolean) => run(k, async () => { await updateUser({ ...user!, notify: { ...user!.notify, [k]: v } }); try { await updateUser(await patch('/me/preferences', { notify: { ...user!.notify, [k]: v } })); } catch (e) { await updateUser(user!); throw e; } });
  return <Screen header={<Header title="Settings" />}>
    <Card style={{ paddingVertical: 2 }}><MenuRow icon="translate" title="Language" body={lang === 'hi' ? 'हिन्दी' : 'English'} onPress={() => setOpen(true)} last={!user && serverIsFixed} />
      {user ? <MenuRow icon="bullhorn-outline" title="Offers and news" body="Messages about offers from Burpsly" right={<Toggle label="Offers and news" on={user.notify.offers} onChange={(v) => change('offers', v)} />} last={serverIsFixed} /> : null}
      {!serverIsFixed ? <MenuRow icon="server-network" title="Server address" body={session.get().server} onPress={() => nav.navigate('ServerAddress')} last /> : null}</Card>
    <Card style={{ paddingVertical: 2 }}><MenuRow icon="file-document-outline" title="Terms & Conditions" onPress={() => nav.navigate('Legal', { page: 'terms' })} /><MenuRow icon="shield-check-outline" title="Privacy Policy" onPress={() => nav.navigate('Legal', { page: 'privacy' })} /><MenuRow icon="information-outline" title="About Us" onPress={() => nav.navigate('About')} last={!user} />{user ? <MenuRow icon="account-remove-outline" c="error" bg="pinkSoft" title="Delete account" onPress={() => nav.navigate('DeleteAccount')} last /> : null}</Card>
    {user ? <Btn title="Log Out" icon="logout" kind="dangerLine" onPress={logout} /> : null}
    {versionTime ? <Txt raw v="small" c="text2" style={x.textC}>{t('App version of {when}', { when: dateTime(versionTime) })}</Txt> : null}
    <PickSheet open={open} onClose={() => setOpen(false)} title="Language" value={lang} options={[{ value: 'en' as const, label: 'English' }, { value: 'hi' as const, label: 'हिन्दी' }]} onPick={setLanguage} />
  </Screen>;
}

// ---------- bank accounts of partners and riders ----------
export const accountName = (b: any) => (b.type === 'upi' ? `UPI ${b.upi_id}` : `${b.holder} ••${b.last4}`);
function BankAccounts() {
  const nav = useNavigation<any>();
  const d = useData<any[]>('/bank-accounts');
  const { busy, run } = useAction();
  return <Screen header={<Header title="Bank Accounts" />} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }} footer={<Btn big title="Add account" icon="plus" onPress={() => nav.navigate('AddBank')} />}><Load from={d}>{() => d.data!.length ? d.data!.map((b) => <Card key={b.id}><View style={[x.row, x.g12]}><Round icon={b.type === 'upi' ? 'cellphone' : 'bank-outline'} /><View style={x.flex}><Txt raw v="bodyB">{accountName(b)}</Txt><Txt v="small" c="text2">{b.type === 'upi' ? 'UPI' : b.ifsc}</Txt></View>{b.is_default ? <Chip text="Default" /> : null}</View>
    <View style={[x.row, x.g16, x.mt12]}>{!b.is_default ? <LinkText icon={null} title="Set as default" onPress={() => run(`d${b.id}`, async () => { await post(`/bank-accounts/${b.id}/default`); await d.reload(); })} /> : null}<LinkText icon={null} c="error" title={busy === `x${b.id}` ? 'Please wait' : 'Delete'} onPress={async () => { if (await confirm({ title: 'Delete this account?', body: accountName(b), ok: 'Delete', danger: true })) run(`x${b.id}`, async () => { await del(`/bank-accounts/${b.id}`); await d.reload(); toast('Deleted'); }); }} /></View></Card>)
    : <Empty icon="bank-outline" title="No account yet" body="Add a bank account or UPI ID to receive your money." />}</Load></Screen>;
}
function AddBank() {
  const nav = useNavigation<any>();
  const [type, setType] = useState<'bank' | 'upi'>('bank'), [f, setF] = useState({ holder: '', account_no: '', again: '', ifsc: '', upi_id: '' });
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const set = (k: keyof typeof f) => (v: string) => { setError(null); setF({ ...f, [k]: v }); };
  return <Screen header={<Header title="Add account" />} footer={<Btn big title="Save" busy={Boolean(busy)} onPress={() => { if (type === 'bank' && f.account_no !== f.again) return setError('The account numbers do not match'); run('save', async () => { await post('/bank-accounts', type === 'upi' ? { type, upi_id: f.upi_id } : { type, holder: f.holder, account_no: f.account_no, ifsc: f.ifsc }); toast('Saved'); nav.goBack(); }); }} />}>
    <View style={[x.row, x.g8]}><Pill text="Bank account" on={type === 'bank'} onPress={() => setType('bank')} /><Pill text="UPI" on={type === 'upi'} onPress={() => setType('upi')} /></View>
    {type === 'upi' ? <Field label="UPI ID" value={f.upi_id} onChangeText={set('upi_id')} autoCapitalize="none" placeholder="name@bank" required /> : <>
      <Field label="Account holder name" value={f.holder} onChangeText={set('holder')} maxLength={80} required /><Field label="Account number" value={f.account_no} onChangeText={(v) => set('account_no')(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={18} required secureTextEntry />
      <Field label="Account number again" value={f.again} onChangeText={(v) => set('again')(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={18} required error={error} /><Field label="IFSC" value={f.ifsc} onChangeText={(v) => set('ifsc')(v.toUpperCase())} autoCapitalize="characters" maxLength={11} placeholder="HDFC0001234" required /></>}
  </Screen>;
}
export const sharedScreens = { Legal, About, Notifications, Help, NewTicket, Ticket, OrderChat, LoginHelp, EditProfile, Settings, DeleteAccount, DeleteCode, BankAccounts, AddBank, ServerAddress };
