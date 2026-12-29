// EXPO_PUBLIC_API_URL is baked into the app. When it is empty the app asks for the server address on first start.
const apiUrl = process.env.EXPO_PUBLIC_API_URL || '';
module.exports = {
  expo: {
    name: 'Burpsly Partner',
    slug: 'burpsly-restaurant',
    scheme: 'burpsly-restaurant',
    version: '1.0.2',
    // Updates over the air come from the API server. Raise this number whenever a package with Android/iOS code
    // is added, removed or upgraded: phones then need a new APK and ignore updates made for another number.
    runtimeVersion: '1',
    updates: { enabled: Boolean(apiUrl), url: `${apiUrl || 'https://updates.invalid'}/updates/restaurant/manifest`, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    platforms: ['android', 'ios', 'web'],
    android: {
      package: 'com.burpsly.restaurant',
      versionCode: 3,
      adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#07603D' },
      blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
    },
    ios: { bundleIdentifier: 'com.burpsly.restaurant' },
    web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
    // Sites are served by the API server under /app/restaurant
    experiments: { baseUrl: process.env.WEB_BASE_URL || '' },
    plugins: [
      'expo-font', 'expo-secure-store', 'expo-web-browser',
      ['expo-splash-screen', { image: './assets/start.png', imageWidth: 288, backgroundColor: '#034A2F' }],
      ['expo-image-picker', { photosPermission: 'Choose a photo to upload.', cameraPermission: 'Take a photo to upload.', microphonePermission: false }],
      ['expo-location', { locationWhenInUsePermission: 'Your location is used to deliver the order.' }],
      // Plain http is allowed only when the build is not tied to an https server (local testing).
      ['expo-build-properties', { android: { usesCleartextTraffic: !apiUrl.startsWith('https://') } }],
    ],
  },
};
