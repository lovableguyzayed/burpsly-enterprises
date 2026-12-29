import { createApp, createTabs } from '@burpsly/mobile';
import { Documents, EarningsTab, OrdersTab, ProfileTab, Vehicle, WalletTab } from './src/account';
import { Login, VerifyOtp } from './src/auth';
import { HomeTab, Offer } from './src/home';
import { Job, OrderInfo } from './src/job';
import { openRiderLink, TABS, Watch } from './src/parts';

const pages = { Home: HomeTab, Earnings: EarningsTab, Orders: OrdersTab, Wallet: WalletTab, Profile: ProfileTab };
const Tabs = createTabs(TABS.map((d) => ({ ...d, component: pages[d.name as keyof typeof pages] })));

export default createApp({
  id: 'rider', role: 'rider', logo: require('./assets/splash-logo.png'), splashBg: '#167940', home: 'Tabs', login: 'Login', onLink: openRiderLink, Watch,
  screens: { Tabs, Login, VerifyOtp, Offer, Job, OrderInfo, Vehicle, Documents },
});
