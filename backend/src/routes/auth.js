const crypto = require('crypto');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const jwt = require('jsonwebtoken');
const config = require('../config');
const {
  getUserByIdAsync,
  recordUserSignOut,
  upsertUserOnLogin,
} = require('../services/userService');
const { releaseBed, releaseUserLockedBeds } = require('../services/hospitalStore');

const router = express.Router();

function isOAuthCodeConfigured() {
  return Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri);
}

function createOAuthClient() {
  return new OAuth2Client(
    config.googleClientId,
    config.googleClientSecret,
    config.googleRedirectUri
  );
}

function buildCookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: maxAgeMs,
  };
}

function issueSessionCookie(res, userProfile) {
  const token = jwt.sign(
    {
      sub: userProfile.id,
      email: userProfile.email || '',
      name: userProfile.name,
      givenName: userProfile.givenName,
      familyName: userProfile.familyName || '',
      picture: userProfile.picture || '',
    },
    config.sessionSecret,
    { expiresIn: '7d' }
  );

  res.cookie(config.sessionCookieName, token, buildCookieOptions(7 * 24 * 60 * 60 * 1000));
}

function extractUserFromPayload(payload) {
  if (!payload || !payload.sub) {
    throw new Error('Invalid Google ID token payload');
  }
  const fullName = payload.name || payload.email || 'JeevanSetu User';
  const givenName = payload.given_name || fullName.split(' ')[0];
  return {
    id: payload.sub,
    email: payload.email || '',
    emailVerified: Boolean(payload.email_verified),
    name: fullName,
    givenName,
    familyName: payload.family_name || '',
    picture: payload.picture || '',
  };
}

function timingSafeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

router.get('/config', (_req, res) => {
  res.json({
    googleConfigured: isOAuthCodeConfigured(),
    clientIdConfigured: Boolean(config.googleClientId),
    googleClientId: config.googleClientId || null,
  });
});

router.get('/google', (req, res) => {
  if (!isOAuthCodeConfigured()) {
    const message = 'Google OAuth credentials are not configured on the server.';
    if (req.query.format === 'json') {
      return res.status(503).json({ error: 'oauth_not_configured', message });
    }
    return res.redirect(`${config.frontendUrl}/?auth_error=oauth_not_configured`);
  }

  const state = crypto.randomBytes(32).toString('hex');
  res.cookie(config.oauthStateCookieName, state, buildCookieOptions(10 * 60 * 1000));

  const oauthClient = createOAuthClient();
  const authUrl = oauthClient.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    prompt: 'select_account',
    include_granted_scopes: true,
    state,
  });

  if (req.query.format === 'json') {
    return res.json({ url: authUrl });
  }
  return res.redirect(authUrl);
});

router.get('/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const savedState = req.cookies[config.oauthStateCookieName];
  res.clearCookie(config.oauthStateCookieName, { path: '/' });

  if (error) {
    const mappedError = error === 'access_denied' ? 'cancelled' : String(error);
    return res.redirect(`${config.frontendUrl}/?auth_error=${encodeURIComponent(mappedError)}`);
  }

  if (!state || !savedState || !timingSafeMatch(String(state), String(savedState))) {
    return res.redirect(`${config.frontendUrl}/?auth_error=invalid_state`);
  }

  if (!code || !isOAuthCodeConfigured()) {
    return res.redirect(`${config.frontendUrl}/?auth_error=missing_code`);
  }

  try {
    const oauthClient = createOAuthClient();
    const { tokens } = await oauthClient.getToken(String(code));

    if (!tokens.id_token) {
      return res.redirect(`${config.frontendUrl}/?auth_error=missing_id_token`);
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.googleClientId,
    });

    const userProfile = extractUserFromPayload(ticket.getPayload());
    await upsertUserOnLogin({
      userId: userProfile.id,
      email: userProfile.email,
      name: userProfile.name,
      givenName: userProfile.givenName,
      familyName: userProfile.familyName,
      picture: userProfile.picture,
      authProvider: 'google',
    });
    issueSessionCookie(res, userProfile);
    return res.redirect(`${config.frontendUrl}/?auth=success`);
  } catch (err) {
    console.error('[auth/google/callback] OAuth verification failed:', err.message);
    return res.redirect(`${config.frontendUrl}/?auth_error=verification_failed`);
  }
});

router.post('/google/token', async (req, res) => {
  const { idToken } = req.body || {};
  if (!config.googleClientId) {
    return res.status(503).json({
      error: 'oauth_not_configured',
      message: 'GOOGLE_CLIENT_ID is not configured on the server.',
    });
  }
  if (!idToken || typeof idToken !== 'string') {
    return res.status(400).json({ error: 'invalid_request', message: 'idToken is required.' });
  }

  try {
    const oauthClient = new OAuth2Client(config.googleClientId);
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: config.googleClientId,
    });
    const userProfile = extractUserFromPayload(ticket.getPayload());
    await upsertUserOnLogin({
      userId: userProfile.id,
      email: userProfile.email,
      name: userProfile.name,
      givenName: userProfile.givenName,
      familyName: userProfile.familyName,
      picture: userProfile.picture,
      authProvider: 'google',
    });
    issueSessionCookie(res, userProfile);
    return res.json({ authenticated: true, user: userProfile });
  } catch (err) {
    console.error('[auth/google/token] Token verification failed:', err.message);
    return res.status(401).json({
      error: 'invalid_token',
      message: 'Google sign-in verification failed. Please try again.',
    });
  }
});

router.get('/me', async (req, res) => {
  const token = req.cookies[config.sessionCookieName];
  if (!token) {
    return res.status(401).json({ authenticated: false, user: null });
  }

  try {
    const decoded = jwt.verify(token, config.sessionSecret);
    let storedUser = await getUserByIdAsync(decoded.sub).catch(() => null);
    if (!storedUser || !storedUser.name || !storedUser.email) {
      storedUser =
        (await upsertUserOnLogin({
          userId: decoded.sub,
          email: decoded.email || '',
          name: decoded.name || '',
          givenName: decoded.givenName || '',
          familyName: decoded.familyName || '',
          picture: decoded.picture || '',
          authProvider: 'google',
        }).catch(() => storedUser)) || storedUser;
    }
    return res.json({
      authenticated: true,
      user: {
        userId: decoded.sub,
        id: decoded.sub,
        email: decoded.email || storedUser?.email || '',
        name: decoded.name || storedUser?.name || '',
        givenName: decoded.givenName || storedUser?.givenName || '',
        familyName: decoded.familyName || storedUser?.familyName || '',
        picture: decoded.picture || storedUser?.picture || '',
        patientId: storedUser?.patientId ?? null,
      },
    });
  } catch (_err) {
    res.clearCookie(config.sessionCookieName, { path: '/' });
    return res.status(401).json({ authenticated: false, user: null });
  }
});

router.post('/logout', async (req, res) => {
  let userId = null;
  const token = req.cookies[config.sessionCookieName];
  if (token) {
    try {
      const decoded = jwt.verify(token, config.sessionSecret);
      userId = decoded?.sub ? String(decoded.sub) : null;
    } catch {
      userId = null;
    }
  }

  const hospitalId = typeof req.body?.hospitalId === 'string' ? req.body.hospitalId.trim() : '';
  const bedId = typeof req.body?.bedId === 'string' ? req.body.bedId.trim() : '';
  if (hospitalId && bedId) {
    await releaseBed(hospitalId, bedId).catch(() => null);
  }
  if (userId) {
    await releaseUserLockedBeds(userId).catch(() => null);
    try {
      await recordUserSignOut(userId);
    } catch (err) {
      console.warn('[auth/logout] Sign-out timestamp update failed:', err.message);
    }
  }

  res.clearCookie(config.sessionCookieName, { path: '/' });
  res.clearCookie(config.oauthStateCookieName, { path: '/' });
  return res.json({ ok: true, deleted: false });
});

module.exports = router;
