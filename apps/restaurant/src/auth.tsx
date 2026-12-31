import { BackBtn, Bar, Btn, googleSignIn, GoogleG, LegalLine, Line, nav, Otp, PhoneField, phoneText, Pic, resetTo, saveSession, Screen, sendOtp, t, Tap, toast, Txt, useAction, useOtpLogin, validPhone, x, Icon } from '@burpsly/mobile';
import { useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const enter = (isNew: boolean) => (isNew ? resetTo('EditProfile', { first: true }) : resetTo('Tabs'));
export function Login() {
  const { width } = useWindowDimensions(), { top } = useSafeAreaInsets(), w = Math.min(width, 460) - 40;
  const [phone, setPhone] = useState(''), [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const send = (channel: 'sms' | 'whatsapp') => { if (!validPhone(phone)) return setError('Please enter a valid 10-digit mobile number'); run(channel, async () => { const { digits } = await sendOtp(phone, channel); nav.navigate('VerifyOtp', { phone, channel, digits }); }); };
  const round = (label: string, onPress: () => void, child: React.ReactNode) => <Tap label={label} disabled={Boolean(busy)} onPress={onPress} style={[x.center, { width: 66, height: 66, borderRadius: 33, borderWidth: 1, borderColor: '#E6EAEC', backgroundColor: '#fff' }]}>{child}</Tap>;
  return <Screen bg="white" style={{ paddingHorizontal: 26, paddingTop: top + 56, gap: 16, flexGrow: 1 }}><Bar />
    <View style={{ paddingLeft: 10 }}><Txt v="hero">Welcome Partner!</Txt><Txt v="big" c="text2" style={x.mt8}>Login to your account</Txt></View><View style={x.center}><Pic name="shopLogin" w={w} h={w * 0.64} /></View>
    <PhoneField big value={phone} onChange={(s) => { setPhone(s); setError(null); }} error={error} onSubmit={() => send('sms')} /><Btn big title="Send OTP" busy={busy === 'sms'} onPress={() => send('sms')} />
    <View style={[x.row, x.g12, x.mt8]}><Line style={x.flex} /><Txt c="text2">Or continue with</Txt><Line style={x.flex} /></View>
    <View style={[x.row, x.center, x.g24]}>{round('Continue with Google', () => run('google', async () => { const n = await googleSignIn(); if (n !== null) enter(n); }), <GoogleG size={32} />)}{round('Get the OTP on WhatsApp', () => { if (!validPhone(phone)) toast('Enter your mobile number first', 'error'); send('whatsapp'); }, <Icon name="whatsapp" size={38} style={{ color: '#0AA61E' }} />)}</View>
    <View style={{ flexGrow: 1 }} /><LegalLine join="&" />
  </Screen>;
}
export function VerifyOtp() {
  const { phone, channel, digits } = useRoute<any>().params, { width } = useWindowDimensions(), { top } = useSafeAreaInsets(), w = Math.min(width, 460);
  const [code, setCode] = useState('');
  const o = useOtpLogin(phone, channel);
  const change = (c: string) => { setCode(c); o.clear(); if (c.length === digits) o.verify(c, async (r) => { await saveSession(r.token, r.user); enter(r.isNew); }); };
  return <Screen bg="white" style={{ paddingTop: top + 12, gap: 14, flexGrow: 1 }}><Bar /><View style={{ alignSelf: 'flex-start' }}><BackBtn /></View>
    <View style={[x.center, x.g8, x.mt12]}><Txt v="h1">Verify OTP</Txt><Txt raw v="big" c="text2">{t(channel === 'whatsapp' ? 'Enter the {n} digit code sent on WhatsApp to' : 'Enter the {n} digit code sent to', { n: digits })}</Txt><Txt raw v="bigB" c="primary">{`+91 ${phoneText(phone)}`}</Txt></View>
    <View style={{ paddingHorizontal: 22, paddingVertical: 14 }}><Otp length={digits} value={code} onChange={change} error={Boolean(o.error)} /></View>{o.error ? <Txt c="error" style={x.textC}>{o.error}</Txt> : null}
    <View style={[x.row, x.center, x.g4]}>{o.busy === 'verify' ? <Txt c="text2">Checking…</Txt> : o.left ? <><Txt v="big" c="text2">Resend OTP in</Txt><Txt raw v="bigB" c="bright">{o.clock}</Txt></> : <Tap label="Resend OTP" onPress={() => { setCode(''); o.resend(); }}><Txt v="bigB" c="primary">Resend OTP</Txt></Tap>}</View>
    <View style={[x.center, { flexGrow: 1 }]}><Pic name="shopOtp" w={w - 10} h={(w - 10) * 0.955} /></View></Screen>;
}
