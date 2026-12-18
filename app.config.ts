import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'AmountTracker',
  slug: 'amount-tracker',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/amounttracker-icon.png',
  scheme: 'amounttracker',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.john.amounttracker',
    supportsTablet: true,
  },
  android: {
    package: 'com.john.amounttracker',
    versionCode: 9,
    adaptiveIcon: {
      backgroundColor: '#EAF7F0',
      foregroundImage: './assets/images/amounttracker-icon.png',
    },
    // The standard Router Stack handles Back through React Native's dispatcher.
    // Predictive back bypasses it on some Android versions and can exit the app.
    // This native setting takes effect only after rebuilding and installing the APK.
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'static',
    favicon: './assets/images/amounttracker-icon.png',
  },
  plugins: [
    'expo-background-task',
    ['expo-local-authentication', { faceIDPermission: 'Allow AmountTracker to unlock using Face ID.' }],
    'expo-router',
    'expo-sqlite',
    'expo-document-picker',
    '@react-native-community/datetimepicker',
    [
      'expo-notifications',
      {
        icon: './assets/images/android-icon-monochrome.png',
        color: '#14804A',
        defaultChannel: 'daily-expense-reminders',
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F5F6F8',
        image: './assets/images/amounttracker-icon.png',
        imageWidth: 128,
        dark: {
          backgroundColor: '#10151B',
          image: './assets/images/amounttracker-icon.png',
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});
