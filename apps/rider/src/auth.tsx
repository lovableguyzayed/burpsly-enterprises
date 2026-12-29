import { BackBtn, Bar, Btn, color, Icon, IndiaFlag, LegalLine, Line, nav, Otp, phoneText, Pic, PickSheet, resetTo, saveSession, Screen, sendOtp, cleanPhone, t, Tap, Txt, useAction, useOtpLogin, validPhone, x } from '@burpsly/mobile';
import { useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const Two = ({ a, b }: { a: string; b: string }) => <Txt raw v="hero" style={{ fontSize: 30, lineHeight: 40 }}>{t(a)} <Txt raw v="hero" c="bright" style={{ fontSize: 30, lineHeight: 40 }}>{t(b)}</Txt></Txt>;
export function Login() {
  const { width } = useWindowDimensions(), { top } = useSafeAreaInsets(), w = Math.min(width, 680), [phone, setPhone] = useState(''), [error, setError] = useState(''), [open, setOpen] = useState(false), { busy, run } = useAction();
  const send = () => { if (!validPhone(phone)) return setError('Please enter a valid 10-digit mobile number'); run('otp', async () => { await sendOtp(phone); nav.navigate('VerifyOtp', { phone }); }); };
  return <Screen bg="bg" style={{ padding: 0, gap: 0, paddingTop: top + 50, paddingBottom: 24, flexGrow: 1 }}><Bar />
    <View style={{ paddingHorizontal: 32 }}><Two a="Welcome" b="Rider!" /><Txt v="big" c="text2" style={x.mt4}>Log in to continue</Txt></View><Pic name="riderLogin" w={w} h={Math.min(w * 0.74, 380)} />
    <View style={{ paddingHorizontal: 32, gap: 20, marginTop: 22 }}><View style={x.g4}><View style={[x.row, { minHeight: 58, borderWidth: 1, borderColor: error ? color.error : color.border, borderRadius: 11, paddingHorizontal: 16, gap: 16, backgroundColor: '#fff' }]}><IndiaFlag /><View style={[x.row, x.g8, x.flex]}><Txt v="bigB" style={{ fontSize: 18 }}>+91</Txt><TextInput value={phoneText(phone).trim()} onChangeText={(s) => { setPhone(cleanPhone(s)); setError(''); }} keyboardType="phone-pad" autoComplete="tel" placeholder={t('Mobile number')} placeholderTextColor={color.text3} accessibilityLabel={t('Mobile number')} onSubmitEditing={send} style={{ flex: 1, minWidth: 0, height: 56, fontSize: 18, fontFamily: 'Inter_600SemiBold', color: color.text, outlineWidth: 0 } as any} /></View><Tap label="Country code" onPress={() => setOpen(true)}><Icon name="chevron-down" size={24} /></Tap></View>{error ? <Txt v="small" c="error">{error}</Txt> : null}</View>
      <Btn big kind="bright" title="Send OTP" busy={busy === 'otp'} onPress={send} style={{ minHeight: 58 }} /><View style={[x.row, x.g16]}><Line style={x.flex} /><Txt v="big" c="text2">or</Txt><Line style={x.flex} /></View>
      <Tap label="Need Help? Contact Support" onPress={() => nav.navigate('LoginHelp')} style={[x.row, { minHeight: 56, borderWidth: 1, borderColor: color.border, borderRadius: 11, paddingHorizontal: 18, backgroundColor: '#fff' }]}><Icon name="headset" size={28} c="action" /><Txt v="bodyB" style={[x.flex, x.textC]}>Need Help? Contact Support</Txt><Icon name="chevron-right" size={24} /></Tap><LegalLine join="&" /></View>
    <PickSheet open={open} onClose={() => setOpen(false)} title="Country code" value="+91" onPick={() => {}} options={[{ value: '+91', label: 'India (+91)', body: 'Burpsly works only in India.' }]} /></Screen>;
}
export function VerifyOtp() {
  const { phone } = useRoute<any>().params, { top, bottom } = useSafeAreaInsets(), [code, setCode] = useState(''), o = useOtpLogin(phone);
  const verify = (c: string) => o.verify(c, async (r) => { await saveSession(r.token, r.user); r.isNew ? resetTo('EditProfile', { first: true }) : resetTo('Tabs'); });
  return <Screen style={{ paddingHorizontal: 24, paddingTop: top + 30, paddingBottom: bottom + 24, gap: 18, flexGrow: 1 }}><Bar /><View style={{ alignSelf: 'flex-start' }}><BackBtn /></View><View style={x.mt12}><Two a="Enter" b="OTP" /></View><Txt v="big" c="text2">We have sent a 6 digit OTP to</Txt><View style={x.between}><Txt raw v="bigB" style={{ fontSize: 17 }}>{`+91 ${phoneText(phone)}`}</Txt><Tap label="Change" onPress={() => nav.goBack()}><Txt v="big" c="bright">Change</Txt></Tap></View>
    <Otp length={6} value={code} onChange={(c) => { setCode(c); o.clear(); }} error={Boolean(o.error)} />{o.error ? <Txt c="error" style={x.textC}>{o.error}</Txt> : null}
    <View style={[x.row, x.center, x.g4, { paddingVertical: 8 }]}>{o.left ? <><Txt v="big" c="text2">Resend OTP in</Txt><Txt raw v="bigB" c="bright">{o.clock}</Txt></> : <Tap label="Resend OTP" onPress={() => { setCode(''); o.resend(); }}><Txt v="bigB" c="bright">Resend OTP</Txt></Tap>}</View>
    <Btn big kind="bright" title="Verify OTP" disabled={code.length < 6} busy={o.busy === 'verify'} onPress={() => verify(code)} style={{ minHeight: 54 }} /><View style={{ flexGrow: 1 }} /><LegalLine /></Screen>;
}
