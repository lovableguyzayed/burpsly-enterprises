import Icons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type ImageSourcePropType, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { fileUrl, type ApiError } from './api';
import { askStore, toastStore } from './hooks';
import { language, t } from './i18n';
import { color, MAX_WIDTH, PAD, radius, shadow, type, x, type Color, type Variant } from './theme';

const img: Record<string, ImageSourcePropType> = {
  signinRider: require('../assets/signin-rider.png'), riderLogin: require('../assets/rider-login.png'), shopLogin: require('../assets/shop-login.png'), shopOtp: require('../assets/shop-otp.png'), promoBiryani: require('../assets/promo-biryani.png'),
  walletCoins: require('../assets/wallet-coins.png'), gift: require('../assets/gift.png'), walletCash: require('../assets/wallet-cash.png'), bagFood: require('../assets/bag-food.png'), offerBag: require('../assets/offer-bag.png'), offerCoin: require('../assets/offer-coin.png'), offerScooter: require('../assets/offer-scooter.png'),
  scooter: require('../assets/scooter.png'), bagCheck: require('../assets/bag-check.png'), phoneOtp: require('../assets/phone-otp.png'), thumbsUp: require('../assets/thumbs-up.png'), tag: require('../assets/tag.png'), burgerSmall: require('../assets/burger-small.png'),
  catPopular: require('../assets/cat-popular.png'), catTop: require('../assets/cat-top.png'), catVeg: require('../assets/cat-veg.png'), catBiryani: require('../assets/cat-biryani.png'), catPizza: require('../assets/cat-pizza.png'), catBurger: require('../assets/cat-burger.png'), catDesserts: require('../assets/cat-desserts.png'),
  upi: require('../assets/upi.png'), pci: require('../assets/pci.png'), rupay: require('../assets/rupay.png'),
};
export type Art = keyof typeof img;
/** Bundled picture. It always keeps its own proportions. */
export const Pic = ({ name, w, h, style }: { name: string; w: number | `${number}%`; h: number; style?: any }) => <Image source={img[name]} style={[{ width: w, height: h }, style]} resizeMode="contain" accessibilityIgnoresInvertColors />;

export type IconName = string;
export const Icon = ({ name, size = 20, c = 'text', style }: { name: IconName; size?: number; c?: Color; style?: StyleProp<TextStyle> }) => <Icons name={name as any} size={size} color={color[c]} style={style} />;

type TxtProps = { v?: Variant; c?: Color; n?: number; /** One word in a narrow place: a phone makes it smaller and does not break it. */ fit?: boolean; children: ReactNode; style?: StyleProp<TextStyle>; onPress?: () => void; raw?: boolean; testID?: string };
/** Text. A plain English string is translated by itself; use raw for names people typed. */
export function Txt({ v = 'body', c = 'text', n, fit, children, style, onPress, raw, testID }: TxtProps) {
  language.use();
  return <Text testID={testID} style={[type[v], { color: color[c] }, style]} {...(fit && Platform.OS !== 'web' ? { numberOfLines: 1, adjustsFontSizeToFit: true } : { numberOfLines: n })} onPress={onPress} maxFontSizeMultiplier={1.3} accessibilityRole={onPress ? 'link' : undefined} suppressHighlighting>{typeof children === 'string' && !raw ? t(children) : children}</Text>;
}

/** An amount that never breaks and is never cut: in a narrow place a long one gets smaller letters. */
export function Amount({ v = 'h2', c, style, children: s }: { v?: Variant; c?: Color; style?: StyleProp<ViewStyle>; children: string }) {
  const [room, setRoom] = useState(0), { fontScale } = useWindowDimensions(), size = type[v].fontSize;
  const need = [...s].reduce((n, q) => n + (q === ',' || q === '.' ? 0.34 : 0.67), 0) * size * Math.min(1.3, fontScale || 1);
  return <View style={style} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}><Txt raw v={v} c={c} n={1} style={room && need > room ? { fontSize: Math.max(9, (size * room) / need) } : null}>{s}</Txt></View>;
}

type TapProps = { onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; label?: string; disabled?: boolean; role?: any; selected?: boolean; checked?: boolean };
export const Tap = ({ onPress, children, style, label, disabled, role = 'button', selected, checked }: TapProps) => (
  <Pressable onPress={onPress} disabled={disabled || !onPress} hitSlop={8} accessibilityRole={role} accessibilityLabel={label ? t(label) : undefined} accessibilityState={{ disabled, selected, checked }} style={({ pressed }) => [style, pressed && { opacity: 0.65 }]}>{children}</Pressable>
);

type BtnProps = { title: string; onPress?: () => void; kind?: 'fill' | 'bright' | 'line' | 'soft' | 'danger' | 'dangerLine' | 'orangeLine' | 'white' | 'grey' | 'plain'; icon?: IconName; right?: IconName; busy?: boolean; disabled?: boolean; small?: boolean; big?: boolean; /** 48 high with 16 px text, as in the approved designs. */ tall?: boolean; /** 44 high with 15 px text, for a button inside a card. */ mid?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode };
export function Btn({ title, onPress, kind = 'fill', icon, right, busy, disabled, small, big, tall, mid, style, children }: BtnProps) {
  const look: Record<string, [string, Color, string]> = {
    fill: [color.cta, 'white', color.cta], bright: [color.action, 'white', color.action], line: [color.white, 'primary', '#9CC7B0'], soft: [color.tint, 'primary', color.tint], danger: [color.error, 'white', color.error], dangerLine: [color.white, 'error', '#F2B8B5'],
    orangeLine: [color.white, 'orangeDeep', '#F0641E'], white: [color.white, 'primary', color.border], grey: [color.white, 'text', color.border], plain: ['transparent', 'primary', 'transparent'],
  };
  const [bg, fg, line] = look[kind];
  return (
    <Tap onPress={busy ? undefined : onPress} disabled={disabled || busy} label={title} style={[x.row, x.center, { gap: 8, minHeight: small ? 36 : big ? 52 : tall ? 48 : mid ? 44 : 46, paddingHorizontal: small ? 12 : tall ? 18 : mid ? 13 : 16, paddingVertical: 6, borderRadius: small ? radius.sm : 10, backgroundColor: bg, borderWidth: 1, borderColor: line, opacity: disabled ? 0.5 : 1 }, style]}>
      {busy ? <ActivityIndicator size="small" color={color[fg]} /> : icon ? <Icon name={icon} size={small ? 16 : 20} c={fg} /> : null}
      <Txt v={small ? 'smallB' : big ? 'bigB' : tall ? 't16S' : mid ? 't15S' : 'sub'} c={fg} style={[x.textC, { flexShrink: 1 }]}>{title}</Txt>
      {children}
      {right ? <Icon name={right} size={small ? 16 : 20} c={fg} /> : null}
    </Tap>
  );
}
export const LinkText = ({ title, onPress, icon = 'chevron-right', v = 'smallM', c = 'primary' }: { title: string; onPress: () => void; icon?: IconName | null; v?: Variant; c?: Color }) => (
  <Tap onPress={onPress} label={title} style={[x.row, x.g2, { flexShrink: 0 }]}><Txt v={v} c={c}>{title}</Txt>{icon ? <Icon name={icon} size={18} c={c} /> : null}</Tap>
);

export const Card = ({ children, style, onPress, tone = 'surface', pad = 14 }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; tone?: Color; pad?: number }) => {
  const s = [{ backgroundColor: color[tone], borderRadius: radius.md, padding: pad }, tone === 'surface' && { borderWidth: 1, borderColor: color.line }, tone === 'surface' && shadow, style] as StyleProp<ViewStyle>;
  return onPress ? <Tap onPress={onPress} style={s}>{children}</Tap> : <View style={s}>{children}</View>;
};
/** Card of the approved designs. */
export const Box = ({ children, style, tone = 'white' }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Color }) => <View style={[{ backgroundColor: color[tone], borderRadius: 14, borderWidth: 1, borderColor: tone === 'tint' ? '#CFE5D7' : color.edge, padding: 14 }, style]}>{children}</View>;
/** Icon in a coloured square, in the lists of the approved designs. */
export const Tile = ({ icon, size = 22, c = 'primary', bg = 'tint' }: { icon: IconName; size?: number; c?: Color; bg?: Color }) => <View style={[x.center, { width: 42, height: 42, borderRadius: 11, backgroundColor: color[bg], flexShrink: 0 }]}><Icon name={icon} size={size} c={c} /></View>;
/** Square label with a coloured background, for a status. */
export const Tag = ({ text, c = 'primary', bg = 'fresh', style }: { text: string; c?: Color; bg?: Color; style?: StyleProp<ViewStyle> }) => <View style={[{ alignSelf: 'flex-start', backgroundColor: color[bg], borderRadius: 6, paddingHorizontal: 9, paddingVertical: 4 }, style]}><Txt v="t13S" c={c}>{text}</Txt></View>;
/** Grey bar in place of something that is still loading. It breathes, unless the phone is set to less movement. */
export function Skel({ w = '100%', h = 16, r = 7, style }: { w?: number | `${number}%`; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([0.45, 1].map((toValue) => Animated.timing(a, { toValue, duration: 700, useNativeDriver: Platform.OS !== 'web' }))));
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((less) => { if (on && !less) loop.start(); }).catch(() => {});
    return () => { on = false; loop.stop(); };
  }, []);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: '#E6ECE9', opacity: a }, style]} />;
}
/** Space for the phone's own buttons at the bottom. An open keyboard lies over them, so then nothing is kept free and a small phone shows more of the form. */
function useBottom() {
  const { bottom } = useSafeAreaInsets(), [typing, setTyping] = useState(false);
  useEffect(() => { const on = [Keyboard.addListener('keyboardDidShow', () => setTyping(true)), Keyboard.addListener('keyboardDidHide', () => setTyping(false))]; return () => on.forEach((s) => s.remove()); }, []);
  return typing ? 0 : bottom;
}
/** Buttons that stay at the bottom of the page. */
export const Stick = ({ children }: { children: ReactNode }) => { const bottom = useBottom(); return <View style={{ backgroundColor: color.white, borderTopWidth: 1, borderColor: color.edge, paddingTop: 12, paddingBottom: Math.max(bottom, 12) }}><View style={[x.limit, x.row, x.g10, { paddingHorizontal: 14 }]}>{children}</View></View>; };
export const Line = ({ dashed, style }: { dashed?: boolean; style?: StyleProp<ViewStyle> }) => <View style={[{ height: 0, borderTopWidth: 1, borderColor: dashed ? '#D5DBD8' : color.line, borderStyle: dashed ? 'dashed' : 'solid' }, style]} />;
export const Chip = ({ text, c = 'primary', bg = 'tint', dot, icon, style }: { text: string; c?: Color; bg?: Color; dot?: boolean; icon?: IconName; style?: StyleProp<ViewStyle> }) => (
  <View style={[x.row, { gap: 4, alignSelf: 'flex-start', backgroundColor: color[bg], borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }, style]}>
    {dot ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color[c] }} /> : null}{icon ? <Icon name={icon} size={12} c={c} /> : null}<Txt v="tiny" c={c}>{text}</Txt>
  </View>
);
/** Selectable pill for filters. */
export const Pill = ({ text, on, onPress }: { text: string; on?: boolean; onPress: () => void }) => (
  <Tap onPress={onPress} selected={on} label={text} style={{ borderRadius: radius.full, borderWidth: 1, borderColor: on ? color.primary : color.border, backgroundColor: on ? color.tint : color.white, paddingHorizontal: 14, paddingVertical: 8 }}><Txt v="smallM" c={on ? 'primary' : 'text2'}>{text}</Txt></Tap>
);
export const Round = ({ icon, size = 40, c = 'primary', bg = 'tint', iconSize, children }: { icon?: IconName; size?: number; c?: Color; bg?: Color; iconSize?: number; children?: ReactNode }) => (
  <View style={[x.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: color[bg], flexShrink: 0 }]}>{children ?? <Icon name={icon!} size={iconSize ?? size * 0.5} c={c} />}</View>
);
export const Badge = ({ rating, dark }: { rating: number | null; dark?: boolean }) => rating == null ? null : (
  <View style={[x.row, { gap: 3, backgroundColor: dark ? color.primary : color.tint, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' }]}><Icon name="star" size={11} c={dark ? 'white' : 'primary'} /><Txt v="tiny" c={dark ? 'white' : 'primary'}>{rating.toFixed(1)}</Txt></View>
);

/** Photo from the server, with a quiet placeholder when it is missing or cannot load. */
export function Photo({ src, w, h = typeof w === 'number' ? w : 60, r = radius.sm, icon = 'silverware-fork-knife', name, style }: { src?: string | null; w: number | `${number}%`; h?: number; r?: number; icon?: IconName; name?: string; style?: any }) {
  const url = fileUrl(src);
  const [broken, setBroken] = useState<string | null>(null);
  const box = { width: w, height: h, borderRadius: r, backgroundColor: color.tint, overflow: 'hidden' as const, flexShrink: 0 };
  if (!url || broken === url) return <View style={[box, x.center, style]}>{name ? <Txt raw v={h > 60 ? 'h2' : 'bigB'} c="primary">{name.trim().slice(0, 1).toUpperCase()}</Txt> : <Icon name={icon} size={Math.min(h * 0.4, 34)} c="primary" />}</View>;
  return <Image source={{ uri: url }} onError={() => setBroken(url)} style={[box, style]} resizeMode="cover" accessibilityLabel={name} />;
}
/** Green square for veg, red for non-veg. */
export const Veg = ({ veg, size = 14 }: { veg: boolean; size?: number }) => (
  <View accessibilityLabel={t(veg ? 'Veg' : 'Non-Veg')} style={[x.center, { width: size, height: size, borderRadius: size * 0.2, borderWidth: 1.4, borderColor: veg ? color.success : color.error, flexShrink: 0 }]}><View style={{ width: size * 0.46, height: size * 0.46, borderRadius: size, backgroundColor: veg ? color.success : color.error }} /></View>
);
export const Stars = ({ value, onChange, size = 24, gap = 14, off = 'starOff', on = 'star', label }: { value: number; onChange?: (n: number) => void; size?: number; gap?: number; off?: Color; on?: Color; label?: string }) => (
  <View style={[x.row, { gap }]}>{[1, 2, 3, 4, 5].map((n) => { const s = <Icon name="star" size={size} c={n <= value ? on : off} />; return onChange ? <Tap key={n} label={`${label ? t(label) + ' ' : ''}${n}`} selected={n === value} onPress={() => onChange(n)}>{s}</Tap> : <View key={n}>{s}</View>; })}</View>
);
export function Toggle({ on, onChange, big, label }: { on: boolean; onChange: (v: boolean) => void; big?: boolean; label: string }) {
  const w = big ? 54 : 34, h = big ? 30 : 19;
  const a = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.timing(a, { toValue: on ? 1 : 0, duration: 160, useNativeDriver: false }).start(); }, [on]);
  return <Pressable onPress={() => onChange(!on)} hitSlop={10} accessibilityRole="switch" accessibilityLabel={t(label)} accessibilityState={{ checked: on }} style={{ width: w, height: h, borderRadius: h, padding: 2.5, backgroundColor: on ? color.cta : '#C5CCD0', justifyContent: 'center' }}><Animated.View style={{ width: h - 5, height: h - 5, borderRadius: h, backgroundColor: '#fff', transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, w - h] }) }] }} /></Pressable>;
}
export const Check = ({ on, radio, size = 18 }: { on: boolean; radio?: boolean; size?: number }) => radio
  ? <View style={[x.center, { width: size, height: size, borderRadius: size, borderWidth: 1.6, borderColor: on ? color.primary : '#C8CFD4' }]}>{on ? <View style={{ width: size * 0.56, height: size * 0.56, borderRadius: size, backgroundColor: color.primary }} /> : null}</View>
  : <View style={[x.center, { width: size, height: size, borderRadius: 4, borderWidth: 1.4, borderColor: on ? color.primary : '#C8CFD4', backgroundColor: on ? color.primary : color.white }]}>{on ? <Icon name="check-bold" size={size * 0.72} c="white" /> : null}</View>;
export const Stepper = ({ value, onChange, min = 0, max = 20, big, busy }: { value: number; onChange: (n: number) => void; min?: number; max?: number; big?: boolean; busy?: boolean }) => {
  const s = big ? 40 : 30;
  const b = (icon: IconName, n: number, off: boolean, label: string) => <Tap onPress={() => onChange(n)} disabled={off || busy} label={label} style={[x.center, { width: s, height: s, opacity: off ? 0.35 : 1 }, big && { borderWidth: 1, borderColor: color.border, borderRadius: 10 }]}><Icon name={icon} size={big ? 20 : 16} c="primary" /></Tap>;
  return <View style={[x.row, big ? x.g8 : { borderWidth: 1, borderColor: color.border, borderRadius: 8, backgroundColor: color.white }]}>{b('minus', value - 1, value <= min, 'Less')}<Txt v={big ? 'bigB' : 'bodyM'} style={[x.textC, { minWidth: 26, opacity: busy ? 0.4 : 1 }]}>{value}</Txt>{b('plus', value + 1, value >= max, 'More')}</View>;
};

// ---------- form fields ----------
/** Text input whose keyboard opens in every place. Android opens none for a field that got the focus before its page or sheet stood, and Android 7 none for a tap into a field that still has the focus. */
export const Input = React.forwardRef<any, TextInputProps>((p, ref) => {
  const own = useRef<any>(null);
  useImperativeHandle(ref, () => own.current);
  const wake = () => { if (Platform.OS === 'android' && own.current?.isFocused() && !Keyboard.isVisible()) { own.current.blur(); own.current.focus(); } };
  useEffect(() => {
    if (!p.autoFocus || Platform.OS !== 'android') return;
    let looks = 0, open = 0;
    // Open once is not enough: that can be the keyboard of the page before, which is just closing.
    const id = setInterval(() => { if (Keyboard.isVisible()) open++; else { open = 0; wake(); } if (open > 1 || ++looks > 5) clearInterval(id); }, 500);
    return () => clearInterval(id);
  }, []);
  return <TextInput ref={own} onPressIn={wake} {...p} />;
});
type FieldProps = TextInputProps & { label?: string; error?: string | null; icon?: IconName; hint?: string; required?: boolean; left?: ReactNode; right?: ReactNode; count?: number; box?: StyleProp<ViewStyle> };
/** No line height here, not even undefined: Android turns that into 0 and the typed text becomes invisible. */
const { lineHeight: _unused, ...inputText } = StyleSheet.flatten(type.body)!;
export const Field = React.forwardRef<any, FieldProps>(({ label, error, icon, hint, required, left, right, count, box, multiline, style, placeholder, ...p }, ref) => {
  language.use();
  const [focus, setFocus] = useState(false);
  return (
    <View style={[x.g6, box]}>
      {label ? <Txt v="bodyM">{t(label)}{required ? <Text style={{ color: color.error }}> *</Text> : null}</Txt> : null}
      <View style={[multiline ? x.top : x.row, { borderWidth: 1, borderColor: error ? color.error : focus ? color.primary : color.border, borderRadius: 10, backgroundColor: color.white, paddingHorizontal: 12, gap: 10, minHeight: multiline ? 84 : 48 }]}>
        {left}{icon ? <Icon name={icon} size={20} c="text2" style={multiline ? x.mt12 : undefined} /> : null}
        <Input ref={ref} placeholder={placeholder ? t(placeholder) : undefined} placeholderTextColor={color.text3} multiline={multiline} maxLength={count ?? p.maxLength} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} accessibilityLabel={label ? t(label) : placeholder ? t(placeholder) : undefined} maxFontSizeMultiplier={1.3}
          style={[inputText, { flex: 1, minWidth: 0, color: color.text, paddingVertical: multiline ? 12 : 8, textAlignVertical: multiline ? 'top' : 'center' }, multiline && { minHeight: 82 }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any), style]} {...p} />
        {count ? <Txt v="small" c="text3" style={multiline ? { alignSelf: 'flex-end', paddingBottom: 8 } : undefined}>{`${(p.value ?? '').length}/${count}`}</Txt> : null}{right}
      </View>
      {error ? <Txt v="small" c="error">{error}</Txt> : hint ? <Txt v="small" c="text2">{hint}</Txt> : null}
    </View>
  );
});
export const SearchBox = ({ value, onChange, placeholder, autoFocus, onSubmit, style }: { value: string; onChange: (s: string) => void; placeholder: string; autoFocus?: boolean; onSubmit?: () => void; style?: StyleProp<ViewStyle> }) => (
  <Field box={style} icon="magnify" value={value} onChangeText={onChange} placeholder={placeholder} autoFocus={autoFocus} returnKeyType="search" onSubmitEditing={onSubmit} maxLength={60} right={value ? <Tap label="Clear" onPress={() => onChange('')}><Icon name="close-circle" size={18} c="text3" /></Tap> : null} />
);
/** OTP boxes over one hidden input, so SMS autofill and paste work. */
export function Otp({ length, value, onChange, onDone, error, dark, small, ring }: { length: number; value: string; onChange: (s: string) => void; /** The tick or Enter on the keyboard, when all digits are there. */ onDone?: () => void; error?: boolean; dark?: boolean; /** Small boxes inside a page: no automatic focus. */ small?: boolean; /** The next box has a light ring, as in the approved design. */ ring?: boolean }) {
  const ref = useRef<any>(null);
  const [focus, setFocus] = useState(false);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={[x.row, ring ? x.g8 : { gap: small ? 6 : length > 4 ? 10 : 16, justifyContent: 'space-between' }]} accessible={false}>
      {Array.from({ length }, (_, i) => (
        <View key={i} style={[x.center, { flex: 1, maxWidth: length > 4 ? 54 : 74, height: small ? 32 : length > 4 ? 58 : 66, borderRadius: small ? 6 : 10, borderWidth: focus && i === Math.min(value.length, length - 1) ? 1.8 : 1.2, borderColor: error ? color.error : focus && i === Math.min(value.length, length - 1) ? color.primary : dark ? color.darkLine : color.border, backgroundColor: dark ? color.darkCard : color.white }, ring && { maxWidth: 52, borderRadius: 12, borderWidth: 1.5 }, ring && focus && !error && i === Math.min(value.length, length - 1) && { boxShadow: `0 0 0 3px ${color.fresh}` }]}><Txt raw v={small ? 'sub' : ring ? 't25' : 'h1'} c={dark ? 'white' : 'text'}>{value[i] ?? ''}</Txt></View>
      ))}
      <Input ref={ref} value={value} onChangeText={(s) => onChange(s.replace(/\D/g, '').slice(0, length))} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={length} autoFocus={!small} onSubmitEditing={() => { if (value.length === length) onDone?.(); }} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} accessibilityLabel={t('Enter OTP')} caretHidden
        style={[StyleSheet.absoluteFill, { opacity: 0.011, fontSize: 1 }]} />
    </Pressable>
  );
}

// ---------- page parts ----------
/** Colour of the phone's own clock and battery. The pages below and the other tabs stay loaded, so the page in front has to ask for its colour again each time it comes back. */
export function Bar({ light }: { light?: boolean }) {
  const [n, again] = useState(0);
  useFocusEffect(useCallback(() => again((k) => k + 1), []));
  return <StatusBar key={n} style={light ? 'light' : 'dark'} />;
}
/** For a page that begins with a photo under the phone's clock. When the photo has scrolled away, a strip in the page colour keeps the clock readable. Write `strip` after the scrolling part. */
export function useClock(photo: number) {
  const { top } = useSafeAreaInsets(), [past, setPast] = useState(false);
  return { scroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => setPast(e.nativeEvent.contentOffset.y > photo - top), strip: <><Bar light={!past} />{past ? <View style={[x.abs, { top: 0, left: 0, right: 0, height: top, backgroundColor: color.bg }]} /> : null}</> };
}
export const BackBtn = ({ c = 'text', onPress }: { c?: Color; onPress?: () => void }) => { const nav = useNavigation<any>(); return <Tap label="Back" onPress={onPress ?? (() => (nav.canGoBack() ? nav.goBack() : nav.reset({ index: 0, routes: [{ name: 'Tabs' }] })))} style={{ paddingVertical: 6, paddingRight: 6 }}><Icon name="arrow-left" size={25} c={c} /></Tap>; };
export const Header = ({ title, right, back = true, onBack, sub, green, v, tall }: { title: string; right?: ReactNode; back?: boolean; onBack?: () => void; sub?: string; green?: boolean; v?: Variant; /** Height in the approved designs, instead of 56. */ tall?: number }) => {
  const { top } = useSafeAreaInsets();
  return <View style={{ paddingTop: top, backgroundColor: green ? color.header : color.bg }}><Bar light={green} /><View style={[x.row, x.limit, { minHeight: tall ?? 56, paddingHorizontal: PAD, gap: 14, paddingVertical: 8 }]}>
    {back ? <BackBtn c={green ? 'white' : 'text'} onPress={onBack} /> : null}<View style={x.flex}><Txt v={v ?? (back ? 'title' : 'h2')} c={green ? 'white' : 'text'} n={2}>{title}</Txt>{sub ? <Txt v="small" c={green ? 'white' : 'text2'}>{sub}</Txt> : null}</View>{right}
  </View></View>;
};
type ScreenProps = { children: ReactNode; /** null: the page starts under the phone's clock, for a photo, or it stands inside another page. */ header?: ReactNode; /** Height of what stands above it in that page, so that the keyboard covers nothing. */ above?: number; footer?: ReactNode; /** Buttons in the white bar of the approved designs. */ stick?: ReactNode; refresh?: { refreshing: boolean; onRefresh: () => void }; style?: StyleProp<ViewStyle>; bg?: Color; fixed?: boolean; safeBottom?: boolean; under?: ReactNode; onEnd?: () => void; onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void };
/** Page with an optional fixed header and footer. Content is centred and limited on wide screens. The space of the phone's own buttons comes on top of any paddingBottom, and without a header nothing scrolls behind the phone's clock. */
export function Screen({ children, header, footer, stick, refresh, style, bg = 'bg', fixed, safeBottom = true, under, above, onEnd, onScroll }: ScreenProps) {
  const { top } = useSafeAreaInsets(), bottom = useBottom(), end = Number(StyleSheet.flatten(style)?.paddingBottom ?? PAD) + (footer || stick || !safeBottom ? 0 : bottom);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color[bg] }} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={above}>
      {under}{header === undefined ? <View style={{ height: top }} /> : header}
      {fixed ? <View style={[x.flex, x.limit, style]}>{children}</View> : (
        <ScrollView style={x.flex} keyboardShouldPersistTaps="handled" refreshControl={refresh ? <RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} colors={[color.primary]} tintColor={color.primary} /> : undefined}
          scrollEventThrottle={onScroll ? 16 : 200} onScroll={onScroll ?? (onEnd ? ({ nativeEvent: e }) => { if (e.layoutMeasurement.height + e.contentOffset.y > e.contentSize.height - 300) onEnd(); } : undefined)}
          contentContainerStyle={[x.limit, { padding: PAD, gap: 12 }, style, { paddingBottom: end }]}>{children}</ScrollView>
      )}
      {stick ? <Stick>{stick}</Stick> : null}
      {footer ? <View style={{ backgroundColor: color[bg] }}><View style={[x.limit, { paddingHorizontal: PAD, paddingTop: 10, paddingBottom: Math.max(bottom, 12), gap: 8 }]}>{footer}</View></View> : null}
    </KeyboardAvoidingView>
  );
}
export const Loader = ({ c = 'primary', style }: { c?: Color; style?: StyleProp<ViewStyle> }) => <View style={[x.center, { padding: 40, flexGrow: 1 }, style]} accessibilityLabel={t('Loading')}><ActivityIndicator size="large" color={color[c]} /></View>;
export const Empty = ({ icon = 'tray', title, body, action, actionIcon, onAction, busy, page }: { icon?: IconName; title: string; body?: string; action?: string; actionIcon?: IconName; onAction?: () => void; busy?: boolean; /** The only thing on the page: it stands lower. */ page?: boolean }) => (
  <View style={[{ alignItems: 'center', justifyContent: page ? 'flex-start' : 'center', paddingHorizontal: 24, paddingTop: page ? 84 : 28, paddingBottom: 20, gap: 10, flexGrow: 1 }]}><Icon name={icon} size={56} c="faint" /><Txt v="t19" style={x.textC}>{title}</Txt>{body ? <Txt v="t15" c="text2" style={x.textC}>{body}</Txt> : null}{action ? <Btn title={action} icon={actionIcon} busy={busy} onPress={onAction} tall style={x.mt8} /> : null}</View>
);
/** offline: what this page says without internet, for example that nothing is lost. */
export const Failed = ({ error, retry, offline = 'Please check the connection and try again.', page }: { error: ApiError; retry: () => void; offline?: string; page?: boolean }) => <Empty page={page} icon={error.code === 'OFFLINE' ? 'wifi-off' : 'alert-circle-outline'} title={error.code === 'OFFLINE' ? 'No internet connection' : 'This could not be loaded'} body={error.code === 'OFFLINE' ? offline : error.message} action="Try again" actionIcon="refresh" onAction={retry} />;
type Loaded = { data?: any; error?: ApiError; reload: () => void };
/** Shows a loader, an error with a retry button, or the content. */
export const Load = ({ from, children, wait, offline, page }: { from: Loaded; children: () => ReactNode; /** Shown in place of the round loader. */ wait?: ReactNode; offline?: string; page?: boolean }) => from.data !== undefined ? <>{children()}</> : from.error ? <Failed page={page} error={from.error} retry={from.reload} offline={offline} /> : wait !== undefined ? <>{wait}</> : <Loader />;

export const SectionHead = ({ title, action, onAction, v = 'sub' }: { title: string; action?: string; onAction?: () => void; v?: Variant }) => <View style={x.between}><Txt v={v} style={{ flexShrink: 1 }}>{title}</Txt>{action ? <LinkText title={action} onPress={onAction!} /> : null}</View>;
export const Tabs = ({ tabs, value, onChange, style }: { tabs: [string, string][]; value: string; onChange: (v: string) => void; style?: StyleProp<ViewStyle> }) => (
  <View style={[x.row, x.bb, style]} accessibilityRole="tablist">{tabs.map(([k, label]) => <Tap key={k} role="tab" selected={k === value} label={label} onPress={() => onChange(k)} style={[x.center, { flex: 1, paddingVertical: 12, borderBottomWidth: 2.4, borderColor: k === value ? color.primary : 'transparent' }]}><Txt v={k === value ? 'bodyB' : 'body'} c={k === value ? 'primary' : 'text2'} n={1} style={[x.textC, { fontSize: 13 }]}>{label}</Txt></Tap>)}</View>
);
/** One line of a settings list. */
export const MenuRow = ({ icon, title, body, onPress, c = 'primary', bg = 'tint', right, last, children }: { icon: IconName; title: string; body?: string; onPress?: () => void; c?: Color; bg?: Color; right?: ReactNode; last?: boolean; children?: ReactNode }) => (
  <Tap onPress={onPress} label={title} style={[x.row, { gap: 14, paddingVertical: 11 }, !last && x.bb]}><Round size={38} icon={icon} c={c} bg={bg}>{children}</Round><View style={x.flex}><Txt v="bodyM">{title}</Txt>{body ? <Txt v="small" c="text2">{body}</Txt> : null}</View>{right ?? (onPress ? <Icon name="chevron-right" size={22} c="text2" /> : null)}</Tap>
);
export const Pair = ({ k, v, c = 'text2', vc = 'text', bold, info, strike }: { k: string; v: string; c?: Color; vc?: Color; bold?: boolean; info?: () => void; strike?: string }) => (
  <View style={[x.between, x.g12]}><View style={[x.row, x.g6, { flexShrink: 1 }]}><Txt v={bold ? 'sub' : 'body'} c={bold ? 'text' : c}>{k}</Txt>{info ? <Tap onPress={info} label="More information"><Icon name="information-outline" size={15} c="text2" /></Tap> : null}</View><View style={[x.row, x.g8, { flexShrink: 1 }]}>{strike ? <Txt c="text3" style={x.strike}>{strike}</Txt> : null}<Txt v={bold ? 'sub' : 'bodyM'} c={vc} style={x.textR}>{v}</Txt></View></View>
);
export const Note = ({ icon, title, body, tone = 'tintSoft', c = 'primary', right, onPress, art }: { icon?: IconName; art?: string; title: string; body?: string; tone?: Color; c?: Color; right?: ReactNode; onPress?: () => void }) => (
  <Card tone={tone} pad={12} onPress={onPress} style={[x.row, x.g12]}>{art ? <Pic name={art} w={34} h={34} /> : icon ? <Icon name={icon} size={24} c={c} /> : null}<View style={x.flex}><Txt v="bodyM" c={tone === 'cream' ? 'text' : c}>{title}</Txt>{body ? <Txt v="small" c="text2">{body}</Txt> : null}</View>{right}</Card>
);

/** Short message at the top. A sheet covers the page, so it shows the message too. */
function ToastLine() {
  const toast = toastStore.use(), { top } = useSafeAreaInsets();
  return toast ? <View pointerEvents="none" style={[x.abs, { top: top + 8, left: 16, right: 16, alignItems: 'center', zIndex: 1000, elevation: 10 }]} accessibilityLiveRegion="polite"><View style={[x.row, x.g10, { backgroundColor: toast.kind === 'ok' ? color.dark : color.error, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, maxWidth: 440 }]}><Icon name={toast.kind === 'ok' ? 'check-circle' : 'alert-circle'} size={20} c="white" /><Txt c="white" v="bodyM" style={{ flexShrink: 1 }}>{toast.text}</Txt></View></View> : null;
}
/** Panel from the bottom of the screen. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const { top } = useSafeAreaInsets(), bottom = useBottom();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end', paddingTop: top + 8 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: color.overlay }]} onPress={onClose} accessibilityLabel={t('Close')} />
        <View style={[x.limit, { backgroundColor: color.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '86%', flexShrink: 1, paddingBottom: Math.max(bottom, 14) }]}>
          <View style={[x.between, x.g12, { padding: 16 }]}><Txt v="title" style={x.flex}>{title}</Txt><Tap label="Close" onPress={onClose}><Icon name="close" size={24} /></Tap></View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 12 }}>{children}</ScrollView>
          {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{footer}</View> : null}
        </View>
        <ToastLine />
      </KeyboardAvoidingView>
    </Modal>
  );
}
export const PickSheet = <T,>({ open, onClose, title, options, value, onPick }: { open: boolean; onClose: () => void; title: string; options: { value: T; label: string; body?: string }[]; value?: T; onPick: (v: T) => void }) => (
  <Sheet open={open} onClose={onClose} title={title}>{options.map((o, i) => <Tap key={i} role="radio" checked={o.value === value} label={o.label} onPress={() => { onClose(); onPick(o.value); }} style={[x.row, x.g12, { paddingVertical: 12 }, i < options.length - 1 && x.bb]}><View style={x.flex}><Txt v="bodyM">{o.label}</Txt>{o.body ? <Txt v="small" c="text2">{o.body}</Txt> : null}</View><Check radio on={o.value === value} /></Tap>)}</Sheet>
);

/** Question box and short messages. Placed once at the root of each app. */
export function Overlays() {
  const { ask, n, done } = askStore.use();
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState(''), { top } = useSafeAreaInsets();
  useEffect(() => { setReason(null); setOther(''); }, [ask]);
  const text = reason === 'Other' ? other.trim() : reason ? t(reason) : '';
  return (
    <>
      <Modal key={n} visible={Boolean(ask)} transparent animationType="fade" onRequestClose={() => done?.(null)} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={[x.center, { flex: 1, backgroundColor: color.overlay, padding: 24, paddingTop: Math.max(top, 24) }]}>
          {ask ? <View style={{ backgroundColor: color.white, borderRadius: 18, padding: 20, width: '100%', maxWidth: 400, gap: 12, flexShrink: 1 }} accessibilityViewIsModal>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}><Txt v="title">{ask.title}</Txt>{ask.body ? <Txt c="text2">{ask.body}</Txt> : null}
            {ask.reasons?.map((r) => <Tap key={r} role="radio" checked={reason === r} label={r} onPress={() => setReason(r)} style={[x.row, x.g10, { paddingVertical: 5 }]}><Check radio on={reason === r} /><Txt style={x.flex}>{r}</Txt></Tap>)}
            {reason === 'Other' ? <Field value={other} onChangeText={setOther} placeholder="Write the reason" count={200} multiline autoFocus /> : null}</ScrollView>
            <View style={[x.row, x.g10, x.mt4]}>{ask.cancel !== '' ? <Btn title={ask.cancel ?? 'No, go back'} kind="white" onPress={() => done?.(null)} style={x.flex} /> : null}<Btn title={ask.ok ?? 'Yes'} kind={ask.danger ? 'danger' : 'fill'} disabled={Boolean(ask.reasons) && !text} onPress={() => done?.(ask.reasons ? text : true)} style={x.flex} /></View>
          </View> : null}
        </KeyboardAvoidingView>
      </Modal>
      <ToastLine />
    </>
  );
}

export const GoogleG = ({ size = 20 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 48 48"><Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></Svg>
);
export const IndiaFlag = ({ w = 30 }: { w?: number }) => <View accessibilityLabel="India" style={{ width: w, height: w * 0.67, borderRadius: 2, overflow: 'hidden', borderWidth: 0.5, borderColor: color.border }}><View style={{ flex: 1, backgroundColor: '#FF8F1C' }} /><View style={[x.center, { flex: 1, backgroundColor: '#fff' }]}><Svg width={w * 0.2} height={w * 0.2}><Circle cx={w * 0.1} cy={w * 0.1} r={w * 0.08} stroke="#1A2E8F" strokeWidth={1} fill="none" /></Svg></View><View style={{ flex: 1, backgroundColor: '#128807' }} /></View>;
/** GreenPoints seal with a leaf. */
export const Seal = ({ size = 24, icon = 'leaf' }: { size?: number; icon?: IconName }) => <View style={[x.center, { width: size, height: size }]}><Icon name="decagram" size={size} style={{ position: 'absolute', color: '#8CCBA5' }} /><Icon name={icon} size={size * 0.5} c="primary" /></View>;
export { MAX_WIDTH };
