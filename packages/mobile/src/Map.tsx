import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';
import { get, session } from './api';
import { language } from './i18n';
import { color } from './theme';

export type Marker = { id: string; kind: 'restaurant' | 'store' | 'rider' | 'home' | 'pickup' | 'drop' | 'me'; lat: number; lng: number; label?: string };
type Props = { markers?: Marker[]; path?: { lat: number; lng: number }[]; pick?: { lat: number; lng: number }; onPick?: (p: { lat: number; lng: number }) => void; recentre?: number; style?: StyleProp<ViewStyle>; colour?: boolean };

/** Map shown by the server's /map page. path is drawn along roads when a routing server is set, otherwise as a straight dashed line. */
const Web = WebView as any;
export function MapBox({ markers = [], path, pick, onPick, recentre = 0, style, colour }: Props) {
  const { server } = session.use(), lang = useRef(language.get()).current; // A change does not load an open map again, it would be empty then.
  const native = useRef<any>(null), frame = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<{ points: [number, number][]; road: boolean } | null>(null);
  // About 100 m of rounding, so the route is asked again only after real movement.
  const key = path && path.length > 1 ? path.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join(';') : '';
  useEffect(() => {
    if (!key) { setRoute(null); return; }
    let on = true;
    get(`/route?points=${key}`).then((r) => { if (on) setRoute(r); }).catch(() => { if (on) setRoute({ points: path!.map((p) => [p.lat, p.lng]), road: false }); });
    return () => { on = false; };
  }, [key]);
  const last = useRef(recentre);
  const data = JSON.stringify({ markers, route: route?.points ?? [], dashed: route ? !route.road : false, pick });
  useEffect(() => {
    if (!ready) return;
    const msg = { ...JSON.parse(data), recentre: last.current !== recentre };
    last.current = recentre;
    if (Platform.OS === 'web') frame.current?.contentWindow?.postMessage(JSON.stringify({ burpslyMap: msg }), '*');
    else native.current?.injectJavaScript(`window.setMap(${JSON.stringify(msg)});true;`);
  }, [ready, data, recentre]);
  const receive = (raw: any) => { try { const m = JSON.parse(raw); if (m.type === 'ready') setReady(true); if (m.type === 'pick') onPick?.({ lat: m.lat, lng: m.lng }); } catch { /* other messages */ } };
  const latest = useRef(receive);
  latest.current = receive;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: MessageEvent) => { if (e.source === frame.current?.contentWindow) latest.current(e.data); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, []);
  const uri = `${server}/map?lang=${lang}${colour ? '&grey=0' : ''}`;
  return <View style={[{ overflow: 'hidden', backgroundColor: '#EEF1EF' }, style]}>
    {Platform.OS === 'web' ? React.createElement('iframe', { ref: frame, src: uri, title: 'Map', style: { border: 0, width: '100%', height: '100%' } })
      : <Web ref={native} source={{ uri }} onMessage={(e: any) => receive(e.nativeEvent.data)} style={{ flex: 1, backgroundColor: color.grey }} nestedScrollEnabled originWhitelist={['http://*', 'https://*']} onShouldStartLoadWithRequest={(r: any) => r.url.startsWith(server) || r.url === 'about:blank'} setSupportMultipleWindows={false} androidLayerType="hardware" />}
  </View>;
}
