// EXPO_PUBLIC_API_URL is baked into the app. When it is empty the app asks for the server address on first start.
const apiUrl = process.env.EXPO_PUBLIC_API_URL || '';
module.exports = {
  expo: {
    name: 'Burpsly Rider',
    slug: 'burpsly-rider',
    scheme: 'burpsly-rider',
    version: '1.0.1',
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    platforms: ['android', 'ios', 'web'],
    android: {
      package: 'com.burpsly.rider',
      versionCode: 2,
      adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#177940' },
      blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
    },
    ios: { bundleIdentifier: 'com.burpsly.rider' },
    web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
    // Sites are served by the API server under /app/rider
    experiments: { baseUrl: process.env.WEB_BASE_URL || '' },
    plugins: [
      'expo-font', 'expo-secure-store', 'expo-web-browser',
      ['expo-splash-screen', { image: './assets/splash-logo.png', imageWidth: 230, backgroundColor: '#167940' }],
      ['expo-image-picker', { photosPermission: 'Choose a photo to upload.', cameraPermission: 'Take a photo to upload.', microphonePermission: false }],
      ['expo-location', { locationWhenInUsePermission: 'Your location is used to deliver the order.' }],
      // Plain http is allowed only when the build is not tied to an https server (local testing).
      ['expo-build-properties', { android: { usesCleartextTraffic: !apiUrl.startsWith('https://') } }],
    ],
  },
};
