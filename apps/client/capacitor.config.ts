import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.styroboard.studio',
  appName: 'Styro Board Studio',
  webDir: 'dist',
  server: {
    // Skema http + cleartext mengizinkan fetch ke server PC LAN lokal (http://192.168.x.x:3001) sekaligus domain HTTPS.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
