import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shiguang.workbench',
  appName: '拾光工作台',
  webDir: 'dist',
  server: {
    // Use http scheme inside Android WebView so connecting to self-hosted HTTP servers (e.g. http://123.56.158.86:3000)
    // works without mixed-content blocking, while all UI assets still load 100% locally offline from the APK.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#f3f1ec',
  },
};

export default config;
