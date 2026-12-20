const jwt = require('jsonwebtoken');
const config = require('../config');
const { hashPassword, timingSafeStringEqual, verifyPassword } = require('../utils/password');

const ADMIN_TOKEN_TYPE = 'jeevansetu_admin';

// Admin password hashed at initialization — never stored or compared as plain text at runtime.
// Set ADMIN_PASSWORD in environment variables for production deployments.
const DEFAULT_ADMIN_SEED_PASSWORD = (
  process.env.ADMIN_PASSWORD || 'JeevanAdmin@2026'
).trim();

let adminPasswordHashPromise = null;

function getAdminPasswordHash() {
  if (!adminPasswordHashPromise) {
    adminPasswordHashPromise = hashPassword(DEFAULT_ADMIN_SEED_PASSWORD);
  }
  return adminPasswordHashPromise;
}

function buildAdminCookieOptions(maxAgeMs = config.adminSessionMaxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: maxAgeMs,
  };
}

async function verifyAdminCredentials(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = typeof password === 'string' ? password : '';
  if (!cleanEmail || !cleanPassword) return null;

  const emailMatches = timingSafeStringEqual(cleanEmail, config.adminEmail);
  const passwordHash = await getAdminPasswordHash();
  const passwordMatches = await verifyPassword(cleanPassword, passwordHash);

  if (!emailMatches || !passwordMatches) {
    return null;
  }

  return {
    id: 'platform_admin',
    email: config.adminEmail,
    name: config.adminName,
    role: 'PLATFORM_ADMIN',
  };
}

function issueAdminSessionCookie(res, adminUser) {
  const token = jwt.sign(
    {
      typ: ADMIN_TOKEN_TYPE,
      sub: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: 'PLATFORM_ADMIN',
    },
    config.sessionSecret,
    { expiresIn: config.adminTokenExpiresIn }
  );

  const decoded = jwt.decode(token);
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : new Date(Date.now() + config.adminSessionMaxAgeMs).toISOString();

  res.cookie(config.adminSessionCookieName, token, buildAdminCookieOptions());
  return { token, expiresAt };
}

function clearAdminSessionCookie(res) {
  res.clearCookie(config.adminSessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

function requireAdminAuth(req, res, next) {
  const token = req.cookies?.[config.adminSessionCookieName];
  if (!token) {
    return res.status(401).json({
      error: 'admin_auth_required',
      message: 'JeevanSetu administrator authentication is required.',
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, config.sessionSecret);
  } catch (err) {
    clearAdminSessionCookie(res);
    const isExpired = err && err.name === 'TokenExpiredError';
    return res.status(401).json({
      error: isExpired ? 'admin_session_expired' : 'admin_invalid_token',
      message: isExpired
        ? 'Your administrator session expired. Please sign in again.'
        : 'Invalid administrator session.',
    });
  }

  if (!decoded || decoded.typ !== ADMIN_TOKEN_TYPE || decoded.role !== 'PLATFORM_ADMIN') {
    clearAdminSessionCookie(res);
    return res.status(403).json({
      error: 'admin_forbidden',
      message: 'Only authorized JeevanSetu administrators may access this endpoint.',
    });
  }

  req.admin = {
    id: decoded.sub,
    email: decoded.email,
    name: decoded.name,
    role: decoded.role,
  };
  req.adminSessionExpiresAt = decoded.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : null;
  return next();
}

module.exports = {
  ADMIN_TOKEN_TYPE,
  DEFAULT_ADMIN_SEED_PASSWORD,
  verifyAdminCredentials,
  issueAdminSessionCookie,
  clearAdminSessionCookie,
  requireAdminAuth,
};
