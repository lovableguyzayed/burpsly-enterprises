import { BackBtn, backTo, Bar, Btn, cleanPhone, Field, GoogleG, googleSignIn, LegalLine, Line, nav, Otp, phoneText, Pic, resetTo, saveSession, Screen, sendOtp, t, Tap, Txt, useAction, useOtpLogin, validPhone, x } from '@burpsly/mobile';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** People who sign in while browsing return to where they were. New people first enter their name. */
export function afterLogin(isNew: boolean) {
  if (isNew) resetTo('EditProfile', { first: true });
  else resetTo('Tabs');
}
const TopRow = () => { const { top } = useSafeAreaInsets(); return <View style={[x.between, { paddingTop: top + 8 }]}><BackBtn /><Tap onPress={() => (nav.canGoBack() && nav.getRootState()!.routes.some((r) => r.name === 'Tabs') ? backTo('Tabs') : resetTo('Tabs'))} label="Skip"><Txt v="big" c="primary">Skip</Txt></Tap></View>; };

export function Login() {
  const go = useNavigation<any>(), { width } = useWindowDimensions();
  const [phone, setPhone] = useState(''), [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const next = () => { if (!validPhone(phone)) return setError('Please enter a valid 10-digit mobile number'); run('otp', async () => { await sendOtp(phone); go.navigate('VerifyOtp', { phone }); }); };
  const w = Math.min(width, 520) - 32;
  return <Screen style={{ paddingHorizontal: 24, gap: 16, flexGrow: 1 }}><Bar /><TopRow />
    <View style={x.mt16}><Txt v="hero">Welcome to</Txt><Txt v="hero" c="primary">Burpsly</Txt><Txt v="big" c="text2" style={x.mt8}>Login or sign up to continue</Txt></View>
    <Field label="Mobile Number" icon="cellphone" value={phoneText(phone).trim()} onChangeText={(s) => { setPhone(cleanPhone(s)); setError(null); }} placeholder="Enter your mobile number" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={error} onSubmitEditing={next} style={{ fontSize: 15.5 }} />
    <Btn title="Continue" big onPress={next} busy={busy === 'otp'} />
    <View style={[x.row, x.g16]}><Line style={x.flex} /><Txt c="text2">or</Txt><Line style={x.flex} /></View>
    <Tap label="Continue with Google" onPress={() => run('google', async () => { const isNew = await googleSignIn(); if (isNew !== null) afterLogin(isNew); })} style={[x.row, x.center, x.g12, { borderWidth: 1, borderColor: '#DADFE3', borderRadius: 10, minHeight: 50, backgroundColor: '#fff' }]}><GoogleG /><Txt v="big">Continue with Google</Txt></Tap>
    <View style={[x.center, { flexGrow: 1 }]}><Pic name="signinRider" w={w} h={w * 0.64} /></View><LegalLine />
  </Screen>;
}
export function VerifyOtp() {
  const go = useNavigation<any>(), { phone } = useRoute<any>().params;
  const [code, setCode] = useState('');
  const o = useOtpLogin(phone);
  const verify = (c = code) => o.verify(c, async (r) => { await saveSession(r.token, r.user); afterLogin(r.isNew); });
  return <Screen style={{ paddingHorizontal: 24, gap: 16, flexGrow: 1 }}><Bar /><TopRow />
    <View style={x.mt16}><Txt v="hero">{t('Enter')} <Txt v="hero" c="primary">OTP</Txt></Txt><Txt v="big" c="text2" style={x.mt8}>We have sent a 6 digit OTP to</Txt></View>
    <View style={x.between}><Txt raw v="title">{`+91 ${phoneText(phone)}`}</Txt><Tap label="Change" onPress={() => go.goBack()}><Txt v="big" c="primary">Change</Txt></Tap></View>
    <Otp length={6} value={code} error={Boolean(o.error)} onChange={(c) => { setCode(c); o.clear(); }} />{o.error ? <Txt c="error" style={x.textC}>{o.error}</Txt> : null}
    <View style={[x.row, x.center, x.g4, x.mt8]}>{o.left ? <><Txt v="big" c="text2">Resend OTP in</Txt><Txt raw v="bigB" c="primary">{o.clock}</Txt></> : <Tap label="Resend OTP" onPress={() => { setCode(''); o.resend(); }}><Txt v="bigB" c="primary">Resend OTP</Txt></Tap>}</View>
    <Btn title="Verify OTP" big busy={o.busy === 'verify'} disabled={code.length < 6} onPress={() => verify()} style={x.mt8} />
    <View style={{ flexGrow: 1 }} /><LegalLine />
  </Screen>;
}
