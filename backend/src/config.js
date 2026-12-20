const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const isPlaceholder = (value) => {
  if (!value) return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith('your-google-') ||
    trimmed.startsWith('replace-with-') ||
    trimmed.startsWith('your-aws-')
  );
};

// Keep a stable ephemeral secret per process only for local dev when SESSION_SECRET is unset
const fallbackDevSecret = crypto.randomBytes(32).toString('hex');

const awsAccessKeyId = isPlaceholder(process.env.AWS_ACCESS_KEY_ID)
  ? ''
  : process.env.AWS_ACCESS_KEY_ID.trim();
const awsSecretAccessKey = isPlaceholder(process.env.AWS_SECRET_ACCESS_KEY)
  ? ''
  : process.env.AWS_SECRET_ACCESS_KEY.trim();
const awsRegion = isPlaceholder(process.env.AWS_REGION) ? '' : process.env.AWS_REGION.trim();

const config = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, ''),
  googleClientId: isPlaceholder(process.env.GOOGLE_CLIENT_ID)
    ? ''
    : process.env.GOOGLE_CLIENT_ID.trim(),
  googleClientSecret: isPlaceholder(process.env.GOOGLE_CLIENT_SECRET)
    ? ''
    : process.env.GOOGLE_CLIENT_SECRET.trim(),
  googleRedirectUri:
    (process.env.GOOGLE_REDIRECT_URI || 'http://localhost:4000/api/auth/google/callback').trim(),
  sessionSecret: isPlaceholder(process.env.SESSION_SECRET)
    ? fallbackDevSecret
    : process.env.SESSION_SECRET.trim(),
  sessionCookieName: 'jeevansetu_session',
  oauthStateCookieName: 'jeevansetu_oauth_state',
  aws: {
    enabled: Boolean(awsAccessKeyId && awsSecretAccessKey && awsRegion),
    region: awsRegion || 'ap-south-1',
    accessKeyId: awsAccessKeyId,
    secretAccessKey: awsSecretAccessKey,
    hospitalsTable: (process.env.DYNAMODB_HOSPITALS_TABLE || 'Hospitals').trim(),
    lodgesTable: (process.env.DYNAMODB_LODGES_TABLE || 'NearbyLodges').trim(),
    bedHoldsTable: (process.env.DYNAMODB_BED_HOLDS_TABLE || 'BedHolds').trim(),
    usersTable: (process.env.DYNAMODB_USERS_TABLE || 'Users').trim(),
  },
};

module.exports = config;
