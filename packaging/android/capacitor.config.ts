import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.jackbhai.swiftpos',
  appName: 'SwiftPOS Pro',
  // web/ = production dist ki COPY (scripts/prepare-web.sh banata hai).
  // Asli site ki dist isse kabhi nahi badalti — ye sirf packaged copy hai.
  webDir: 'web',
  backgroundColor: '#000000',
  android: {
    backgroundColor: '#000000',
  },
};

export default config;
