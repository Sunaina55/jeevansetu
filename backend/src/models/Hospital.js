const HOSPITAL_STATUSES = Object.freeze(['ACTIVE', 'SUSPENDED', 'PENDING']);

/**
 * Creates a validated registered Hospital record.
 * Required schema: hospitalId, hospitalName, uniqueHospitalId, address, location, status.
 */
function createHospitalRecord({
  hospitalId,
  hospitalName,
  uniqueHospitalId,
  address,
  location,
  phone = '',
  ninId = null,
  status = 'ACTIVE',
  createdAt = new Date().toISOString(),
}) {
  if (!hospitalId || typeof hospitalId !== 'string') {
    throw new Error('hospitalId is required');
  }
  if (!hospitalName || typeof hospitalName !== 'string') {
    throw new Error('hospitalName is required');
  }
  if (!uniqueHospitalId || typeof uniqueHospitalId !== 'string') {
    throw new Error('uniqueHospitalId is required');
  }
  const normalizedStatus = String(status || 'ACTIVE').toUpperCase();
  if (!HOSPITAL_STATUSES.includes(normalizedStatus)) {
    throw new Error(`Invalid hospital status: ${status}`);
  }

  return {
    hospitalId: hospitalId.trim(),
    hospitalName: hospitalName.trim(),
    uniqueHospitalId: uniqueHospitalId.trim().toUpperCase(),
    address: String(address || '').trim(),
    location: {
      lat: Number(location?.lat ?? 0),
      lng: Number(location?.lng ?? 0),
      city: String(location?.city || '').trim(),
    },
    phone: String(phone || '').trim(),
    ...(ninId ? { ninId: String(ninId).trim() } : {}),
    status: normalizedStatus,
    createdAt,
  };
}

/**
 * Public serializer for the login dropdown — intentionally omits uniqueHospitalId
 * so callers must possess their assigned Hospital ID to authenticate.
 */
function toPublicHospitalOption(hospital) {
  return {
    hospitalId: hospital.hospitalId,
    hospitalName: hospital.hospitalName,
    address: hospital.address,
    location: hospital.location,
    ...(hospital.ninId ? { ninId: hospital.ninId } : {}),
    status: hospital.status,
  };
}

/**
 * Authenticated serializer returned after successful hospital staff login/verification.
 */
function toAuthenticatedHospital(hospital) {
  return {
    hospitalId: hospital.hospitalId,
    hospitalName: hospital.hospitalName,
    uniqueHospitalId: hospital.uniqueHospitalId,
    address: hospital.address,
    location: hospital.location,
    phone: hospital.phone,
    status: hospital.status,
  };
}

module.exports = {
  HOSPITAL_STATUSES,
  createHospitalRecord,
  toPublicHospitalOption,
  toAuthenticatedHospital,
};
