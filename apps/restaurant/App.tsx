import { createApp, createTabs } from '@burpsly/mobile';
import { Login, VerifyOtp } from './src/auth';
import { Analysis, EarningsTab, Payouts, Transactions } from './src/earnings';
import { HomeTab, Insights } from './src/home';
import { Categories, ItemForm, MenuTab, SelectCategory } from './src/menu';
import { Charges, Delivery, Hours, MoreTab, Offers, OutletAddress, OutletProfile, Reviews, Tax } from './src/more';
import { Order, OrdersTab, Report } from './src/orders';
import { openOwnerLink, TABS, Watch } from './src/parts';

const pages = { Home: HomeTab, Orders: OrdersTab, Menu: MenuTab, Earnings: EarningsTab, More: MoreTab };
const Tabs = createTabs(TABS.map((d) => ({ ...d, component: pages[d.name as keyof typeof pages] })), true);

export default createApp({
  id: 'restaurant', role: 'owner', logo: require('./assets/splash-logo.png'), splashBg: '#034A2F', home: 'Tabs', login: 'Login', onLink: openOwnerLink, Watch,
  screens: { Tabs, Login, VerifyOtp, Order, Report, Insights, SelectCategory, Categories, ItemForm, Analysis, Transactions, Payouts, OutletProfile, Hours, Delivery, OutletAddress, Tax, Charges, Reviews, Offers },
});
