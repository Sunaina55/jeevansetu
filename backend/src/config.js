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
const useDefaultAwsCredentials =
  process.env.AWS_USE_DEFAULT_CREDENTIALS === 'true' ||
  Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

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
  staffSessionCookieName: 'jeevansetu_staff_session',
  adminSessionCookieName: 'jeevansetu_admin_session',
  staffTokenExpiresIn: (process.env.STAFF_TOKEN_EXPIRES_IN || '8h').trim(),
  adminTokenExpiresIn: (process.env.ADMIN_TOKEN_EXPIRES_IN || '4h').trim(),
  staffSessionMaxAgeMs: 8 * 60 * 60 * 1000,
  adminSessionMaxAgeMs: 4 * 60 * 60 * 1000,
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@jeevansetu.org').trim().toLowerCase(),
  adminName: (process.env.ADMIN_NAME || 'JeevanSetu Platform Admin').trim(),
  staffAdminContactEmail: (
    process.env.STAFF_ADMIN_CONTACT_EMAIL || 'admin@jeevansetu.org'
  ).trim(),
  staffAdminContactPhone: (
    process.env.STAFF_ADMIN_CONTACT_PHONE || '+91-33-4000-7388'
  ).trim(),
  aws: {
    enabled: Boolean(
      (awsAccessKeyId && awsSecretAccessKey && awsRegion) ||
        (useDefaultAwsCredentials && awsRegion)
    ),
    useDefaultCredentials: useDefaultAwsCredentials,
    region: awsRegion || 'ap-south-1',
    accessKeyId: awsAccessKeyId,
    secretAccessKey: awsSecretAccessKey,
    hospitalsTable: (process.env.DYNAMODB_HOSPITALS_TABLE || 'Hospitals').trim(),
    lodgesTable: (process.env.DYNAMODB_LODGES_TABLE || 'NearbyLodges').trim(),
    bedHoldsTable: (process.env.DYNAMODB_BED_HOLDS_TABLE || 'BedHolds').trim(),
    usersTable: (process.env.DYNAMODB_USERS_TABLE || 'Users').trim(),
    registeredHospitalsTable: (
      process.env.DYNAMODB_REGISTERED_HOSPITALS_TABLE || 'RegisteredHospitals'
    ).trim(),
    hospitalStaffTable: (
      process.env.DYNAMODB_HOSPITAL_STAFF_TABLE || 'HospitalStaff'
    ).trim(),
    hospitalApplicationsTable: (
      process.env.DYNAMODB_HOSPITAL_APPLICATIONS_TABLE || 'HospitalApplications'
    ).trim(),
    hospitalIdCountersTable: (
      process.env.DYNAMODB_HOSPITAL_ID_COUNTERS_TABLE || 'HospitalIdCounters'
    ).trim(),
  },
};

module.exports = config;
