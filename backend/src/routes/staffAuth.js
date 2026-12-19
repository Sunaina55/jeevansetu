const express = require('express');
const config = require('../config');
const { getHospitalDetail } = require('../services/hospitalStore');
const {
  StaffAuthError,
  authenticateHospitalStaff,
  listRegisteredHospitals,
  requestPasswordReset,
} = require('../services/hospitalStaffService');
const {
  RegistrationError,
  submitHospitalApplication,
} = require('../services/hospitalRegistrationService');
const { HOSPITAL_TYPES } = require('../models/HospitalApplication');
const { INDIAN_STATES } = require('../utils/stateCodes');
const {
  clearStaffSessionCookie,
  issueStaffSessionCookie,
  requireHospitalStaffAuth,
} = require('../middleware/staffAuth');

const router = express.Router();

// Lightweight in-memory brute-force throttle for login attempts
const loginAttempts = new Map();
const MAX_ATTEMPTS = 12;
const WINDOW_MS = 15 * 60 * 1000;

function checkLoginRateLimit(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    loginAttempts.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function resetLoginRateLimit(key) {
  loginAttempts.delete(key);
}

/**
 * Public list of registered active hospitals for the login dropdown.
 * Omits uniqueHospitalId and all staff information.
 */
router.get('/hospitals', async (_req, res) => {
  try {
    const hospitals = await listRegisteredHospitals();
    return res.json({
      hospitals,
      registrationNotice:
        'New hospitals must submit an onboarding application for verification and Admin approval before staff access is activated.',
      adminContact: {
        email: config.staffAdminContactEmail,
        phone: config.staffAdminContactPhone,
      },
    });
  } catch (err) {
    console.error('[staff-auth/hospitals] Failed to list hospitals:', err.message);
    return res.status(500).json({
      error: 'failed_to_list_hospitals',
      message: 'Unable to load registered hospitals.',
    });
  }
});

router.get('/register/meta', (_req, res) => {
  return res.json({
    hospitalTypes: HOSPITAL_TYPES,
    states: INDIAN_STATES,
    maxDocumentSizeBytes: 2 * 1024 * 1024,
    allowedDocumentTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  });
});

/**
 * Submits a new Hospital Registration application into HospitalApplications with status=PENDING.
 * Does NOT create an active hospital or activate the staff account until Admin approval.
 */
router.post('/register', async (req, res) => {
  try {
    const application = await submitHospitalApplication(req.body || {});
    return res.status(201).json({
      submitted: true,
      applicationId: application.applicationId,
      status: application.status,
      application,
      message:
        'Your hospital registration application has been submitted and is pending review by JeevanSetu Administration.',
    });
  } catch (err) {
    if (err instanceof RegistrationError) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error('[staff-auth/register] Registration error:', err.message);
    return res.status(500).json({
      error: 'registration_failed',
      message: 'Unable to submit hospital registration right now. Please try again.',
    });
  }
});

/**
 * Authenticates an authorized staff member for their assigned registered hospital.
 */
router.post('/login', async (req, res) => {
  const {
    hospitalName,
    hospitalId,
    uniqueHospitalId,
    email,
    username,
    identifier,
    password,
  } = req.body || {};
  const loginIdentifier = identifier || email || username || '';
  const rateKey = `${req.ip || 'local'}:${String(loginIdentifier).trim().toLowerCase()}`;

  if (!checkLoginRateLimit(rateKey)) {
    return res.status(429).json({
      error: 'too_many_attempts',
      message: 'Too many failed login attempts. Please wait 15 minutes or contact administration.',
    });
  }

  try {
    const { staff, hospital } = await authenticateHospitalStaff({
      hospitalName,
      hospitalId,
      uniqueHospitalId,
      identifier: loginIdentifier,
      password,
    });

    resetLoginRateLimit(rateKey);
    const { expiresAt } = issueStaffSessionCookie(res, { staff, hospital });

    return res.json({
      authenticated: true,
      staff,
      hospital,
      expiresAt,
    });
  } catch (err) {
    if (err instanceof StaffAuthError) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error('[staff-auth/login] Login error:', err.message);
    return res.status(500).json({
      error: 'staff_login_failed',
      message: 'Unable to complete hospital staff sign-in right now.',
    });
  }
});

/**
 * Returns the currently authenticated hospital staff session.
 */
router.get('/me', requireHospitalStaffAuth, (req, res) => {
  return res.json({
    authenticated: true,
    staff: req.staff,
    hospital: req.staffHospital,
    expiresAt: req.staffSessionExpiresAt,
  });
});

/**
 * Loads live bed capacity, waiting queue, discharge estimates, locked beds, and allocated beds
 * strictly for the authenticated staff member's assigned hospital (derived server-side).
 */
router.get('/hospital', requireHospitalStaffAuth, async (req, res) => {
  try {
    const detail = await getHospitalDetail(req.staff.hospitalId);
    if (!detail) {
      return res.status(404).json({
        error: 'hospital_not_found',
        message: 'Assigned hospital record could not be found in live capacity store.',
      });
    }

    return res.json({
      hospital: detail.hospital,
      registeredHospital: req.staffHospital,
      staff: req.staff,
      lodges: detail.lodges,
    });
  } catch (err) {
    console.error('[staff-auth/hospital] Failed to load assigned hospital:', err.message);
    return res.status(500).json({
      error: 'failed_to_load_assigned_hospital',
      message: 'Unable to load hospital capacity desk.',
    });
  }
});

/**
 * Logs out hospital staff and clears the staff session cookie.
 */
router.post('/logout', (_req, res) => {
  clearStaffSessionCookie(res);
  return res.json({ ok: true });
});

/**
 * Admin-assisted forgot password request (prevents unverified self-reset and enumeration).
 */
router.post('/forgot-password', async (req, res) => {
  try {
    const { email, uniqueHospitalId } = req.body || {};
    const result = await requestPasswordReset({ email, uniqueHospitalId });
    return res.json(result);
  } catch (err) {
    if (err instanceof StaffAuthError) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error('[staff-auth/forgot-password] Request failed:', err.message);
    return res.status(500).json({
      error: 'forgot_password_failed',
      message: 'Unable to submit password reset request right now.',
    });
  }
});

module.exports = router;
