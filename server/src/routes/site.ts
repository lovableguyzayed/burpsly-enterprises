import { createRequire } from 'node:module';
import path from 'node:path';
import express, { Router, type Request } from 'express';
import { privacy, terms } from '../../../packages/mobile/src/legal.ts';
import { config } from '../config.ts';
import { many, one } from '../db/pool.ts';
import { onlineEnabled } from '../services/payments.ts';

/** Public website: home page, terms and privacy, in English and Hindi (?lang=hi). */
export const site = Router();
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (s: string) => (/^https?:\/\//.test(s) ? esc(s) : '');

const en = {
  title: 'Burpsly: food from several restaurants in one order', about: 'Order from several restaurants near you at once. One rider brings everything together.',
  nav: ['How it works', 'Restaurants', 'Riders', 'Contact'], order: 'Order food', other: 'हिंदी',
  h1: ['Two kitchens.', 'One order.'], lead: 'Pick dishes from several restaurants near you. One rider collects them all and brings them to your door together.',
  app: 'Get the Android app', web: 'Opens in your browser. You need an Indian mobile number.',
  howT: 'How one order travels', how: [
    ['Fill one cart', 'Add dishes from any open restaurants that deliver to you. All fees are shown before you order.'],
    ['Each kitchen cooks', 'Every restaurant accepts its own part. If one has to decline, the rest of your order goes on.'],
    ['One rider collects', 'The rider shows a pickup code at each restaurant, so the right bag goes to the right person.'],
    ['You confirm at the door', 'Follow the rider on the map. Give your delivery code when the food is in your hands.'],
  ],
  ticket: 'Example order', fee: 'Delivery fee', free: 'FREE', pack: 'Packaging fee', pay: 'To pay', together: 'Delivered together by one rider',
  nowT: 'On Burpsly now', nowP: 'Open the app to see who delivers to your address.', veg: 'Pure veg', sample: 'These are sample restaurants for testing.',
  goodT: 'Good to know', good: [
    ['Payment', 'Cash on Delivery.', 'Cash on Delivery, UPI, cards and wallets.'], ['Cancelling', 'You can cancel until the rider collects your food.'],
    ['Language', 'The apps work in English and Hindi.'], ['GreenPoints', 'Rate a delivered order to earn points, and turn points into coupons.'],
  ],
  restT: 'For restaurants', restP: 'Your orders, menu and money in one app.', rest: ['Accept or decline each order and set when it will be ready', 'Change prices, photos and dishes yourself', 'Create your own offers', 'See every order, fee and payout'],
  restJoin: 'Join as a restaurant', restOpen: 'Open the partner app',
  rideT: 'For riders', rideP: 'You see the distance and what you earn before you accept.', ride: ['Go online and offline when you like', 'Directions to every stop', 'Earnings, cash and withdrawals in one wallet'],
  rideJoin: 'Join as a rider', rideOpen: 'Open the rider app',
  conT: 'Write to us', conP: 'Leave your number and we will call you back. Accounts for restaurants and riders are opened by our team.',
  topic: 'What is it about?', topics: ['A question', 'Join as a restaurant', 'Join as a rider', 'Help with login'], phone: 'Mobile number', msg: 'Your message', send: 'Send message', call: 'Or call',
  badPhone: 'Please enter a 10 digit Indian mobile number', badMsg: 'Please write a message', sent: 'Message sent. We will call you on this number.', offline: 'The message was not sent. Please check your internet and try again.',
  terms: 'Terms & Conditions', privacy: 'Privacy Policy', admin: 'Admin login', home: 'Home', langNote: '',
};
const hi: typeof en = {
  title: 'Burpsly: कई रेस्टोरेंट का खाना, एक ही ऑर्डर में', about: 'आस-पास के कई रेस्टोरेंट से एक साथ ऑर्डर करें। एक ही राइडर सब कुछ साथ लाता है।',
  nav: ['कैसे काम करता है', 'रेस्टोरेंट', 'राइडर', 'संपर्क'], order: 'खाना ऑर्डर करें', other: 'English',
  h1: ['दो रसोई।', 'एक ऑर्डर।'], lead: 'आस-पास के कई रेस्टोरेंट से अपनी पसंद चुनें। एक ही राइडर सब कुछ लेकर आपके दरवाज़े तक साथ पहुँचाता है।',
  app: 'Android ऐप लें', web: 'आपके ब्राउज़र में खुलता है। भारतीय मोबाइल नंबर ज़रूरी है।',
  howT: 'एक ऑर्डर का सफ़र', how: [
    ['एक ही कार्ट भरें', 'आपके पते पर डिलीवर करने वाले किसी भी खुले रेस्टोरेंट से खाना जोड़ें। सारे शुल्क ऑर्डर से पहले दिखते हैं।'],
    ['हर रसोई अपना खाना बनाती है', 'हर रेस्टोरेंट अपना हिस्सा स्वीकार करता है। कोई एक मना करे, तो बाकी ऑर्डर चलता रहता है।'],
    ['एक राइडर सब लेता है', 'राइडर हर रेस्टोरेंट पर पिकअप कोड दिखाता है, ताकि सही बैग सही व्यक्ति को मिले।'],
    ['दरवाज़े पर आप पुष्टि करें', 'राइडर को मैप पर देखें। खाना हाथ में आने पर ही डिलीवरी कोड दें।'],
  ],
  ticket: 'ऑर्डर का उदाहरण', fee: 'डिलीवरी शुल्क', free: 'मुफ़्त', pack: 'पैकेजिंग शुल्क', pay: 'कुल भुगतान', together: 'एक राइडर सब साथ लाता है',
  nowT: 'अभी Burpsly पर', nowP: 'आपके पते पर कौन डिलीवर करता है, यह ऐप में देखें।', veg: 'शुद्ध शाकाहारी', sample: 'ये जाँच के लिए नमूना रेस्टोरेंट हैं।',
  goodT: 'काम की बातें', good: [
    ['भुगतान', 'कैश ऑन डिलीवरी।', 'कैश ऑन डिलीवरी, UPI, कार्ड और वॉलेट।'], ['ऑर्डर रद्द करना', 'राइडर के खाना लेने तक आप ऑर्डर रद्द कर सकते हैं।'],
    ['भाषा', 'ऐप हिंदी और अंग्रेज़ी में चलते हैं।'], ['GreenPoints', 'मिले हुए ऑर्डर को रेटिंग देकर पॉइंट पाएँ और उन्हें कूपन में बदलें।'],
  ],
  restT: 'रेस्टोरेंट के लिए', restP: 'ऑर्डर, मेनू और कमाई, सब एक ऐप में।', rest: ['हर ऑर्डर स्वीकार या मना करें और तैयार होने का समय बताएँ', 'दाम, फ़ोटो और डिश खुद बदलें', 'अपने ऑफ़र बनाएँ', 'हर ऑर्डर, शुल्क और भुगतान देखें'],
  restJoin: 'रेस्टोरेंट जोड़ें', restOpen: 'पार्टनर ऐप खोलें',
  rideT: 'राइडर के लिए', rideP: 'स्वीकार करने से पहले दूरी और कमाई दिखती है।', ride: ['जब चाहें ऑनलाइन या ऑफ़लाइन हों', 'हर जगह का रास्ता', 'कमाई, कैश और निकासी एक ही वॉलेट में'],
  rideJoin: 'राइडर बनें', rideOpen: 'राइडर ऐप खोलें',
  conT: 'हमें लिखें', conP: 'अपना नंबर छोड़ें, हम आपको कॉल करेंगे। रेस्टोरेंट और राइडर के खाते हमारी टीम खोलती है।',
  topic: 'किस बारे में?', topics: ['एक सवाल', 'रेस्टोरेंट जोड़ना है', 'राइडर बनना है', 'लॉगिन में मदद'], phone: 'मोबाइल नंबर', msg: 'आपका संदेश', send: 'संदेश भेजें', call: 'या कॉल करें',
  badPhone: 'कृपया 10 अंकों का भारतीय मोबाइल नंबर डालें', badMsg: 'कृपया संदेश लिखें', sent: 'संदेश भेज दिया गया। हम इसी नंबर पर कॉल करेंगे।', offline: 'संदेश नहीं गया। कृपया इंटरनेट देखें और फिर कोशिश करें।',
  terms: 'नियम और शर्तें', privacy: 'गोपनीयता नीति', admin: 'एडमिन लॉगिन', home: 'होम', langNote: 'यह पाठ अभी केवल अंग्रेज़ी में है।',
};
const TOPICS = [['Question', 'customer'], ['Join as a restaurant', 'owner'], ['Join as a rider', 'rider'], ['Help with login', 'customer']];
const pick = (req: Request) => (req.query.lang === 'hi' ? hi : en);

const page = (req: Request, title: string, body: string) => {
  const t = pick(req), q = t === hi ? '?lang=hi' : '', other = t === hi ? req.path : `${req.path}?lang=hi`, at = ['how', 'restaurants', 'riders', 'contact'];
  return `<!doctype html><html lang="${t === hi ? 'hi' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(t.about)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(t.about)}"><meta property="og:image" content="${esc(config.publicUrl)}/public/site/logo.png"><meta name="theme-color" content="#034E32"><link rel="icon" href="/public/site/favicon.png"><link rel="stylesheet" href="/public/site/site.css"></head><body>
<header><div class="wrap bar"><a class="brand" href="/${q}"><img src="/public/site/logo.png" width="52" height="53" alt="Burpsly"></a><nav>${t.nav.map((n, i) => `<a href="/${q}#${at[i]}">${esc(n)}</a>`).join('')}</nav><a class="lang" href="${esc(other)}" lang="${t === hi ? 'en' : 'hi'}">${esc(t.other)}</a><a class="btn small" href="/app/customer/">${esc(t.order)}</a></div></header>
<main>${body}</main>
<footer><div class="wrap foot"><span>© ${new Date().getFullYear()} Burpsly</span><a href="/terms${q}">${esc(t.terms)}</a><a href="/privacy${q}">${esc(t.privacy)}</a><a href="/admin/">${esc(t.admin)}</a></div></footer><script src="/public/site/site.js" defer></script></body></html>`;
};

site.get('/', async (req, res) => {
  const t = pick(req);
  const shops = await many(`select name, logo, cuisines, city, pure_veg from restaurants where approved order by is_open desc, id limit 6`);
  const sample = await one(`select 1 from settings where key = 'sample_data' and value = 'true'`);
  const list = (a: string[]) => `<ul class="ticks">${a.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`;
  const get = (url: string) => (link(url) ? `<a class="btn line" href="${link(url)}">${esc(t.app)}</a>` : '');
  const row = (a: string, b: string, c = '') => `<div class="r ${c}"><span>${a}</span><span>${b}</span></div>`;
  res.type('html').send(page(req, t.title, `
<section class="hero"><div class="wrap split"><div><h1>${t.h1.map((s) => `<span>${esc(s)}</span>`).join(' ')}</h1><p class="lead">${esc(t.lead)}</p><div class="acts"><a class="btn" href="/app/customer/">${esc(t.order)}</a>${get(config.downloads.customer)}</div><p class="note">${esc(t.web)}</p></div><img class="art" src="/public/site/rider.webp" width="796" height="510" alt=""></div></section>
<section id="how" class="deep"><div class="wrap split"><div><h2>${esc(t.howT)}</h2><ol>${t.how.map(([h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('')}</ol></div>
<aside class="ticket"><h3>${esc(t.ticket)}</h3><b>Spice Hub Restaurant</b>${row('Cheese Burger', '₹150')}${row('Paneer Tikka Pizza', '₹190')}<b>Pizza Palace</b>${row('Pasta Alfredo', '₹160')}${row('Garlic Bread', '₹80')}<hr>${row(esc(t.fee), `<s>₹80</s> ${esc(t.free)}`)}${row(esc(t.pack), '₹20')}${row(esc(t.pay), '₹600', 'sum')}<p>${esc(t.together)}</p></aside></div></section>
${shops.length ? `<section><div class="wrap"><h2>${esc(t.nowT)}</h2><p class="sub">${esc(sample ? t.sample : t.nowP)}</p><div class="shops">${shops.map((s) => `<a href="/app/customer/">${s.logo ? `<img src="${esc(s.logo)}" width="56" height="56" alt="" loading="lazy">` : `<i>${esc(s.name[0])}</i>`}<span><b>${esc(s.name)}</b><small>${esc(s.cuisines.join(', '))}</small><small>${esc(s.city)}${s.pure_veg ? ` • ${esc(t.veg)}` : ''}</small></span></a>`).join('')}</div></div></section>` : ''}
<section id="restaurants" class="soft"><div class="wrap split flip"><img class="art" src="/public/site/shop.webp" width="768" height="492" alt="" loading="lazy"><div><h2>${esc(t.restT)}</h2><p class="lead">${esc(t.restP)}</p>${list(t.rest)}<div class="acts"><a class="btn" href="#contact" data-topic="1">${esc(t.restJoin)}</a><a class="btn line" href="/app/restaurant/">${esc(t.restOpen)}</a>${get(config.downloads.restaurant)}</div></div></div></section>
<section id="riders"><div class="wrap split"><div><h2>${esc(t.rideT)}</h2><p class="lead">${esc(t.rideP)}</p>${list(t.ride)}<div class="acts"><a class="btn" href="#contact" data-topic="2">${esc(t.rideJoin)}</a><a class="btn line" href="/app/rider/">${esc(t.rideOpen)}</a>${get(config.downloads.rider)}</div></div><img class="art" src="/public/site/rider2.webp" width="853" height="610" alt="" loading="lazy"></div></section>
<section class="soft"><div class="wrap"><h2>${esc(t.goodT)}</h2><dl>${t.good.map(([h, p, online]) => `<div><dt>${esc(h)}</dt><dd>${esc(online && onlineEnabled() ? online : p)}</dd></div>`).join('')}</dl></div></section>
<section id="contact"><div class="wrap split top"><div><h2>${esc(t.conT)}</h2><p class="lead">${esc(t.conP)}</p>${config.supportPhone ? `<p>${esc(t.call)} <a href="tel:${esc(config.supportPhone)}">${esc(config.supportPhone)}</a></p>` : ''}</div>
<form id="form" novalidate data-phone="${esc(t.badPhone)}" data-msg="${esc(t.badMsg)}" data-sent="${esc(t.sent)}" data-offline="${esc(t.offline)}"><label>${esc(t.topic)}<select name="topic">${TOPICS.map(([v, r], i) => `<option value="${v}" data-role="${r}">${esc(t.topics[i])}</option>`).join('')}</select></label><label>${esc(t.phone)}<input name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="16"><em></em></label><label>${esc(t.msg)}<textarea name="body" rows="4" maxlength="1000"></textarea><em></em></label><button class="btn">${esc(t.send)}</button><p id="result" role="status"></p></form></div></section>`));
});

const legal = (at: string, key: 'terms' | 'privacy', text: string[][]) => site.get(at, (req, res) => {
  const t = pick(req);
  res.type('html').send(page(req, `${t[key]} | Burpsly`, `<section><div class="wrap text"><h1>${esc(t[key])}</h1>${t.langNote ? `<p>${esc(t.langNote)}</p>` : ''}<div lang="en">${text.map(([h, p]) => `<h2>${esc(h)}</h2><p>${esc(p)}</p>`).join('')}</div></div></section>`));
});
legal('/terms', 'terms', terms); legal('/privacy', 'privacy', privacy);

const fonts = createRequire(import.meta.url);
for (const [name, pack, file] of [['inter-400', 'inter', '400Regular/Inter_400Regular'], ['inter-600', 'inter', '600SemiBold/Inter_600SemiBold'], ['inter-700', 'inter', '700Bold/Inter_700Bold'], ['hindi-400', 'noto-sans-devanagari', '400Regular/NotoSansDevanagari_400Regular'], ['hindi-700', 'noto-sans-devanagari', '700Bold/NotoSansDevanagari_700Bold']])
  site.use(`/fonts/${name}.ttf`, express.static(path.join(path.dirname(fonts.resolve(`@expo-google-fonts/${pack}/package.json`)), `${file}.ttf`), { maxAge: '30d' }));
