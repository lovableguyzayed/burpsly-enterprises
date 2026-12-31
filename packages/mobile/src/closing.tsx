import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { View } from 'react-native';
import { appId, post, session, signOut } from './api';
import { confirm, toast, useAction, useData, useSecondsTo } from './hooks';
import { phoneText, rs, t } from './i18n';
import { openLink, openTab, resetTo } from './shell';
import { color, x } from './theme';
import { Box, Btn, Empty, Header, Icon, LinkText, Load, Otp, Screen, Skel, Txt } from './ui';
import { goal } from './webBack';

type State = { phone: string | null; points: number; coupons: number; restaurants: number; block: any };
const page = { paddingHorizontal: 14, paddingTop: 0, paddingBottom: 20, gap: 0 }, head = <Header tall v="t23" title="Delete account" />;

/** What is removed (true) and what stays (false). Without an answer of the server: for somebody who has not signed in yet. */
function rows(s?: State): [string, boolean][] {
  if (appId.role === 'rider') return [['Your name, number, photo, papers and bank details are removed', true], ['Your rating and order history are lost', true], ['Records of past deliveries and payouts are kept without your name, for our tax records', false]];
  if (appId.role === 'owner') return [['Your name, number, photo and bank details are removed', true],
    ...(!s || s.restaurants ? [[s && s.restaurants > 1 ? t('Your {n} restaurants and their menus are taken off Burpsly', { n: s.restaurants }) : 'Your restaurant and its menu are taken off Burpsly', true] as [string, boolean]] : []),
    ['Past bills and the tax details of your restaurant are kept, for our tax records', false]];
  const n = (s?.points ?? 0).toLocaleString('en-IN'), lost = !s ? 'Your GreenPoints are lost' : s.points && s.coupons ? t('Your {n} GreenPoints and your unused coupons are lost', { n }) : s.points ? t('Your {n} GreenPoints are lost', { n }) : s.coupons ? 'Your unused coupons are lost' : null;
  return [['Your name, number, addresses and photo are removed', true], ...(lost ? [[lost, true] as [string, boolean]] : []), ['Bills of past orders are kept without your name, for our tax records', false]];
}
const What = ({ s }: { s?: State }) => <><Box style={x.mt12}><Txt v="t17">What happens</Txt>{rows(s).map(([text, gone], i, all) => (
  <View key={text} style={[x.row, x.g12, { paddingTop: 11, paddingBottom: i < all.length - 1 ? 11 : 2 }, i > 0 && { borderTopWidth: 1, borderColor: '#EEF2F0' }]}><View style={[x.center, { width: 42, height: 42, borderRadius: 11, backgroundColor: color[gone ? 'pinkSoft' : 'tint'] }]}><Icon name={gone ? 'close-circle-outline' : 'information-outline'} size={22} c={gone ? 'error' : 'primary'} /></View><Txt v="t15" style={x.flex}>{text}</Txt></View>))}</Box>
  <Txt c="text2" style={{ marginTop: 10 }}>This cannot be undone.</Txt></>;

/** The first page: what happens, or what has to be finished before. It also has an own address (/app/customer/delete-account) for people who are not signed in. */
export function DeleteAccount() {
  const nav = useNavigation<any>(), { token } = session.use(), { busy, run } = useAction();
  const d = useData<State>(token ? '/me/delete' : null, { live: ['order', 'notification'] }), s = d.data;
  if (!token) return <Screen header={head} style={page} stick={<Btn tall title="Sign in" style={x.flex} onPress={() => { goal.set('DeleteAccount'); resetTo('Login'); }} />}><What /><Txt v="t15" style={x.mt16}>Sign in with your mobile number, read this page and confirm with a code. Then your Burpsly account is deleted.</Txt></Screen>;
  const next = () => run('next', async () => {
    if (s!.phone) return askCode(s!.phone).then(() => nav.navigate('DeleteCode', { phone: s!.phone }));
    if (await confirm({ title: 'Delete your account?', body: 'This cannot be undone.', ok: 'Delete my account', danger: true })) await remove(); // signed in with Google, without a number
  });
  const payOut = () => run('pay', async () => { d.setData(await post('/me/delete/payout')); toast('The money is on its way to your bank'); });
  return <Screen header={head} style={page} refresh={{ refreshing: d.refreshing, onRefresh: d.refresh }}
    stick={s && !s.block ? <><Btn tall kind="line" title="Keep account" style={{ borderColor: color.cta, borderWidth: 1.5 }} onPress={() => nav.goBack()} /><Btn tall kind="danger" title="Continue" style={x.flex} busy={busy === 'next'} onPress={next} /></> : undefined}>
    <Load from={d} page wait={<Box style={[x.g16, x.mt12]}><Skel w="45%" h={18} />{[0, 1, 2].map((i) => <View key={i} style={[x.row, x.g12]}><Skel w={42} h={42} r={11} /><View style={x.flex}><Skel w={i === 1 ? '70%' : '90%'} /></View></View>)}</Box>}>{() => (s!.block ? <Block b={s!.block} busy={busy} payOut={payOut} reload={d.reload} /> : <What s={s} />)}</Load></Screen>;
}

/** Something is still open. It says what to do first. */
function Block({ b, busy, payOut, reload }: { b: any; busy: string | null; payOut: () => void; reload: () => void }) {
  const nav = useNavigation<any>(), rider = appId.role === 'rider', customer = appId.role === 'customer', amount = rs(b.amount ?? 0);
  const show = (icon: string, title: string, body: string, action?: string, onAction?: () => void) => <Empty page icon={icon} title={title} body={body} action={action} onAction={onAction} />;
  switch (b.kind) {
    case 'order': return show('moped', 'An order is still on the way', t('You can delete your account after order #{no} is delivered.', { no: b.no }), customer ? 'Track order' : 'See order', () => (rider ? openTab('Home') : openLink({ screen: customer ? 'track' : 'order', id: b.id, outlet: b.outlet })));
    case 'unpaid': return show('credit-card-clock-outline', 'An order is not paid yet', t('Please pay for order #{no} or cancel it first.', { no: b.no }), 'See order', () => openLink({ screen: 'order', id: b.id }));
    case 'paying': return show('credit-card-clock-outline', 'A customer is paying right now', 'Please try again in a few minutes.', 'Try again', reload);
    case 'cash': return show('cash', t('You still hold {amount} in cash', { amount }), 'Please hand in the cash of your deliveries first.', 'See wallet', () => openTab('Wallet'));
    case 'pending': return show('bank-outline', t('{amount} is on its way to your bank', { amount }), 'You can delete your account as soon as the payout is done.', 'See payouts', () => (rider ? openTab('Wallet') : nav.navigate('Payouts')));
    case 'minus': return show('scale-balance', t('Your balance is minus {amount}', { amount }), 'Please write to us, so that we can settle it. After that you can delete your account.', 'Help & Support', () => nav.navigate('Help'));
    case 'sample': return show('account-lock-outline', 'This is a sample account', 'Everybody uses it to try Burpsly, so it cannot be deleted. Sign in with your own number to try this page.');
    default: return b.bank
      ? <Empty page icon="bank-transfer" title={t('You still have {amount} with us', { amount })} body={t(b.bank.type === 'upi' ? 'We send it to your UPI ID {id}. After that you can delete your account.' : 'We send it to your bank account ending in {id}. After that you can delete your account.', { id: b.bank.type === 'upi' ? b.bank.upi_id : b.bank.last4 })} action={t('Send {amount} to my bank', { amount })} busy={busy === 'pay'} onAction={payOut} />
      : show('bank-transfer', t('You still have {amount} with us', { amount }), 'Please add your bank account first, so that we can send it to you.', 'Add bank account', () => nav.navigate('AddBank'));
  }
}

// ---------- the code ----------
/** The server sends one code in 25 seconds. Somebody who goes back and forth uses the code that was sent already. */
let sent = { phone: '', until: 0 };
const askCode = async (phone: string) => { if (sent.phone !== phone || sent.until <= Date.now()) sent = { phone, until: Date.now() + (await post('/me/delete/code')).resendIn * 1000 }; };
async function remove(code?: string) { await post('/me/delete', { code }); await signOut(false); toast('Your account was deleted'); }

export function DeleteCode() {
  const nav = useNavigation<any>(), { phone } = useRoute<any>().params, { busy, run } = useAction();
  const [code, setCode] = useState(''), [error, setError] = useState<string | null>(null), [until, setUntil] = useState(sent.until), left = useSecondsTo(until);
  const again = () => run('again', async () => { await askCode(phone); setUntil(sent.until); setCode(''); setError(null); toast('A new code was sent'); });
  const go = () => run('go', async () => { if (code.length < 6) return setError('Please enter the full OTP'); try { await remove(code); } catch (e: any) { if (e.code === 'BLOCKED') { nav.goBack(); throw e; } setError(e.message); } }); // the page before shows what is open
  return <Screen header={head} style={page} stick={<Btn tall kind="danger" title="Delete my account" style={x.flex} busy={busy === 'go'} onPress={go} />}>
    <Txt v="t17">Enter the code</Txt><Txt v="t15" c="text2" style={{ marginTop: 2 }}>{t('We sent 6 digits to {phone}, to be sure it is you.', { phone: `+91 ${phoneText(phone)}`.replaceAll(' ', '\u00a0') })}</Txt>
    <View style={{ marginVertical: 20 }}><Otp ring length={6} value={code} error={Boolean(error)} onChange={(c) => { setCode(c); setError(null); }} /></View>
    {error ? <Txt c="error" style={x.mb8}>{error}</Txt> : null}
    {left ? <Txt c="text2">{t('New code in {time}', { time: `0:${String(left).padStart(2, '0')}` })}</Txt> : <View style={x.row}><LinkText icon={null} v="t15S" title="Send a new code" onPress={again} /></View>}
  </Screen>;
}
