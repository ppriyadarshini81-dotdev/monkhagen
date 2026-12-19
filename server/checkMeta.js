require('dotenv').config({ quiet: true });

// Configuration presence only: no provider request, event, identity or secret.
const checks = {
  capiEnabled: process.env.META_CAPI_ENABLED === 'true',
  correctPixelId: process.env.META_PIXEL_ID === '2904268629955209',
  accessTokenConfigured: Boolean(process.env.META_CONVERSIONS_API_ACCESS_TOKEN?.trim()),
  trustedProxyConfigured: (process.env.META_PROXY_SECRET || '').length >= 32,
  testEventsMode: Boolean(process.env.META_CAPI_TEST_EVENT_CODE?.trim())
};
console.log(JSON.stringify(checks, null, 2));
if (!checks.capiEnabled || !checks.correctPixelId || !checks.accessTokenConfigured) process.exitCode = 1;
