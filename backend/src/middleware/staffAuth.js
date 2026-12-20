const jwt = require('jsonwebtoken');
const config = require('../config');
const { getHospitalAndStaffBySession } = require('../services/hospitalStaffService');

const STAFF_TOKEN_TYPE = 'hospital_staff';

function buildStaffCookieOptions(maxAgeMs = config.staffSessionMaxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: maxAgeMs,
  };
}

function issueStaffSessionCookie(res, { staff, hospital }) {
  const token = jwt.sign(
    {
      typ: STAFF_TOKEN_TYPE,
      sub: staff.staffId,
      hospitalId: hospital.hospitalId,
      role: staff.role,
      name: staff.name,
      email: staff.email,
    },
    config.sessionSecret,
    { expiresIn: config.staffTokenExpiresIn }
  );

  const decoded = jwt.decode(token);
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : new Date(Date.now() + config.staffSessionMaxAgeMs).toISOString();

  res.cookie(config.staffSessionCookieName, token, buildStaffCookieOptions());
  return { token, expiresAt };
}

function clearStaffSessionCookie(res) {
  res.clearCookie(config.staffSessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

/**
 * Authenticates hospital staff using the signed HttpOnly staff session cookie.
 * Explicitly rejects patient OAuth cookies and re-verifies the staff/hospital linkage server-side.
 */
async function requireHospitalStaffAuth(req, res, next) {
  const token = req.cookies?.[config.staffSessionCookieName];
  if (!token) {
    return res.status(401).json({
      error: 'staff_auth_required',
      message: 'Hospital staff authentication is required to access this resource.',
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, config.sessionSecret);
  } catch (err) {
    clearStaffSessionCookie(res);
    const isExpired = err && err.name === 'TokenExpiredError';
    return res.status(401).json({
      error: isExpired ? 'staff_session_expired' : 'staff_invalid_token',
      message: isExpired
        ? 'Your hospital staff session has expired. Please sign in again.'
        : 'Invalid hospital staff session. Please sign in again.',
    });
  }

  if (!decoded || decoded.typ !== STAFF_TOKEN_TYPE || !decoded.sub || !decoded.hospitalId) {
    clearStaffSessionCookie(res);
    return res.status(401).json({
      error: 'staff_invalid_token',
      message: 'Unauthorized session type. Please sign in through the Hospital Staff Portal.',
    });
  }

  try {
    const verified = await getHospitalAndStaffBySession(decoded.sub, decoded.hospitalId);
    if (!verified) {
      clearStaffSessionCookie(res);
      return res.status(401).json({
        error: 'staff_account_inactive',
        message: 'Your staff account or hospital registration is no longer active.',
      });
    }

    req.staff = verified.staff;
    req.staffHospital = verified.hospital;
    req.staffSessionExpiresAt = decoded.exp
      ? new Date(decoded.exp * 1000).toISOString()
      : null;
    return next();
  } catch (err) {
    console.error('[staffAuth] Session verification failed:', err.message);
    return res.status(500).json({
      error: 'staff_auth_error',
      message: 'Unable to verify hospital staff session.',
    });
  }
}

/**
 * Ensures authenticated staff can only access or modify data belonging to their assigned hospital.
 * Never trusts a hospitalId supplied by the client without comparing to req.staff.hospitalId.
 */
function requireAssignedHospitalAccess(req, res, next) {
  if (!req.staff || !req.staff.hospitalId) {
    return res.status(401).json({
      error: 'staff_auth_required',
      message: 'Hospital staff authentication is required.',
    });
  }

  const paramHospitalId = req.params?.id ? String(req.params.id).trim() : null;
  const bodyHospitalId = req.body?.hospitalId ? String(req.body.hospitalId).trim() : null;

  if (paramHospitalId && paramHospitalId !== req.staff.hospitalId) {
    return res.status(403).json({
      error: 'forbidden_hospital_access',
      message: 'Access denied. You can only manage data for your assigned hospital.',
    });
  }

  if (bodyHospitalId && bodyHospitalId !== req.staff.hospitalId) {
    return res.status(403).json({
      error: 'forbidden_hospital_access',
      message: 'Access denied. Request hospital ID does not match your assigned hospital.',
    });
  }

  return next();
}

module.exports = {
  STAFF_TOKEN_TYPE,
  issueStaffSessionCookie,
  clearStaffSessionCookie,
  requireHospitalStaffAuth,
  requireAssignedHospitalAccess,
};
