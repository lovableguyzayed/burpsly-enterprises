import * as ImagePicker from 'expo-image-picker';
import React, { useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { upload } from './api';
import { confirm, toast } from './hooks';
import { color, x } from './theme';
import { Btn, Icon, Sheet, Tap, Tile, Txt, type IconName } from './ui';

/** A photo that was taken or chosen, before it is sent. */
export type Picked = ImagePicker.ImagePickerAsset;
type Ask = { title: string; onPhoto: (p: Picked) => void; /** Shape of the photo, width to height. */ aspect?: [number, number]; /** An identity paper: all of it must be visible, so it is not cut to a shape. */ paper?: boolean; /** A photo of oneself: with the front camera. */ self?: boolean };

async function pick({ aspect = [1, 1], paper, self }: Ask, camera: boolean): Promise<Picked | null> {
  const how: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], cameraType: self ? ImagePicker.CameraType.front : ImagePicker.CameraType.back, ...(paper ? { quality: 0.5 } : { allowsEditing: true, aspect, quality: 0.7 }) };
  const r = await (camera ? ImagePicker.launchCameraAsync(how) : ImagePicker.launchImageLibraryAsync(how));
  return r.canceled ? null : r.assets[0];
}
/** On a computer "Take photo" would only open the file window, so there that window opens at once. */
const hasCamera = Platform.OS !== 'web' || window.matchMedia('(pointer: coarse)').matches;

/** Camera or gallery. The page shows `sheet` and calls `choose`. */
export function usePhoto() {
  const [ask, setAsk] = useState<Ask | null>(null), [open, setOpen] = useState(false), [refused, setRefused] = useState(false), last = useRef(0);
  const get = async (a: Ask, camera: boolean) => {
    // A pause against double taps. Older browsers never say that the window was closed without a photo, so nothing here waits for that.
    if (Date.now() - last.current < 800) return;
    last.current = Date.now();
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setRefused(true);
      const p = await pick(a, camera);
      if (p) { setOpen(false); a.onPhoto(p); }
    } catch { setOpen(false); toast(camera ? 'The camera could not be opened. Please choose a photo from the gallery.' : 'This photo could not be opened. Please choose another one.', 'error'); }
  };
  const choose = (a: Ask) => { setAsk(a); setRefused(false); if (hasCamera) setOpen(true); else get(a, false); };
  const row = (camera: boolean, icon: IconName, title: string, body: string) => (
    <Tap label={title} onPress={() => get(ask!, camera)} style={[x.row, x.g12, { paddingBottom: 14 }, !camera && { paddingTop: 14, borderTopWidth: 1, borderColor: '#EEF2F0' }]}><Tile icon={icon} size={24} /><View style={[x.flex, x.g2]}><Txt v="t15B">{title}</Txt><Txt c="text2">{body}</Txt></View><Icon name="chevron-right" size={22} c="text2" /></Tap>
  );
  const sheet = <Sheet open={open} onClose={() => setOpen(false)} title={refused ? 'The camera is not allowed' : ask?.title ?? ''}>{refused
    ? <><Txt v="t15" c="text2">Allow the camera in your phone settings, or choose a photo from the gallery.</Txt><View style={[x.row, x.g10, x.mt8]}><Btn tall kind="line" title="Gallery" style={{ borderColor: color.cta, borderWidth: 1.5 }} onPress={() => get(ask!, false)} /><Btn tall icon="cog-outline" title="Open settings" style={x.flex} onPress={() => { setRefused(false); Linking.openSettings(); }} /></View></>
    : <View>{row(true, 'camera-outline', 'Take photo', ask?.paper ? 'Put the paper on a table in good light. All four corners must be visible.' : 'Take a new photo now.')}{row(false, 'image-outline', 'Choose from gallery', 'Use a photo you already have.')}</View>}</Sheet>;
  return { choose, sheet };
}

/** Sends a photo and returns its address. Without internet it is not lost: the same photo can be sent once more. */
export async function sendPhoto(p: Picked): Promise<string | null> {
  for (;;) {
    try { return await upload(p); } catch (e: any) {
      if (e.code !== 'OFFLINE' && e.code !== 'SLOW') throw e;
      if (!(await confirm({ title: 'The photo was not sent', body: e.message, ok: 'Try again', cancel: 'Cancel' }))) return null;
    }
  }
}
