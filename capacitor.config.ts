import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ketavli.app',
  appName: 'Ketav-Li',
  webDir: 'dist',
  backgroundColor: '#06271B',
  server: {
    // Use https scheme inside WKWebView so IndexedDB, WebCrypto, Audio, and Firebase APIs work reliably
    iosScheme: 'https',
    hostname: 'app.ketavli.local',
    allowNavigation: [
      '*.firebaseapp.com',
      '*.googleapis.com',
      '*.google.com',
      'accounts.google.com',
      'gen-lang-client-0853485410.web.app',
    ],
  },
  ios: {
    // Let Ketav-Li's own env(safe-area-inset-*) rules handle status bar & home indicator cleanly
    contentInset: 'never',
    // Disable long-press link preview callouts over canvas & handwriting strokes
    allowsLinkPreview: false,
    // Keep outer WKWebView scroll locked so internal A4 notebook scrolling & Apple Pencil never fight
    scrollEnabled: false,
    // Request full desktop/iPad layout class on iPadOS
    preferredContentMode: 'desktop',
    backgroundColor: '#06271B',
  },
};

export default config;
