const express = require('express');
const {
  clearAdminSessionCookie,
  issueAdminSessionCookie,
  requireAdminAuth,
  verifyAdminCredentials,
} = require('../middleware/adminAuth');
const {
  RegistrationError,
  approveHospitalApplication,
  getHospitalApplicationById,
  listHospitalApplications,
  rejectHospitalApplication,
} = require('../services/hospitalRegistrationService');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({
        error: 'missing_fields',
        message: 'Administrator email and password are required.',
      });
    }

    const admin = await verifyAdminCredentials(email, password);
    if (!admin) {
      return res.status(401).json({
        error: 'invalid_admin_credentials',
        message: 'Invalid administrator email or password.',
      });
    }

    const { expiresAt } = issueAdminSessionCookie(res, admin);
    return res.json({
      authenticated: true,
      admin,
      expiresAt,
    });
  } catch (err) {
    console.error('[admin/login] Error:', err.message);
    return res.status(500).json({
      error: 'admin_login_failed',
      message: 'Unable to sign in right now.',
    });
  }
});

router.get('/me', requireAdminAuth, (req, res) => {
  return res.json({
    authenticated: true,
    admin: req.admin,
    expiresAt: req.adminSessionExpiresAt,
  });
});

router.post('/logout', (_req, res) => {
  clearAdminSessionCookie(res);
  return res.json({ ok: true });
});

router.get('/applications', requireAdminAuth, async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const result = await listHospitalApplications(statusFilter);
    return res.json(result);
  } catch (err) {
    console.error('[admin/applications] Failed to list applications:', err.message);
    return res.status(500).json({
      error: 'failed_to_list_applications',
      message: 'Unable to load hospital applications.',
    });
  }
});

router.get('/applications/:applicationId', requireAdminAuth, async (req, res) => {
  try {
    const application = await getHospitalApplicationById(req.params.applicationId);
    if (!application) {
      return res.status(404).json({
        error: 'application_not_found',
        message: 'Hospital application not found.',
      });
    }
    return res.json({ application });
  } catch (err) {
    console.error('[admin/applications/:id] Failed to load application:', err.message);
    return res.status(500).json({
      error: 'failed_to_load_application',
      message: 'Unable to load hospital application details.',
    });
  }
});

router.post('/applications/:applicationId/approve', requireAdminAuth, async (req, res) => {
  try {
    const result = await approveHospitalApplication(req.params.applicationId, req.admin);
    return res.json({
      approved: true,
      ...result,
    });
  } catch (err) {
    if (err instanceof RegistrationError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[admin/applications/:id/approve] Error:', err.message);
    return res.status(500).json({
      error: 'approval_failed',
      message: 'Unable to approve hospital application.',
    });
  }
});

router.post('/applications/:applicationId/reject', requireAdminAuth, async (req, res) => {
  try {
    const rejectionReason = typeof req.body?.rejectionReason === 'string' ? req.body.rejectionReason : '';
    const application = await rejectHospitalApplication(
      req.params.applicationId,
      rejectionReason,
      req.admin
    );
    return res.json({
      rejected: true,
      application,
    });
  } catch (err) {
    if (err instanceof RegistrationError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[admin/applications/:id/reject] Error:', err.message);
    return res.status(500).json({
      error: 'rejection_failed',
      message: 'Unable to reject hospital application.',
    });
  }
});

module.exports = router;
