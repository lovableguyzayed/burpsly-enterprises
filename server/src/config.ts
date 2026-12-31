const e = process.env;
const list = (v: string | undefined) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  production: e.NODE_ENV === 'production',
  /** Trial server with sample data and fixed login codes. Never use it with real customers. */
  demo: e.DEMO_MODE === 'true',
  port: Number(e.PORT || 4000),
  databaseUrl: e.DATABASE_URL || 'postgres://burpsly:burpsly@localhost:5432/burpsly',
  publicUrl: (e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || `http://localhost:${e.PORT || 4000}`).replace(/\/$/, ''),
  webOrigins: list(e.WEB_ORIGINS),
  trustProxy: Number(e.TRUST_PROXY || 0),
  /** Login codes one internet address may ask for in an hour without using them. */
  otpPerAddress: Number(e.OTP_PER_ADDRESS || 60),
  uploadDir: e.UPLOAD_DIR || new URL('../uploads', import.meta.url).pathname,
  sms: { provider: e.SMS_PROVIDER || 'log', msg91Key: e.MSG91_AUTH_KEY, msg91Template: e.MSG91_TEMPLATE_ID, twilioSid: e.TWILIO_ACCOUNT_SID, twilioToken: e.TWILIO_AUTH_TOKEN, twilioFrom: e.TWILIO_FROM },
  whatsapp: { token: e.WHATSAPP_TOKEN, phoneId: e.WHATSAPP_PHONE_ID, template: e.WHATSAPP_TEMPLATE || 'login_otp' },
  google: { id: e.GOOGLE_CLIENT_ID, secret: e.GOOGLE_CLIENT_SECRET },
  razorpay: { id: e.RAZORPAY_KEY_ID, secret: e.RAZORPAY_KEY_SECRET, webhookSecret: e.RAZORPAY_WEBHOOK_SECRET, api: e.RAZORPAY_API_URL || 'https://api.razorpay.com/v1' },
  smtp: { url: e.RESET_WEBHOOK_URL },
  routingUrl: e.ROUTING_URL || '',
  mapTiles: e.MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  mapCredit: e.MAP_CREDIT || '&copy; OpenStreetMap contributors',
  /** Where people download the Android apps, for example the Google Play pages. Empty: the website shows only the web versions. */
  downloads: { customer: e.CUSTOMER_APP_URL || '', restaurant: e.RESTAURANT_APP_URL || '', rider: e.RIDER_APP_URL || '' },
  supportPhone: e.SUPPORT_PHONE || '',
};

if (config.demo) console.warn('WARNING: DEMO_MODE is on. Everyone can log in with the fixed codes. Use it only with sample data.');
else if (config.production && config.sms.provider === 'log') {
  console.warn('WARNING: SMS_PROVIDER is "log". Nobody will receive login codes.');
}
