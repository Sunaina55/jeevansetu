const express = require('express');
const config = require('../config');
const { getHospitalDetail } = require('../services/hospitalStore');
const {
  StaffAuthError,
  authenticateHospitalStaff,
  listDistinctHospitalCities,
  listRegisteredHospitals,
  registerStaffForExistingHospital,
  requestPasswordReset,
} = require('../services/hospitalStaffService');
const {
  RegistrationError,
  registerHospitalDirectly,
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
router.get('/cities', async (_req, res) => {
  try {
    const cities = await listDistinctHospitalCities();
    return res.json({ cities });
  } catch (err) {
    console.error('[staff-auth/cities] Failed to load cities:', err.message);
    return res.status(500).json({
      error: 'failed_to_list_cities',
      message: 'Unable to load hospital cities.',
    });
  }
});

router.get('/hospitals', async (req, res) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const hospitals = await listRegisteredHospitals({ city, state, location, q });
    return res.json({
      hospitals,
      registrationNotice:
        'Register your hospital directly to receive your Unique Hospital ID and immediately activate your staff login account.',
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
 * Existing-hospital-only staff registration.
 * Verifies the selected hospital exists in JeevanSetu_Hospitals, generates a
 * cryptographically secure random staff ID (e.g. JS-KOL-4821), and stores the
 * staff account in HospitalStaff without modifying hospital capacity data.
 */
router.post('/register-existing', async (req, res) => {
  try {
    const result = await registerStaffForExistingHospital(req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof StaffAuthError) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error('[staff-auth/register-existing] Registration error:', {
      name: err?.name,
      code: err?.code,
      message: err?.message,
    });
    return res.status(500).json({
      error: 'registration_failed',
      message:
        config.nodeEnv !== 'production' && err?.message
          ? `Registration failed (${err.name || 'Error'}): ${err.message}`
          : 'Unable to complete staff registration right now. Please try again.',
    });
  }
});

/**
 * Directly registers a hospital, generates a unique Hospital ID atomically,
 * saves the hospital and active initial staff account in DynamoDB, and returns the ID.
 */
router.post('/register', async (req, res) => {
  try {
    const result = await registerHospitalDirectly(req.body || {});
    return res.status(201).json(result);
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
      message: 'Unable to complete hospital registration right now. Please try again.',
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
