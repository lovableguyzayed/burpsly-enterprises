import { Dimensions, Platform, StyleSheet } from 'react-native';

/** Every colour, size and shadow of the three apps. Colours were measured in the supplied screenshots. */
export const color = {
  primary: '#076C3C', cta: '#05683A', bright: '#047A3E', action: '#0B8040', open: '#08801C', header: '#025D30', splash: '#034E32',
  orange: '#FE8609', orangeDeep: '#C2410C', bg: '#FAFCFC', surface: '#FFFFFF', tint: '#E6F2EA', tintSoft: '#F1F8F3', cream: '#FEF7E9', creamSoft: '#FFF4EA', violet: '#6B2FD6', violetSoft: '#F2ECFD',
  blue: '#2563EB', blueSoft: '#E7F0FE', pinkSoft: '#FDE8E8', yellowSoft: '#FEF6DD', grey: '#F4F6F6',
  text: '#12181D', text2: '#5B6472', text3: '#626C78', line: '#E9EDEC', border: '#DADFE3', star: '#FDB022', starOff: '#B9BDC9',
  amber: '#B4450C', brown: '#9A3D08', cook: '#FFEBD6', fresh: '#DDF1E5', edge: '#E3E9E6', ticket: '#F5F8F6', faint: '#9FB8AA',
  success: '#087F42', warning: '#A84B08', error: '#C4261A', white: '#FFFFFF', black: '#000000',
  dark: '#111A21', darkCard: '#1B2730', darkLine: '#2C3A44', darkText: '#AEB9C2', overlay: 'rgba(10,20,16,0.5)',
} as const;
export type Color = keyof typeof color;

/** Text gets a little smaller on phones narrower than 380. */
const shrink = Math.max(0.86, Math.min(1, (Dimensions.get('window').width || 380) / 380)), px = (n: number) => Math.round(n * shrink * 10) / 10;
/** A very narrow phone. No text is smaller than 12, on these phones 11. */
export const narrow = (Dimensions.get('window').width || 380) < 345;
const MIN = narrow ? 11 : 12;
const f = (size: number, w: '400' | '500' | '600' | '700', ls = 0) => ({ fontSize: Math.max(MIN, px(size)), lineHeight: Math.round(Math.max(MIN, px(size)) * 1.42), fontFamily: { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold', 700: 'Inter_700Bold' }[w], letterSpacing: ls });
export const type = StyleSheet.create({
  hero: f(28, '700', -0.6), h1: f(24, '700', -0.4), h2: f(20, '700', -0.3), title: f(17.5, '600', -0.2), sub: f(14.5, '600', -0.1),
  body: f(14, '400'), bodyM: f(14, '500'), bodyB: f(14, '600'), big: f(15.5, '500'), bigB: f(15.5, '600'),
  small: f(12.5, '400'), smallM: f(12.5, '500'), smallB: f(12.5, '600'), tiny: f(12, '500'),
  // Sizes of the approved designs in docs/ui-samples. S is semibold, B is bold.
  t13: f(13, '400'), t13S: f(13, '600'), t14B: f(14, '700'), t15: f(15, '400'), t15S: f(15, '600'), t15B: f(15, '700'), t16: f(16, '400'), t16S: f(16, '600'), t16B: f(16, '700'), t17: f(17, '700'), t18: f(18, '700'), t19: f(19, '700'), t22: f(22, '700', -0.3), t23: f(23, '700', -0.3), t25: f(25, '700', -0.3), t42: f(42, '700', -1),
});
export type Variant = keyof typeof type;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, full: 999 };
export const PAD = 16;
export const shadow = Platform.select({ web: { boxShadow: '0 1px 6px rgba(16,40,28,0.07)' }, default: { elevation: 1, shadowColor: '#10281C', shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 1 } } }) as object;
export const MAX_WIDTH = 680;

/** Small layout helpers used by all screens. */
export const x = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' }, top: { flexDirection: 'row', alignItems: 'flex-start' }, between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  center: { alignItems: 'center', justifyContent: 'center' }, wrap: { flexWrap: 'wrap' }, flex: { flex: 1, minWidth: 0 }, end: { alignItems: 'flex-end' }, textC: { textAlign: 'center' }, textR: { textAlign: 'right' }, strike: { textDecorationLine: 'line-through' },
  g2: { gap: 2 }, g4: { gap: 4 }, g6: { gap: 6 }, g8: { gap: 8 }, g10: { gap: 10 }, g12: { gap: 12 }, g16: { gap: 16 }, g20: { gap: 20 }, g24: { gap: 24 },
  p8: { padding: 8 }, p12: { padding: 12 }, p16: { padding: 16 }, px8: { paddingHorizontal: 8 }, px12: { paddingHorizontal: 12 }, px16: { paddingHorizontal: 16 }, py4: { paddingVertical: 4 }, py8: { paddingVertical: 8 }, py12: { paddingVertical: 12 }, py16: { paddingVertical: 16 },
  mt4: { marginTop: 4 }, mt8: { marginTop: 8 }, mt12: { marginTop: 12 }, mt16: { marginTop: 16 }, mt24: { marginTop: 24 }, mb8: { marginBottom: 8 },
  limit: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }, page: { backgroundColor: color.bg, flex: 1 },
  full: { width: '100%' }, abs: { position: 'absolute' }, bt: { borderTopWidth: 1, borderTopColor: color.line }, bb: { borderBottomWidth: 1, borderBottomColor: color.line },
});
