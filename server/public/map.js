/* Burpsly map page. Used inside the apps (WebView or iframe) and on the public tracking page.
   Nothing translates this file: on a phone whose WebView was never updated one newer sign (??, ?., async, catch without a name) leaves the whole map empty. */
const ICONS = {"restaurant":"M11,9H9V2H7V9H5V2H3V9C3,11.12 4.66,12.84 6.75,12.97V22H9.25V12.97C11.34,12.84 13,11.12 13,9V2H11V9M16,6V14H18.5V22H21V2C18.24,2 16,4.24 16,6Z","rider":"M19 15C19.55 15 20 15.45 20 16C20 16.55 19.55 17 19 17S18 16.55 18 16C18 15.45 18.45 15 19 15M19 13C17.34 13 16 14.34 16 16S17.34 19 19 19 22 17.66 22 16 20.66 13 19 13M10 6H5V8H10V6M17 5H14V7H17V9.65L13.5 14H10V9H6C3.79 9 2 10.79 2 13V16H4C4 17.66 5.34 19 7 19S10 17.66 10 16H14.5L19 10.35V7C19 5.9 18.11 5 17 5M7 17C6.45 17 6 16.55 6 16H8C8 16.55 7.55 17 7 17Z","home":"M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z","pin":"M12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5M12,2A7,7 0 0,0 5,9C5,14.25 12,22 12,22C12,22 19,14.25 19,9A7,7 0 0,0 12,2Z","store":"M5.06 3C4.63 3 4.22 3.14 3.84 3.42C3.46 3.7 3.24 4.06 3.14 4.5L2.11 8.91C1.86 10 2.06 10.92 2.69 11.73C2.81 11.85 2.93 11.97 3.04 12.07C3.63 12.64 4.28 13 5.22 13C6.16 13 6.91 12.59 7.47 12.05C8.1 12.67 8.86 13 9.8 13C10.64 13 11.44 12.63 12 12.07C12.68 12.7 13.45 13 14.3 13C15.17 13 15.91 12.67 16.54 12.05C17.11 12.62 17.86 13 18.81 13C19.76 13 20.43 12.65 21 12.06C21.09 11.97 21.18 11.87 21.28 11.77C21.94 10.95 22.14 10 21.89 8.91L20.86 4.5C20.73 4.06 20.5 3.7 20.13 3.42C19.77 3.14 19.38 3 18.94 3M18.89 4.97L19.97 9.38C20.06 9.81 19.97 10.2 19.69 10.55C19.44 10.86 19.13 11 18.75 11C18.44 11 18.17 10.9 17.95 10.66C17.73 10.43 17.61 10.16 17.58 9.84L16.97 5M5.06 5H7.03L6.42 9.84C6.3 10.63 5.91 11 5.25 11C4.84 11 4.53 10.86 4.31 10.55C4.03 10.2 3.94 9.81 4.03 9.38M9.05 5H11V9.7C11 10.05 10.89 10.35 10.64 10.62C10.39 10.88 10.08 11 9.7 11C9.36 11 9.07 10.88 8.84 10.59C8.61 10.3 8.5 10 8.5 9.66V9.5M13 5H14.95L15.5 9.5C15.58 9.92 15.5 10.27 15.21 10.57C14.95 10.87 14.61 11 14.2 11C13.89 11 13.61 10.88 13.36 10.62C13.11 10.35 13 10.05 13 9.7M3 14.03V19C3 20.11 3.89 21 5 21C9.67 21 14.33 21 19 21C20.1 21 21 20.11 21 19V14.05C20.45 14.63 19.75 14.96 19 15C18 15.03 17.25 14.74 16.54 14.05C15.94 14.65 15.14 15 14.3 15C13.4 15 12.6 14.64 12 14.07C11.43 14.64 10.65 15 9.78 15C8.87 15 8.07 14.65 7.47 14.05C6.89 14.64 6.1 15 5.23 15C4.33 15 3.66 14.65 3 14.03Z"};
const COLORS = { restaurant: '#111A21', store: '#076C3C', rider: '#076C3C', home: '#0A8A48', pickup: '#076C3C', drop: '#E8472F', me: '#3B8CF5' };
const params = new URLSearchParams(location.search);
const send = (m) => { const s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (parent !== window) parent.postMessage(s, '*'); };

const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([12.9716, 77.5946], 13);
map.attributionControl.setPrefix(false);
const cfg = document.body.dataset;
const HI = {
  'Map is not available right now': 'मैप अभी उपलब्ध नहीं है', 'Loading…': 'लोड हो रहा है…',
  'Order confirmed': 'ऑर्डर कन्फ़र्म हुआ', 'Your food is being prepared': 'खाना बन रहा है', 'The rider is collecting your food': 'राइडर खाना ले रहा है', 'Out for delivery': 'डिलीवरी पर',
  'Arrives in {time} mins': '{time} मिनट में पहुँचेगा', 'Delivery partner': 'राइडर',
  'This tracking link is not valid': 'यह ट्रैकिंग लिंक सही नहीं है', 'This order is closed, so the tracking link has ended': 'यह ऑर्डर बंद हो चुका है, इसलिए ट्रैकिंग लिंक खत्म हो गया है',
  'Something went wrong. Trying again…': 'कुछ गड़बड़ हुई। फिर कोशिश हो रही है…', 'No internet connection. Trying again…': 'इंटरनेट नहीं है। फिर कोशिश हो रही है…',
};
const t = (s) => ((cfg.lang || params.get('lang')) === 'hi' && HI[s]) || s;
for (const e of document.querySelectorAll('.offline, #info')) e.textContent = t(e.textContent);
L.tileLayer(cfg.tiles, { attribution: cfg.credit, maxZoom: 19, className: params.get('grey') === '0' ? '' : 'grey' })
  .on('tileerror', () => { document.body.classList.add('no-tiles'); }).on('tileload', () => { document.body.classList.remove('no-tiles'); }).addTo(map);

const escape = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (path, size, color) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path fill="${color}" d="${path}"/></svg>`;
function icon(m) {
  const color = COLORS[m.kind] || COLORS.pickup;
  if (m.kind === 'me') return L.divIcon({ className: '', iconSize: [92, 92], iconAnchor: [46, 46], html: `<div class="halo"><div>${svg(ICONS.pin, 40, color)}</div></div>` });
  if (m.kind === 'pickup' || m.kind === 'drop') return L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 42], html: svg(ICONS.pin, 44, color) });
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19], html: `<div class="dot ${m.kind}" style="background:${m.kind === 'rider' ? '#fff' : color}">${svg(ICONS[m.kind] || ICONS.store, 21, m.kind === 'rider' ? color : '#fff')}</div>${m.label ? `<div class="label">${escape(m.label)}</div>` : ''}` });
}

let markers = {}, line = null, state = {}, moved = false;
map.on('dragstart zoomstart', (e) => { if (e.type === 'dragstart') moved = true; });
function fit() {
  const pts = (state.markers || []).map((m) => [m.lat, m.lng]), names = (state.markers || []).some((m) => m.label), side = names ? 72 : 34;
  if (state.pick) return;
  if (pts.length === 1) map.setView(pts[0], 15);
  // Room for the names under the pins, and for the card at the bottom of the tracking page.
  else if (pts.length) map.fitBounds([...pts, ...(state.route || [])], { paddingTopLeft: [side, 34], paddingBottomRight: [side, cfg.track ? 190 : names ? 48 : 34], maxZoom: 17 });
}
/** Receives {markers:[{id,kind,lat,lng,label}], route:[[lat,lng]], dashed, pick:{lat,lng}, recentre} */
window.setMap = (next) => {
  state = next;
  // On the rider's screens a card covers the lower edge of the map. The map credit must stay visible.
  document.body.classList.toggle('covered', (next.markers || []).some((m) => m.kind === 'me'));
  const seen = {};
  for (const m of next.markers || []) {
    seen[m.id] = true;
    const html = icon(m);
    if (markers[m.id]) markers[m.id].setLatLng([m.lat, m.lng]).setIcon(html);
    else markers[m.id] = L.marker([m.lat, m.lng], { icon: html, interactive: false, zIndexOffset: m.kind === 'rider' || m.kind === 'me' ? 500 : 0 }).addTo(map);
  }
  for (const id of Object.keys(markers)) if (!seen[id]) { markers[id].remove(); delete markers[id]; }
  if (line) { line.remove(); line = null; }
  if ((next.route || []).length > 1) line = L.polyline(next.route, { color: '#0A8A48', weight: 5, opacity: 0.95, dashArray: next.dashed ? '2 10' : null, lineCap: 'round' }).addTo(map);
  if (next.pick) { document.body.classList.add('pick'); if (!moved || next.recentre) { map.setView([next.pick.lat, next.pick.lng], 16, { animate: false }); moved = true; } }
  else if (!moved || next.recentre) { moved = false; fit(); }
};
map.on('moveend', () => { if (state.pick) { const c = map.getCenter(); send({ type: 'pick', lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }); } });
addEventListener('message', (e) => { try { const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (m && m.burpslyMap) window.setMap(m.burpslyMap); } catch (_) { /* not for us */ } });
addEventListener('resize', () => { map.invalidateSize(); if (!moved) fit(); });
send({ type: 'ready' });

// Public tracking page: /track/<token>
if (cfg.track) {
  const ST = { confirmed: 'Order confirmed', preparing: 'Your food is being prepared', on_the_way: 'The rider is collecting your food', out_for_delivery: 'Out for delivery' };
  const load = () => { fetch(`/api/track/${cfg.track}`).then((r) => r.json().catch(() => null).then((o) => show(r, o)), () => show(null, null)); };
  const show = (r, o) => {
    const box = document.getElementById('info');
    if (r && r.status === 404 && o) { box.textContent = t(o.error); return; } // the link is wrong or has ended
    setTimeout(load, 8000);
    if (!r || !r.ok || !o) { box.textContent = t(r ? 'Something went wrong. Trying again…' : 'No internet connection. Trying again…'); return; }
    box.innerHTML = `<b>${t(ST[o.status])}</b>${o.eta ? `<span>${t('Arrives in {time} mins').replace('{time}', `${o.eta.min}-${o.eta.max}`)}</span>` : ''}${o.rider ? `<span>${t('Delivery partner')}: ${escape(o.rider.name)}</span>` : ''}<span>${o.parts.map((p) => escape(p.restaurant.name)).join(', ')}</span>`;
    const ms = o.parts.map((p) => ({ id: 'r' + p.id, kind: 'restaurant', lat: p.restaurant.lat, lng: p.restaurant.lng, label: p.restaurant.name }));
    ms.push({ id: 'home', kind: 'home', lat: o.address.lat, lng: o.address.lng });
    if (o.rider && o.rider.lat != null) ms.push({ id: 'rider', kind: 'rider', lat: o.rider.lat, lng: o.rider.lng });
    window.setMap({ markers: ms });
  };
  load();
}
