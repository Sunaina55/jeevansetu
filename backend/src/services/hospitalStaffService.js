const {
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const config = require('../config');
const { getDynamoDocClient } = require('../utils/db');
const {
  createHospitalRecord,
  toAuthenticatedHospital,
  toPublicHospitalOption,
} = require('../models/Hospital');
const { createHospitalStaffRecord, toSafeStaffProfile } = require('../models/HospitalStaff');
const { hashPassword, timingSafeStringEqual, verifyPassword } = require('../utils/password');

const REGISTERED_HOSPITAL_SEEDS = [
  {
    hospitalId: 'hosp_1',
    hospitalName: 'SSKM Hospital (IPGMER)',
    uniqueHospitalId: 'JS-HOSP-SSKM-001',
    address: '244, AJC Bose Road, Bhowanipore, Kolkata 700020',
    location: { lat: 22.5396, lng: 88.3426, city: 'Kolkata' },
    phone: '+91-33-22041100',
    status: 'ACTIVE',
  },
  {
    hospitalId: 'hosp_2',
    hospitalName: 'Apollo Multispeciality Hospitals',
    uniqueHospitalId: 'JS-HOSP-APOL-002',
    address: '58, Canal Circular Road, Kadapara, Kolkata 700054',
    location: { lat: 22.5746, lng: 88.4017, city: 'Kolkata' },
    phone: '+91-33-23203040',
    status: 'ACTIVE',
  },
  {
    hospitalId: 'hosp_3',
    hospitalName: 'Medica Superspecialty Hospital',
    uniqueHospitalId: 'JS-HOSP-MEDI-003',
    address: '127, Mukundapur, E.M. Bypass, Kolkata 700099',
    location: { lat: 22.4956, lng: 88.4019, city: 'Kolkata' },
    phone: '+91-33-66520000',
    status: 'ACTIVE',
  },
  {
    hospitalId: 'hosp_4',
    hospitalName: 'Manipal Hospital (AMRI Dhakuria)',
    uniqueHospitalId: 'JS-HOSP-MANI-004',
    address: 'P-4 & 5, CIT Scheme LXXII, Gariahat Road, Dhakuria, Kolkata 700029',
    location: { lat: 22.5117, lng: 88.3679, city: 'Kolkata' },
    phone: '+91-33-66800000',
    status: 'ACTIVE',
  },
  {
    hospitalId: 'hosp_5',
    hospitalName: 'Ruby General Hospital',
    uniqueHospitalId: 'JS-HOSP-RUBY-005',
    address: 'Kasba Golpark, E.M. Bypass, Kolkata 700107',
    location: { lat: 22.5133, lng: 88.4029, city: 'Kolkata' },
    phone: '+91-33-66871800',
    status: 'ACTIVE',
  },
  {
    hospitalId: 'hosp_6',
    hospitalName: 'Peerless Hospital',
    uniqueHospitalId: 'JS-HOSP-PEER-006',
    address: '360, Panchasayar, Kolkata 700094',
    location: { lat: 22.4809, lng: 88.3937, city: 'Kolkata' },
    phone: '+91-33-40111222',
    status: 'ACTIVE',
  },
];

// Used only when seeding initial dev/demo staff accounts; immediately hashed via scrypt.
const INITIAL_STAFF_SEED_PASSWORD = (
  process.env.STAFF_SEED_DEFAULT_PASSWORD || 'JeevanStaff@2026'
).trim();

const STAFF_SEEDS = [
  {
    staffId: 'staff_sskm_01',
    name: 'Dr. Ananya Sen',
    email: 'desk@sskm.jeevansetu.in',
    username: 'sskm.desk',
    hospitalId: 'hosp_1',
    role: 'ADMIN',
    status: 'ACTIVE',
  },
  {
    staffId: 'staff_apollo_01',
    name: 'Rajeshwari Bose',
    email: 'desk@apollo.jeevansetu.in',
    username: 'apollo.desk',
    hospitalId: 'hosp_2',
    role: 'RECEPTION',
    status: 'ACTIVE',
  },
  {
    staffId: 'staff_medica_01',
    name: 'Dr. Souvik Mukherjee',
    email: 'desk@medica.jeevansetu.in',
    username: 'medica.desk',
    hospitalId: 'hosp_3',
    role: 'COORDINATOR',
    status: 'ACTIVE',
  },
  {
    staffId: 'staff_manipal_01',
    name: 'Priya Chatterjee',
    email: 'desk@manipal.jeevansetu.in',
    username: 'manipal.desk',
    hospitalId: 'hosp_4',
    role: 'RECEPTION',
    status: 'ACTIVE',
  },
  {
    staffId: 'staff_ruby_01',
    name: 'Arjun Dasgupta',
    email: 'desk@ruby.jeevansetu.in',
    username: 'ruby.desk',
    hospitalId: 'hosp_5',
    role: 'COORDINATOR',
    status: 'ACTIVE',
  },
  {
    staffId: 'staff_peerless_01',
    name: 'Rituparna Ghosh',
    email: 'desk@peerless.jeevansetu.in',
    username: 'peerless.desk',
    hospitalId: 'hosp_6',
    role: 'RECEPTION',
    status: 'ACTIVE',
  },
];

class StaffAuthError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'StaffAuthError';
    this.status = status;
    this.code = code;
  }
}

let memoryState = null;
let initPromise = null;
const resetRequests = [];

function getDocClient() {
  return getDynamoDocClient();
}

async function buildSeedMemoryState() {
  const hospitals = new Map();
  for (const seed of REGISTERED_HOSPITAL_SEEDS) {
    const rec = createHospitalRecord(seed);
    hospitals.set(rec.hospitalId, rec);
  }

  const staff = new Map();
  for (const seed of STAFF_SEEDS) {
    const passwordHash = await hashPassword(INITIAL_STAFF_SEED_PASSWORD);
    const rec = createHospitalStaffRecord({
      ...seed,
      passwordHash,
    });
    staff.set(rec.staffId, rec);
  }

  return { hospitals, staff };
}

async function ensureStoreInitialized() {
  if (memoryState) return memoryState;
  if (!initPromise) {
    initPromise = buildSeedMemoryState().then((state) => {
      memoryState = state;
      return memoryState;
    });
  }
  return initPromise;
}

async function resetStaffStore() {
  memoryState = await buildSeedMemoryState();
  initPromise = Promise.resolve(memoryState);
  resetRequests.length = 0;
}

async function registerApprovedHospitalAndStaff({ hospital, staff }) {
  const hospitalRecord = createHospitalRecord(hospital);
  const staffRecord = createHospitalStaffRecord(staff);
  const state = await ensureStoreInitialized();
  state.hospitals.set(hospitalRecord.hospitalId, hospitalRecord);
  state.staff.set(staffRecord.staffId, staffRecord);
  return {
    hospital: toAuthenticatedHospital(hospitalRecord),
    staff: toSafeStaffProfile(staffRecord),
  };
}

function mapDynamoHospitalToRecord(item) {
  if (!item) return null;
  const uniqueId = item.uniqueHospitalId || item.hospitalId;
  return createHospitalRecord({
    hospitalId: item.hospitalId,
    hospitalName: item.hospitalName || item.name,
    uniqueHospitalId: uniqueId,
    address: item.address || '',
    location: item.location || {
      lat: Number(item.lat ?? 0),
      lng: Number(item.lng ?? 0),
      city: String(item.district || item.state || '').trim(),
    },
    phone: item.phone || item.receptionPhone || '',
    status: item.status || 'ACTIVE',
    createdAt: item.createdAt || item.lastUpdated || new Date().toISOString(),
  });
}

async function listAllRegisteredHospitalsRaw() {
  const byId = new Map();
  const state = await ensureStoreInitialized();
  for (const h of state.hospitals.values()) {
    byId.set(h.hospitalId, h);
  }

  const client = getDocClient();
  if (client) {
    try {
      // Load approved hospitals stored in the primary Hospitals table (only those with uniqueHospitalId/approved status)
      const primaryRes = await client.send(
        new ScanCommand({ TableName: config.aws.hospitalsTable })
      );
      if (Array.isArray(primaryRes.Items)) {
        for (const item of primaryRes.Items) {
          if (item.uniqueHospitalId) {
            const rec = mapDynamoHospitalToRecord(item);
            if (rec) byId.set(rec.hospitalId, rec);
          }
        }
      }
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB Hospitals scan fallback:', err.message);
    }

    try {
      const result = await client.send(
        new ScanCommand({ TableName: config.aws.registeredHospitalsTable })
      );
      if (Array.isArray(result.Items)) {
        for (const item of result.Items) {
          const rec = createHospitalRecord(item);
          byId.set(rec.hospitalId, rec);
        }
      }
    } catch (err) {
      // RegisteredHospitals table is optional if approved hospitals are stored directly in Hospitals
      if (err?.name !== 'ResourceNotFoundException') {
        console.warn(
          '[hospitalStaffService] DynamoDB RegisteredHospitals fallback:',
          err.message
        );
      }
    }
  }

  return Array.from(byId.values());
}

async function listAllStaffRaw() {
  const byId = new Map();
  const state = await ensureStoreInitialized();
  for (const s of state.staff.values()) {
    byId.set(s.staffId, s);
  }

  const client = getDocClient();
  if (client) {
    try {
      const result = await client.send(
        new ScanCommand({ TableName: config.aws.hospitalStaffTable })
      );
      if (Array.isArray(result.Items)) {
        for (const item of result.Items) {
          const rec = createHospitalStaffRecord(item);
          byId.set(rec.staffId, rec);
        }
      }
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB HospitalStaff fallback:', err.message);
    }
  }

  return Array.from(byId.values());
}

async function listRegisteredHospitals() {
  const all = await listAllRegisteredHospitalsRaw();
  return all
    .filter((h) => h.status === 'ACTIVE')
    .sort((a, b) => a.hospitalName.localeCompare(b.hospitalName))
    .map(toPublicHospitalOption);
}

async function getHospitalRecordById(hospitalId) {
  if (!hospitalId) return null;
  const client = getDocClient();
  if (client) {
    try {
      const primary = await client.send(
        new GetCommand({
          TableName: config.aws.hospitalsTable,
          Key: { hospitalId },
        })
      );
      if (primary.Item && primary.Item.uniqueHospitalId) {
        return mapDynamoHospitalToRecord(primary.Item);
      }
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB Hospitals lookup fallback:', err.message);
    }

    try {
      const res = await client.send(
        new GetCommand({
          TableName: config.aws.registeredHospitalsTable,
          Key: { hospitalId },
        })
      );
      if (res.Item) return createHospitalRecord(res.Item);
    } catch (err) {
      if (err?.name !== 'ResourceNotFoundException') {
        console.warn('[hospitalStaffService] DynamoDB hospital lookup fallback:', err.message);
      }
    }
  }

  const state = await ensureStoreInitialized();
  return state.hospitals.get(hospitalId) || null;
}

async function getStaffRecordById(staffId) {
  if (!staffId) return null;
  const client = getDocClient();
  if (client) {
    try {
      const res = await client.send(
        new GetCommand({
          TableName: config.aws.hospitalStaffTable,
          Key: { staffId },
        })
      );
      if (res.Item) return createHospitalStaffRecord(res.Item);
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB staff lookup fallback:', err.message);
    }
  }

  const state = await ensureStoreInitialized();
  return state.staff.get(staffId) || null;
}

async function findStaffByIdentifier(identifier) {
  const normalized = String(identifier || '').trim().toLowerCase();
  if (!normalized) return null;
  const all = await listAllStaffRaw();
  return (
    all.find((s) => s.email === normalized || s.username === normalized) || null
  );
}

async function recordStaffLoginTimestamp(staffId, nowIso) {
  const state = await ensureStoreInitialized();
  const local = state.staff.get(staffId);
  if (local) {
    state.staff.set(staffId, { ...local, lastLoginAt: nowIso });
  }

  const client = getDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: config.aws.hospitalStaffTable,
          Key: { staffId },
          UpdateExpression: 'SET lastLoginAt = :now',
          ExpressionAttributeValues: { ':now': nowIso },
        })
      );
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB lastLoginAt update fallback:', err.message);
    }
  }
}

async function createHospitalStaff({
  staffId,
  name,
  email,
  username,
  password,
  hospitalId,
  role = 'RECEPTION',
  status = 'ACTIVE',
}) {
  const hospital = await getHospitalRecordById(hospitalId);
  if (!hospital || hospital.status !== 'ACTIVE') {
    throw new StaffAuthError(400, 'invalid_hospital', 'Assigned hospital is not registered or active.');
  }

  const passwordHash = await hashPassword(password);
  const record = createHospitalStaffRecord({
    staffId,
    name,
    email,
    username,
    passwordHash,
    hospitalId,
    role,
    status,
  });

  const state = await ensureStoreInitialized();
  state.staff.set(record.staffId, record);

  const client = getDocClient();
  if (client) {
    try {
      await client.send(
        new PutCommand({
          TableName: config.aws.hospitalStaffTable,
          Item: record,
        })
      );
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB staff create fallback:', err.message);
    }
  }

  return toSafeStaffProfile(record);
}

const GENERIC_AUTH_FAILURE =
  'Invalid hospital credentials. Verify the hospital name, Unique Hospital ID, staff email/username, and password.';

function normalizeHospitalNameForMatch(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

async function getHospitalRecordByUniqueId(uniqueHospitalId) {
  const normalized = String(uniqueHospitalId || '').trim().toUpperCase();
  if (!normalized) return null;
  const all = await listAllRegisteredHospitalsRaw();
  return all.find((h) => h.uniqueHospitalId === normalized) || null;
}

async function authenticateHospitalStaff({
  hospitalName,
  hospitalId,
  uniqueHospitalId,
  identifier,
  password,
}) {
  const cleanHospitalName = typeof hospitalName === 'string' ? hospitalName.trim() : '';
  const cleanHospitalId = typeof hospitalId === 'string' ? hospitalId.trim() : '';
  const cleanUniqueId =
    typeof uniqueHospitalId === 'string' ? uniqueHospitalId.trim().toUpperCase() : '';
  const cleanIdentifier = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
  const cleanPassword = typeof password === 'string' ? password : '';

  if ((!cleanHospitalName && !cleanHospitalId) || !cleanUniqueId || !cleanIdentifier || !cleanPassword) {
    throw new StaffAuthError(
      400,
      'missing_fields',
      'Hospital name, Unique Hospital ID, staff email/username, and password are all required.'
    );
  }

  const hospital = cleanHospitalId
    ? await getHospitalRecordById(cleanHospitalId)
    : await getHospitalRecordByUniqueId(cleanUniqueId);

  if (!hospital || hospital.status !== 'ACTIVE') {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  if (!timingSafeStringEqual(cleanUniqueId, hospital.uniqueHospitalId)) {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  // Strictly verify entered hospital name matches the hospital record for the supplied Hospital ID
  if (
    cleanHospitalName &&
    !timingSafeStringEqual(
      normalizeHospitalNameForMatch(cleanHospitalName),
      normalizeHospitalNameForMatch(hospital.hospitalName)
    )
  ) {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  const staff = await findStaffByIdentifier(cleanIdentifier);
  if (!staff || staff.status !== 'ACTIVE') {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  // Strictly enforce that the staff account belongs to the verified hospital
  if (staff.hospitalId !== hospital.hospitalId) {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  const passwordValid = await verifyPassword(cleanPassword, staff.passwordHash);
  if (!passwordValid) {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  const nowIso = new Date().toISOString();
  await recordStaffLoginTimestamp(staff.staffId, nowIso);

  return {
    staff: toSafeStaffProfile({ ...staff, lastLoginAt: nowIso }),
    hospital: toAuthenticatedHospital(hospital),
  };
}

async function getHospitalAndStaffBySession(staffId, hospitalId) {
  if (!staffId || !hospitalId) return null;
  const [staff, hospital] = await Promise.all([
    getStaffRecordById(staffId),
    getHospitalRecordById(hospitalId),
  ]);

  if (!staff || staff.status !== 'ACTIVE') return null;
  if (!hospital || hospital.status !== 'ACTIVE') return null;
  if (staff.hospitalId !== hospital.hospitalId) return null;

  return {
    staff: toSafeStaffProfile(staff),
    hospital: toAuthenticatedHospital(hospital),
  };
}

async function requestPasswordReset({ email, uniqueHospitalId }) {
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanUniqueId =
    typeof uniqueHospitalId === 'string' ? uniqueHospitalId.trim().toUpperCase() : '';

  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new StaffAuthError(
      400,
      'invalid_email',
      'Please enter a valid registered staff email address.'
    );
  }

  resetRequests.push({
    email: cleanEmail,
    uniqueHospitalId: cleanUniqueId || null,
    requestedAt: new Date().toISOString(),
  });

  // Always return the same generic message to avoid account/hospital ID enumeration.
  return {
    ok: true,
    message:
      'If your account is registered and active, your password reset request has been logged for verification by JeevanSetu Administration. For urgent emergency-desk access, contact our 24/7 admin helpline.',
    adminContact: {
      email: config.staffAdminContactEmail,
      phone: config.staffAdminContactPhone,
    },
  };
}

module.exports = {
  StaffAuthError,
  REGISTERED_HOSPITAL_SEEDS,
  INITIAL_STAFF_SEED_PASSWORD,
  listRegisteredHospitals,
  getHospitalRecordById,
  getStaffRecordById,
  findStaffByIdentifier,
  listAllRegisteredHospitalsRaw,
  registerApprovedHospitalAndStaff,
  createHospitalStaff,
  authenticateHospitalStaff,
  getHospitalAndStaffBySession,
  requestPasswordReset,
  resetStaffStore,
};
