const express = require('express');
const jwt = require('jsonwebtoken');
const config = require('../config');
const {
  VALID_SPECIALTIES,
  StoreError,
  allocateBed,
  bookBed,
  getHospitalDetail,
  joinWaitlist,
  listAvailableCities,
  listHospitalsAndLodges,
  rejectBed,
  releaseBed,
  updateHospitalStaffStatus,
} = require('../services/hospitalStore');
const {
  requireAssignedHospitalAccess,
  requireHospitalStaffAuth,
} = require('../middleware/staffAuth');

const router = express.Router();

function extractOptionalSessionUser(req) {
  const token = req.cookies?.[config.sessionCookieName];
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, config.sessionSecret);
    if (!decoded?.sub) return null;
    const canonicalUserId = String(decoded.sub);
    return {
      userId: canonicalUserId,
      id: canonicalUserId,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      name: typeof decoded.name === 'string' ? decoded.name : '',
      givenName: typeof decoded.givenName === 'string' ? decoded.givenName : '',
      familyName: typeof decoded.familyName === 'string' ? decoded.familyName : '',
      picture: typeof decoded.picture === 'string' ? decoded.picture : '',
      authProvider: 'google',
    };
  } catch {
    return null;
  }
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function attachDistance(hospital, reqQuery) {
  const lat = reqQuery.lat !== undefined ? Number(reqQuery.lat) : null;
  const lng = reqQuery.lng !== undefined ? Number(reqQuery.lng) : null;
  const hasCoordinates =
    lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

  return {
    ...hospital,
    distanceKm: hasCoordinates
      ? Number(haversineKm(lat, lng, hospital.lat, hospital.lng).toFixed(2))
      : null,
  };
}

router.get('/', async (req, res) => {
  try {
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : null;
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const hasCoords =
      lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

    const data = await listHospitalsAndLodges(hasCoords ? { lat, lng, city } : { city });
    const specialty =
      typeof req.query.specialty === 'string' && VALID_SPECIALTIES.includes(req.query.specialty)
        ? req.query.specialty
        : null;

    let hospitals = (data.hospitals || []).map((hospital) => attachDistance(hospital, req.query));

    if (specialty) {
      hospitals = hospitals.filter(
        (hospital) =>
          hospital.specialties &&
          hospital.specialties[specialty] &&
          hospital.specialties[specialty].bedsAvailable > 0
      );
    }

    if (hospitals.some((h) => h.distanceKm !== null)) {
      hospitals.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    }

    return res.status(200).json({
      hospitals,
      lodges: data.lodges || [],
    });
  } catch (err) {
    console.warn('[hospitals] Unexpected error, returning safe fallback:', err.message);
    return res.status(200).json({
      hospitals: [],
      lodges: [],
    });
  }
});

router.get('/cities', async (_req, res) => {
  try {
    const cities = await listAvailableCities();
    return res.status(200).json({ cities });
  } catch (err) {
    console.warn('[hospitals/cities] Unexpected error:', err.message);
    return res.status(200).json({ cities: [] });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const detail = await getHospitalDetail(req.params.id);
    if (!detail) {
      return res.status(404).json({ error: 'hospital_not_found', message: 'Hospital not found.' });
    }

    const hospital = attachDistance(detail.hospital, req.query);
    return res.json({
      hospital,
      lodges: detail.lodges,
      nearbyShelters: detail.lodges,
    });
  } catch (err) {
    console.error('[hospitals/:id] Failed to fetch hospital detail:', err.message);
    return res.status(500).json({ error: 'failed_to_load_hospital_detail' });
  }
});

async function handleBookBedRoute(req, res) {
  try {
    const targetId = req.params.ninId || req.params.id;
    const specialty = typeof req.body?.specialty === 'string' ? req.body.specialty : null;
    const bedType = typeof req.body?.bedType === 'string' ? req.body.bedType : null;
    const sessionUser = extractOptionalSessionUser(req);
    const result = await bookBed(targetId, {
      specialty,
      bedType,
      userId: sessionUser?.userId || null,
      userProfile: sessionUser,
    });
    const hospital = attachDistance(result.hospital, req.query);

    return res.status(201).json({
      bedId: result.bedId,
      bed_id: result.bed_id,
      patientId: result.patientId,
      expiresAt: result.expiresAt,
      hospital,
    });
  } catch (err) {
    if (err instanceof StoreError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[hospitals/:id/book-bed] Booking failed:', err.message);
    return res.status(500).json({ error: 'failed_to_book_bed', message: 'Unable to book bed.' });
  }
}

router.post('/:id/book-bed', handleBookBedRoute);
router.post('/:ninId/book', handleBookBedRoute);

router.post('/:id/release-bed', async (req, res) => {
  try {
    const bedId = typeof req.body?.bedId === 'string' ? req.body.bedId.trim() : '';
    const sessionUser = extractOptionalSessionUser(req);
    const result = await releaseBed(req.params.id, bedId, {
      userId: sessionUser?.userId || null,
      userProfile: sessionUser,
    });
    const hospital = attachDistance(result.hospital, req.query);

    return res.json({
      released: result.released,
      alreadyReleased: result.alreadyReleased,
      hospital,
    });
  } catch (err) {
    if (err instanceof StoreError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[hospitals/:id/release-bed] Release failed:', err.message);
    return res
      .status(500)
      .json({ error: 'failed_to_release_bed', message: 'Unable to release bed hold.' });
  }
});

router.post('/:id/waitlist', async (req, res) => {
  try {
    const bedType = typeof req.body?.bedType === 'string' ? req.body.bedType : null;
    const specialty = typeof req.body?.specialty === 'string' ? req.body.specialty : null;
    const sessionUser = extractOptionalSessionUser(req);
    const result = await joinWaitlist(req.params.id, {
      bedType,
      specialty,
      userId: sessionUser?.userId || null,
      userProfile: sessionUser,
    });
    const hospital = attachDistance(result.hospital, req.query);

    return res.status(201).json({
      token: result.token,
      queueToken: result.queueToken,
      patientId: result.patientId,
      position: result.position,
      targetKey: result.targetKey,
      waitingCount: result.waitingCount,
      estimatedWaitMins: result.estimatedWaitMins,
      hospital,
    });
  } catch (err) {
    if (err instanceof StoreError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[hospitals/:id/waitlist] Waitlist request failed:', err.message);
    return res
      .status(500)
      .json({ error: 'failed_to_join_waitlist', message: 'Unable to join waitlist.' });
  }
});

router.post(
  '/:id/allocate-bed',
  requireHospitalStaffAuth,
  requireAssignedHospitalAccess,
  async (req, res) => {
    try {
      const bedId = typeof req.body?.bedId === 'string' ? req.body.bedId.trim() : '';
      const result = await allocateBed(req.staff.hospitalId, bedId);
      const hospital = attachDistance(result.hospital, req.query);

      return res.json({
        allocated: result.allocated,
        allocatedBed: result.allocatedBed,
        hospital,
      });
    } catch (err) {
      if (err instanceof StoreError) {
        return res.status(err.status).json({ error: err.code, message: err.message });
      }
      console.error('[hospitals/:id/allocate-bed] Allocation failed:', err.message);
      return res
        .status(500)
        .json({ error: 'failed_to_allocate_bed', message: 'Unable to allocate bed.' });
    }
  }
);

router.post(
  '/:id/reject-bed',
  requireHospitalStaffAuth,
  requireAssignedHospitalAccess,
  async (req, res) => {
    try {
      const bedId = typeof req.body?.bedId === 'string' ? req.body.bedId.trim() : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      const result = await rejectBed(req.staff.hospitalId, bedId, reason);
      const hospital = attachDistance(result.hospital, req.query);

      return res.json({
        rejected: result.rejected,
        bedId: result.bedId,
        reason: result.reason,
        hospital,
      });
    } catch (err) {
      if (err instanceof StoreError) {
        return res.status(err.status).json({ error: err.code, message: err.message });
      }
      console.error('[hospitals/:id/reject-bed] Rejection failed:', err.message);
      return res
        .status(500)
        .json({ error: 'failed_to_reject_bed', message: 'Unable to reject bed request.' });
    }
  }
);

router.patch(
  '/:id/staff-status',
  requireHospitalStaffAuth,
  requireAssignedHospitalAccess,
  async (req, res) => {
    try {
      const { availableBeds, waitingBeds, nextDischargeMins } = req.body || {};
      const result = await updateHospitalStaffStatus(req.staff.hospitalId, {
        availableBeds,
        waitingBeds,
        nextDischargeMins,
      });
      const hospital = attachDistance(result.hospital, req.query);

      return res.json({
        updated: result.updated,
        hospital,
      });
    } catch (err) {
      if (err instanceof StoreError) {
        return res.status(err.status).json({ error: err.code, message: err.message });
      }
      console.error('[hospitals/:id/staff-status] Update failed:', err.message);
      return res
        .status(500)
        .json({ error: 'failed_to_update_status', message: 'Unable to update hospital status.' });
    }
  }
);

module.exports = router;
