const STAFF_ROLES = Object.freeze(['ADMIN', 'RECEPTION', 'COORDINATOR']);
const STAFF_STATUSES = Object.freeze(['ACTIVE', 'INACTIVE', 'SUSPENDED']);

/**
 * Creates a validated HospitalStaff record.
 * Never accepts or stores a plain-text password — callers must provide a passwordHash.
 */
function createHospitalStaffRecord({
  staffId,
  name,
  email,
  username = '',
  passwordHash,
  hospitalId,
  ninId = null,
  licenceNumber = '',
  role = 'RECEPTION',
  status = 'ACTIVE',
  createdAt = new Date().toISOString(),
  lastLoginAt = null,
}) {
  if (!staffId || typeof staffId !== 'string') {
    throw new Error('staffId is required');
  }
  if (!name || typeof name !== 'string') {
    throw new Error('name is required');
  }
  if (!email || typeof email !== 'string') {
    throw new Error('email is required');
  }
  if (!passwordHash || typeof passwordHash !== 'string' || !passwordHash.startsWith('scrypt$')) {
    throw new Error('A valid hashed passwordHash is required');
  }
  if (!hospitalId || typeof hospitalId !== 'string') {
    throw new Error('hospitalId is required');
  }
  const normalizedRole = String(role || 'RECEPTION').toUpperCase();
  if (!STAFF_ROLES.includes(normalizedRole)) {
    throw new Error(`Invalid staff role: ${role}`);
  }
  const normalizedStatus = String(status || 'ACTIVE').toUpperCase();
  if (!STAFF_STATUSES.includes(normalizedStatus)) {
    throw new Error(`Invalid staff status: ${status}`);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = (username || normalizedEmail.split('@')[0]).trim().toLowerCase();

  return {
    staffId: staffId.trim(),
    name: name.trim(),
    email: normalizedEmail,
    username: normalizedUsername,
    passwordHash,
    hospitalId: hospitalId.trim(),
    ...(ninId ? { ninId: String(ninId).trim() } : {}),
    ...(licenceNumber ? { licenceNumber: String(licenceNumber).trim().toUpperCase() } : {}),
    role: normalizedRole,
    status: normalizedStatus,
    createdAt,
    lastLoginAt,
  };
}

/**
 * Strips passwordHash and any sensitive fields before sending to clients.
 */
function toSafeStaffProfile(staff) {
  return {
    staffId: staff.staffId,
    name: staff.name,
    email: staff.email,
    username: staff.username,
    hospitalId: staff.hospitalId,
    role: staff.role,
    status: staff.status,
    lastLoginAt: staff.lastLoginAt,
  };
}

module.exports = {
  STAFF_ROLES,
  STAFF_STATUSES,
  createHospitalStaffRecord,
  toSafeStaffProfile,
};
