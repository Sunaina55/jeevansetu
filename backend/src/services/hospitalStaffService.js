const crypto = require('crypto');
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
  const ninId = item.NINid || item.NINId || item.ninId || null;
  const stableId = item.hospitalId || (ninId ? String(ninId) : '');
  if (!stableId) return null;
  const uniqueId = item.uniqueHospitalId || stableId;
  return createHospitalRecord({
    hospitalId: stableId,
    hospitalName: item.hospitalName || item.name || stableId,
    uniqueHospitalId: uniqueId,
    address: item.address || '',
    location: item.location || {
      lat: Number(item.lat ?? 0),
      lng: Number(item.lng ?? 0),
      city: String(item.district || item.city || item.state || '').trim(),
    },
    phone: item.phone || item.receptionPhone || '',
    ninId: ninId ? String(ninId).trim() : null,
    status: item.status || 'ACTIVE',
    createdAt: item.createdAt || item.lastUpdated || new Date().toISOString(),
  });
}

async function scanAllDynamoHospitals(client) {
  const items = [];
  let exclusiveStartKey = undefined;

  do {
    const params = {
      TableName: config.aws.hospitalsTable,
      ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
    };
    const res = await client.send(new ScanCommand(params));
    if (Array.isArray(res.Items)) {
      items.push(...res.Items);
    }
    exclusiveStartKey = res.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return items;
}

async function listAllRegisteredHospitalsRaw() {
  const client = getDocClient();
  if (client) {
    const byId = new Map();
    try {
      const allItems = await scanAllDynamoHospitals(client);
      for (const item of allItems) {
        const rec = mapDynamoHospitalToRecord(item);
        if (rec) byId.set(rec.hospitalId, rec);
      }
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB Hospitals scan fallback:', err.message);
    }

    if (byId.size > 0) {
      return Array.from(byId.values());
    }
  }

  const state = await ensureStoreInitialized();
  return Array.from(state.hospitals.values());
}

async function listDistinctHospitalCities() {
  const all = await listAllRegisteredHospitalsRaw();
  const cityMap = new Map();

  for (const h of all) {
    if (h.status !== 'ACTIVE') continue;
    const rawCity = String(h.location?.city || '').trim();
    if (!rawCity) continue;
    const normalizedKey = normalizeLocationToken(rawCity);
    if (!normalizedKey) continue;
    if (!cityMap.has(normalizedKey)) {
      // Preserve clean title-cased display label
      const label = rawCity
        .replace(/\s+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      cityMap.set(normalizedKey, label);
    }
  }

  return Array.from(cityMap.values()).sort((a, b) => a.localeCompare(b));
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

const CITY_ALIASES = {
  'new delhi': 'delhi',
  'delhi ncr': 'delhi',
  'ncr': 'delhi',
  bengaluru: 'bangalore',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  madras: 'chennai',
};

function normalizeLocationToken(value) {
  const normalized = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return CITY_ALIASES[normalized] || normalized;
}

function hospitalMatchesLocation(hospital, { city = '', state = '', location = '' } = {}) {
  const rawCity = normalizeLocationToken(city);
  const rawState = normalizeLocationToken(state);
  const rawLoc = normalizeLocationToken(location);

  if (!rawCity && !rawState && !rawLoc) return true;

  const haystack = normalizeLocationToken(
    [
      hospital.location?.city,
      hospital.location?.state,
      hospital.location?.district,
      hospital.address,
      hospital.hospitalName,
    ]
      .filter(Boolean)
      .join(' ')
  );

  if (!haystack) return false;

  if (rawCity && haystack.includes(rawCity)) return true;
  if (rawState && !rawCity && haystack.includes(rawState)) return true;

  if (rawLoc) {
    // Check primary location token before comma (e.g. "Bhagalpur, Bihar" -> "bhagalpur")
    const primaryToken = normalizeLocationToken(String(location).split(',')[0]);
    if (primaryToken && primaryToken.length >= 2 && haystack.includes(primaryToken)) {
      return true;
    }
    if (haystack.includes(rawLoc)) return true;
  }

  return false;
}

async function listRegisteredHospitals({ city = '', state = '', location = '', q = '' } = {}) {
  const all = await listAllRegisteredHospitalsRaw();
  const hasLocationFilter = Boolean(
    String(city || '').trim() || String(state || '').trim() || String(location || '').trim()
  );
  const searchQuery = normalizeLocationToken(q);

  return all
    .filter((h) => h.status === 'ACTIVE')
    .filter((h) =>
      hasLocationFilter ? hospitalMatchesLocation(h, { city, state, location }) : true
    )
    .filter((h) => {
      if (!searchQuery) return true;
      const text = normalizeLocationToken(`${h.hospitalName} ${h.address}`);
      return text.includes(searchQuery);
    })
    .sort((a, b) => a.hospitalName.localeCompare(b.hospitalName))
    .map(toPublicHospitalOption);
}

async function getHospitalRecordById(hospitalId) {
  if (!hospitalId) return null;
  const targetId = String(hospitalId).trim();
  const client = getDocClient();
  if (client) {
    try {
      const allItems = await scanAllDynamoHospitals(client);
      const matchedItem = allItems.find((item) => {
        const itemHospitalId = item.hospitalId ? String(item.hospitalId).trim() : '';
        const itemNinId = String(item.NINid || item.NINId || item.ninId || '').trim();
        return itemHospitalId === targetId || itemNinId === targetId;
      });
      if (matchedItem) {
        return mapDynamoHospitalToRecord(matchedItem);
      }
    } catch (err) {
      console.warn('[hospitalStaffService] DynamoDB Hospitals lookup fallback:', err.message);
    }
  }

  const state = await ensureStoreInitialized();
  return state.hospitals.get(targetId) || null;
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

function deriveCityCode(hospital) {
  const rawCity = String(hospital?.location?.city || hospital?.hospitalName || 'IND')
    .trim()
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  return (rawCity.slice(0, 3) || 'IND').padEnd(3, 'X');
}

/**
 * Generates a cryptographically secure random staff login ID (e.g. JS-KOL-4821).
 * Never derived from the hospital's NINId.
 */
function generateSecureStaffLoginId(hospital) {
  const cityCode = deriveCityCode(hospital);
  const randomDigits = crypto.randomInt(1000, 10000);
  return `JS-${cityCode}-${randomDigits}`;
}

const FIXED_STAFF_EMAIL = 'ksakshi2106@gmail.com';

/**
 * Registers a staff account linked to an EXISTING hospital in DynamoDB.
 * - Never generates a replacement hospitalId (uses the exact existing hospitalId).
 * - Never creates a duplicate hospital record or modifies bed counts.
 * - Verifies that the entered NINid matches the selected hospital's NINid.
 * - Enforces uniqueness by (hospitalId, FIXED_STAFF_EMAIL).
 */
async function registerStaffForExistingHospital({
  hospitalId,
  ninId,
  NINid,
  NINId,
  licenceNumber = '',
  staffEmail = FIXED_STAFF_EMAIL,
  staffName = '',
  password,
  confirmPassword,
}) {
  const cleanHospitalId = typeof hospitalId === 'string' ? hospitalId.trim() : '';
  const cleanNinId = String(ninId || NINid || NINId || '').trim();
  const cleanLicence = typeof licenceNumber === 'string' ? licenceNumber.trim().toUpperCase() : '';
  const cleanEmail = FIXED_STAFF_EMAIL;
  const cleanName =
    typeof staffName === 'string' && staffName.trim()
      ? staffName.trim()
      : 'Hospital Staff';
  const cleanPassword = typeof password === 'string' ? password : '';
  const cleanConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  if (!cleanHospitalId) {
    throw new StaffAuthError(400, 'missing_hospital', 'Please select your registered hospital.');
  }
  if (!cleanNinId && !cleanLicence) {
    throw new StaffAuthError(400, 'missing_ninid', 'Please enter the Hospital NINid.');
  }
  if (cleanPassword.length < 8) {
    throw new StaffAuthError(400, 'weak_password', 'Password must be at least 8 characters long.');
  }
  if (cleanConfirm !== '' && cleanPassword !== cleanConfirm) {
    throw new StaffAuthError(400, 'password_mismatch', 'Password and Confirm Password do not match.');
  }

  // Retrieve the exact existing hospital record from DynamoDB / store
  const hospital = await getHospitalRecordById(cleanHospitalId);
  const ninMatches = Boolean(
    hospital?.ninId &&
      cleanNinId &&
      timingSafeStringEqual(cleanNinId, String(hospital.ninId).trim())
  );
  console.log('[register-existing] Lookup debug:', {
    selectedCity: hospital?.location?.city || null,
    selectedHospitalName: hospital?.hospitalName || null,
    selectedHospitalId: cleanHospitalId,
    foundRecord: hospital
      ? {
          hospitalId: hospital.hospitalId,
          hospitalName: hospital.hospitalName,
          ninId: hospital.ninId,
          city: hospital.location?.city,
          status: hospital.status,
        }
      : null,
    ninMatches,
  });

  if (!hospital || hospital.status !== 'ACTIVE') {
    throw new StaffAuthError(
      404,
      'hospital_not_found',
      'Selected hospital was not found in the active JeevanSetu hospitals directory.'
    );
  }

  // Verify entered NINid matches the selected hospital's NINid when provided
  if (cleanNinId && !ninMatches) {
    throw new StaffAuthError(
      401,
      'invalid_ninid',
      'The entered Hospital NINid does not match the selected hospital.'
    );
  }

  // Prevent duplicate staff registration for the SAME hospital + fixed email
  const allStaff = await listAllStaffRaw();
  const duplicateForHospital = allStaff.find(
    (s) => s.hospitalId === hospital.hospitalId && s.email === cleanEmail
  );
  if (duplicateForHospital) {
    throw new StaffAuthError(
      409,
      'duplicate_staff_registration',
      'A staff account is already registered for this hospital and email.'
    );
  }

  const passwordHash = await hashPassword(cleanPassword);
  const staffId = `staff_${hospital.hospitalId}`;
  const staffRecord = createHospitalStaffRecord({
    staffId,
    name: cleanName || `${hospital.hospitalName} Staff`,
    email: cleanEmail,
    username: hospital.hospitalId.toLowerCase(),
    passwordHash,
    hospitalId: hospital.hospitalId,
    ninId: hospital.ninId || cleanNinId || null,
    licenceNumber: cleanLicence || '',
    role: 'ADMIN',
    status: 'ACTIVE',
  });

  const client = getDocClient();
  const state = await ensureStoreInitialized();

  if (client) {
    try {
      await client.send(
        new PutCommand({
          TableName: config.aws.hospitalStaffTable,
          Item: staffRecord,
          ConditionExpression: 'attribute_not_exists(staffId)',
        })
      );
    } catch (err) {
      if (err?.name === 'ConditionalCheckFailedException') {
        throw new StaffAuthError(
          409,
          'duplicate_staff_registration',
          'A staff account is already registered for this hospital and email.'
        );
      }
      throw err;
    }
  }

  state.staff.set(staffRecord.staffId, staffRecord);

  return {
    registered: true,
    hospitalId: hospital.hospitalId,
    uniqueHospitalId: hospital.uniqueHospitalId || hospital.hospitalId,
    hospitalName: hospital.hospitalName,
    staffEmail: staffRecord.email,
    staffId: staffRecord.staffId,
    status: 'ACTIVE',
    message: 'Hospital Staff Registration Successful!',
  };
}

async function findStaffForHospital(hospitalId, identifier) {
  const normalized = String(identifier || '').trim().toLowerCase();
  if (!normalized || !hospitalId) return null;
  const all = await listAllStaffRaw();
  return (
    all.find(
      (s) =>
        s.hospitalId === hospitalId &&
        (s.email === normalized ||
          s.username === normalized ||
          s.staffId.toLowerCase() === normalized)
    ) || null
  );
}

async function findStaffByIdentifier(identifier) {
  const normalized = String(identifier || '').trim().toLowerCase();
  if (!normalized) return null;
  const all = await listAllStaffRaw();
  return (
    all.find(
      (s) =>
        s.email === normalized ||
        s.username === normalized ||
        s.staffId.toLowerCase() === normalized
    ) || null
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

  if ((!cleanHospitalName && !cleanHospitalId) || !cleanIdentifier || !cleanPassword) {
    throw new StaffAuthError(
      400,
      'missing_fields',
      'Hospital, staff email, and password are all required.'
    );
  }

  const hospital = cleanHospitalId
    ? await getHospitalRecordById(cleanHospitalId)
    : await getHospitalRecordByUniqueId(cleanUniqueId);

  if (!hospital || hospital.status !== 'ACTIVE') {
    throw new StaffAuthError(401, 'invalid_credentials', GENERIC_AUTH_FAILURE);
  }

  if (cleanUniqueId && !timingSafeStringEqual(cleanUniqueId, hospital.uniqueHospitalId)) {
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

  const staff = await findStaffForHospital(hospital.hospitalId, cleanIdentifier);
  if (!staff || staff.status !== 'ACTIVE') {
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
  listDistinctHospitalCities,
  getHospitalRecordById,
  getStaffRecordById,
  findStaffByIdentifier,
  listAllRegisteredHospitalsRaw,
  registerApprovedHospitalAndStaff,
  registerStaffForExistingHospital,
  generateSecureStaffLoginId,
  createHospitalStaff,
  authenticateHospitalStaff,
  getHospitalAndStaffBySession,
  requestPasswordReset,
  resetStaffStore,
};
