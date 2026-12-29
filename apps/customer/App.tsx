import { color, createApp, createTabs } from '@burpsly/mobile';
import { Login, VerifyOtp } from './src/auth';
import { Cart, Checkout, PayWait } from './src/cart';
import { Browse, HomeTab, OffersTab, SearchTab } from './src/home';
import { OrderDetails, OrderPlaced, OrdersTab, Rate, Thanks, Track } from './src/orders';
import { openCustomerLink, TABS } from './src/parts';
import { AddressForm, Addresses, Favorites, Invite, PaymentMethods, Points, ProfileTab, RecentSearches } from './src/profile';
import { Item, Restaurant } from './src/restaurant';

const pages = { Home: HomeTab, Search: SearchTab, Orders: OrdersTab, Offers: OffersTab, Profile: ProfileTab };
const Tabs = createTabs(TABS.map((d) => ({ ...d, component: pages[d.name as keyof typeof pages] })));

export default createApp({
  id: 'customer', role: 'customer', logo: require('./assets/splash-logo.png'), splashBg: color.splash, segments: true, home: 'Tabs', login: 'Login', onLink: openCustomerLink,
  screens: { Tabs, Login, VerifyOtp, Browse, Restaurant, Item, Cart, Checkout, PayWait, OrderPlaced, Track, OrderDetails, Rate, Thanks, Addresses, AddressForm, PaymentMethods, Favorites, RecentSearches, Points, Invite },
});
