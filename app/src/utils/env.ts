/**
 * Runtime configuration. Only non-secret values belong here — every
 * EXPO_PUBLIC_* variable is inlined into the JavaScript bundle at build time.
 */
export const env = {
  /** The live PrepMithra backend (same server as the website). */
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? 'https://prepmithra.com',
  /** The app talks to the live backend unless EXPO_PUBLIC_USE_MOCK_API is exactly "true" (offline demo data). */
  useMockApi: process.env.EXPO_PUBLIC_USE_MOCK_API === 'true',
  /** The website, for pages the app opens in the browser (payments, legal pages). */
  webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? 'https://prepmithra.com',
};
