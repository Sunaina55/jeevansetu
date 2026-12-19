const crypto = require('crypto');
const {
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const config = require('../config');
const {
  getDynamoDocClient,
  isDynamoConnectivityError,
  markDynamoUnavailable,
} = require('../utils/db');
const { hashPassword } = require('../utils/password');
const { formatUniqueHospitalId, getStateCode } = require('../utils/stateCodes');
const {
  APPLICATION_STATUSES,
  createHospitalApplicationRecord,
  sanitizeDocument,
  toSafeApplicationResponse,
} = require('../models/HospitalApplication');
const { createHospitalRecord } = require('../models/Hospital');
const { createHospitalStaffRecord } = require('../models/HospitalStaff');
const {
  findStaffByIdentifier,
  registerApprovedHospitalAndStaff,
} = require('./hospitalStaffService');
const { normalizeHospital, registerApprovedHospitalInMemory } = require('./hospitalStore');

class RegistrationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'RegistrationError';
    this.status = status;
    this.code = code;
  }
}

const memoryApplications = new Map();
const memoryCounters = new Map(); // stateCode -> number

function resetRegistrationStore() {
  memoryApplications.clear();
  memoryCounters.clear();
}

function generateApplicationId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `APP-${datePart}-${randomPart}`;
}

function generateStaffId(uniqueHospitalId) {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const slug = String(uniqueHospitalId || 'HOSP')
    .replace(/[^A-Z0-9]+/gi, '_')
    .toLowerCase();
  return `staff_${slug}_${suffix}`;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPinCode(pinCode) {
  return typeof pinCode === 'string' && /^\d{6}$/.test(pinCode.trim());
}

function isValidPhone(phone) {
  return typeof phone === 'string' && /^[+\d\s()-]{8,18}$/.test(phone.trim());
}

async function listApplicationsRaw() {
  const client = getDynamoDocClient();
  if (client) {
    try {
      const res = await client.send(
        new ScanCommand({ TableName: config.aws.hospitalApplicationsTable })
      );
      return (res.Items || []).map((item) => createHospitalApplicationRecord(item));
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        throw err;
      }
    }
  }

  return Array.from(memoryApplications.values());
}

async function getApplicationRaw(applicationId) {
  if (!applicationId) return null;
  const client = getDynamoDocClient();
  if (client) {
    try {
      const res = await client.send(
        new GetCommand({
          TableName: config.aws.hospitalApplicationsTable,
          Key: { applicationId },
        })
      );
      return res.Item ? createHospitalApplicationRecord(res.Item) : null;
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        throw err;
      }
    }
  }

  return memoryApplications.get(applicationId) || null;
}

/**
 * Atomically increments the per-state hospital counter in DynamoDB (HospitalIdCounters).
 * Ensures globally unique sequential IDs (e.g. JS-HOSP-BIH-0001) even under concurrent approvals.
 */
async function nextUniqueHospitalId(stateName) {
  const stateCode = getStateCode(stateName);
  const client = getDynamoDocClient();

  if (client) {
    try {
      const counterRes = await client.send(
        new UpdateCommand({
          TableName: config.aws.hospitalIdCountersTable,
          Key: { stateCode },
          UpdateExpression: 'ADD #counter :inc',
          ExpressionAttributeNames: { '#counter': 'counter' },
          ExpressionAttributeValues: { ':inc': 1 },
          ReturnValues: 'UPDATED_NEW',
        })
      );
      const seq = Number(counterRes.Attributes?.counter ?? 1);
      return {
        stateCode,
        counter: seq,
        uniqueHospitalId: formatUniqueHospitalId(stateCode, seq),
      };
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        throw err;
      }
    }
  }

  const next = (memoryCounters.get(stateCode) || 0) + 1;
  memoryCounters.set(stateCode, next);
  return {
    stateCode,
    counter: next,
    uniqueHospitalId: formatUniqueHospitalId(stateCode, next),
  };
}

/**
 * Validates and submits a new Hospital Registration application.
 * Saves to HospitalApplications with status = PENDING.
 * Never creates an active Hospitals record or active HospitalStaff account until Admin approval.
 */
async function submitHospitalApplication(payload = {}) {
  const hospitalName = String(payload.hospitalName || '').trim();
  const hospitalType = String(payload.hospitalType || '').trim();
  const registrationNumber = String(payload.registrationNumber || '').trim().toUpperCase();
  const address = String(payload.address || '').trim();
  const district = String(payload.district || '').trim();
  const state = String(payload.state || '').trim();
  const pinCode = String(payload.pinCode || '').trim();
  const contactPerson = String(payload.contactPerson || '').trim();
  const designation = String(payload.designation || '').trim();
  const officialEmail = String(payload.officialEmail || '').trim().toLowerCase();
  const contactNumber = String(payload.contactNumber || '').trim();
  const initialStaffName = String(payload.initialStaffName || '').trim();
  const initialStaffEmail = String(payload.initialStaffEmail || '').trim().toLowerCase();
  const password = typeof payload.password === 'string' ? payload.password : '';
  const confirmPassword = typeof payload.confirmPassword === 'string' ? payload.confirmPassword : '';

  if (hospitalName.length < 3) {
    throw new RegistrationError(400, 'invalid_hospital_name', 'Official hospital name is required (min 3 characters).');
  }
  if (!hospitalType) {
    throw new RegistrationError(400, 'invalid_hospital_type', 'Hospital type is required.');
  }
  if (registrationNumber.length < 4) {
    throw new RegistrationError(
      400,
      'invalid_registration_number',
      'Valid hospital registration/license number is required.'
    );
  }
  if (address.length < 5) {
    throw new RegistrationError(400, 'invalid_address', 'Complete hospital address is required.');
  }
  if (!district) {
    throw new RegistrationError(400, 'invalid_district', 'District is required.');
  }
  if (!state) {
    throw new RegistrationError(400, 'invalid_state', 'State is required.');
  }
  if (!isValidPinCode(pinCode)) {
    throw new RegistrationError(400, 'invalid_pin_code', 'PIN code must be a valid 6-digit number.');
  }
  if (contactPerson.length < 2) {
    throw new RegistrationError(400, 'invalid_contact_person', 'Authorized representative full name is required.');
  }
  if (!designation) {
    throw new RegistrationError(400, 'invalid_designation', 'Authorized representative designation is required.');
  }
  if (!isValidEmail(officialEmail)) {
    throw new RegistrationError(400, 'invalid_official_email', 'A valid official hospital email address is required.');
  }
  if (!isValidPhone(contactNumber)) {
    throw new RegistrationError(400, 'invalid_contact_number', 'A valid contact number is required.');
  }
  if (initialStaffName.length < 2) {
    throw new RegistrationError(400, 'invalid_staff_name', 'Initial hospital administrator name is required.');
  }
  if (!isValidEmail(initialStaffEmail)) {
    throw new RegistrationError(400, 'invalid_staff_email', 'A valid initial staff email address is required.');
  }
  if (password.length < 8) {
    throw new RegistrationError(
      400,
      'weak_password',
      'Password must be at least 8 characters long.'
    );
  }
  if (password !== confirmPassword) {
    throw new RegistrationError(400, 'password_mismatch', 'Password and Confirm Password do not match.');
  }

  // Optional GPS coordinates validation
  let coordinates = null;
  if (payload.coordinates && (payload.coordinates.lat !== '' || payload.coordinates.lng !== '')) {
    const lat = Number(payload.coordinates.lat);
    const lng = Number(payload.coordinates.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new RegistrationError(
        400,
        'invalid_coordinates',
        'GPS coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).'
      );
    }
    coordinates = { lat, lng };
  }

  // Sanitize verification documents
  let registrationCertificate = null;
  let governmentAuthorization = null;
  let otherDocuments = [];
  try {
    const rawDocs = payload.documents || {};
    registrationCertificate = sanitizeDocument(
      rawDocs.registrationCertificate,
      'registration_certificate'
    );
    governmentAuthorization = sanitizeDocument(
      rawDocs.governmentAuthorization,
      'government_authorization'
    );
    if (Array.isArray(rawDocs.otherDocuments)) {
      otherDocuments = rawDocs.otherDocuments
        .slice(0, 5)
        .map((d) => sanitizeDocument(d, 'other'))
        .filter(Boolean);
    }
  } catch (err) {
    throw new RegistrationError(400, 'invalid_document', err.message);
  }

  if (!registrationCertificate) {
    throw new RegistrationError(
      400,
      'missing_registration_certificate',
      'Hospital registration certificate document is required.'
    );
  }

  // Check duplicate hospital registrations & duplicate staff emails safely
  const existingApps = await listApplicationsRaw();
  const duplicateReg = existingApps.find(
    (app) =>
      app.status !== 'REJECTED' &&
      app.registrationNumber === registrationNumber
  );
  if (duplicateReg) {
    throw new RegistrationError(
      409,
      'duplicate_registration_number',
      `A ${duplicateReg.status.toLowerCase()} application already exists for registration number ${registrationNumber}.`
    );
  }

  const duplicateAppStaff = existingApps.find(
    (app) =>
      app.status !== 'REJECTED' &&
      app.initialStaffEmail === initialStaffEmail
  );
  if (duplicateAppStaff) {
    throw new RegistrationError(
      409,
      'duplicate_staff_email',
      'This staff email address is already linked to an active or pending hospital application.'
    );
  }

  const existingStaff = await findStaffByIdentifier(initialStaffEmail);
  if (existingStaff) {
    throw new RegistrationError(
      409,
      'duplicate_staff_email',
      'This staff email address is already registered with an existing hospital.'
    );
  }

  const passwordHash = await hashPassword(password);
  const applicationId = generateApplicationId();
  const nowIso = new Date().toISOString();

  const record = createHospitalApplicationRecord({
    applicationId,
    hospitalName,
    hospitalType,
    registrationNumber,
    address,
    district,
    state,
    pinCode,
    coordinates,
    contactPerson,
    designation,
    officialEmail,
    contactNumber,
    documents: {
      registrationCertificate,
      governmentAuthorization,
      otherDocuments,
    },
    initialStaffEmail,
    initialStaffName,
    passwordHash,
    status: 'PENDING',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new PutCommand({
          TableName: config.aws.hospitalApplicationsTable,
          Item: record,
          ConditionExpression: 'attribute_not_exists(applicationId)',
        })
      );
    } catch (err) {
      if (err?.name === 'ConditionalCheckFailedException') {
        throw new RegistrationError(409, 'duplicate_application_id', 'Please retry submitting your application.');
      }
      throw err;
    }
  } else {
    memoryApplications.set(record.applicationId, record);
  }

  return toSafeApplicationResponse(record);
}

/**
 * Lists hospital applications for the JeevanSetu Admin Portal, optionally filtered by status.
 */
async function listHospitalApplications(statusFilter = 'ALL') {
  const normalizedFilter = String(statusFilter || 'ALL').trim().toUpperCase();
  const all = await listApplicationsRaw();

  const counts = {
    ALL: all.length,
    PENDING: all.filter((a) => a.status === 'PENDING').length,
    APPROVED: all.filter((a) => a.status === 'APPROVED').length,
    REJECTED: all.filter((a) => a.status === 'REJECTED').length,
  };

  const filtered =
    normalizedFilter !== 'ALL' && APPLICATION_STATUSES.includes(normalizedFilter)
      ? all.filter((a) => a.status === normalizedFilter)
      : all;

  filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    applications: filtered.map(toSafeApplicationResponse),
    counts,
  };
}

async function getHospitalApplicationById(applicationId) {
  const app = await getApplicationRaw(applicationId);
  return toSafeApplicationResponse(app);
}

/**
 * Approves a PENDING hospital application:
 *  1. Atomically increments HospitalIdCounters for the hospital's stateCode (JS-HOSP-BIH-0001).
 *  2. Atomically writes approved hospital (Hospitals), active ADMIN staff (HospitalStaff),
 *     and updates HospitalApplications.status -> APPROVED via DynamoDB TransactWriteCommand.
 */
async function approveHospitalApplication(applicationId, adminUser) {
  const application = await getApplicationRaw(applicationId);
  if (!application) {
    throw new RegistrationError(404, 'application_not_found', 'Hospital application not found.');
  }
  if (application.status !== 'PENDING') {
    throw new RegistrationError(
      409,
      'application_already_reviewed',
      `Application ${applicationId} has already been ${application.status.toLowerCase()}.`
    );
  }

  // Re-verify staff email is not already active before approving
  const existingStaff = await findStaffByIdentifier(application.initialStaffEmail);
  if (existingStaff) {
    throw new RegistrationError(
      409,
      'duplicate_staff_email',
      'Cannot approve: initial staff email is already assigned to another active hospital account.'
    );
  }

  const { uniqueHospitalId } = await nextUniqueHospitalId(application.state);
  const hospitalId = uniqueHospitalId;
  const staffId = generateStaffId(uniqueHospitalId);
  const nowIso = new Date().toISOString();
  const fullAddress = `${application.address}, ${application.district}, ${application.state} - ${application.pinCode}`;
  const lat = application.coordinates?.lat ?? 25.5941;
  const lng = application.coordinates?.lng ?? 85.1376;

  // Build Hospitals table item compatible with CONTRACT.md + auth fields
  const hospitalDynamoItem = normalizeHospital({
    hospitalId,
    uniqueHospitalId,
    name: application.hospitalName,
    hospitalName: application.hospitalName,
    hospitalType: application.hospitalType,
    registrationNumber: application.registrationNumber,
    address: fullAddress,
    district: application.district,
    state: application.state,
    pinCode: application.pinCode,
    location: {
      lat,
      lng,
      city: application.district,
    },
    lat,
    lng,
    phone: application.contactNumber,
    receptionPhone: application.contactNumber,
    officialEmail: application.officialEmail,
    status: 'ACTIVE',
    verified: true,
    applicationId: application.applicationId,
    approvedAt: nowIso,
    approvedBy: adminUser?.email || 'admin',
    createdAt: nowIso,
    lastUpdated: nowIso,
    lockedBeds: [],
    allocatedBeds: [],
    specialties: {
      cardiac: { bedsAvailable: 2, doctorsOnDuty: 2, waiting: 0 },
      neuro: { bedsAvailable: 2, doctorsOnDuty: 1, waiting: 0 },
      trauma: { bedsAvailable: 4, doctorsOnDuty: 2, waiting: 0 },
      respiratory: { bedsAvailable: 2, doctorsOnDuty: 1, waiting: 0 },
    },
  });

  const staffRecord = createHospitalStaffRecord({
    staffId,
    hospitalId,
    name: application.initialStaffName,
    email: application.initialStaffEmail,
    passwordHash: application.passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: nowIso,
  });

  const registeredHospitalRecord = createHospitalRecord({
    hospitalId,
    hospitalName: application.hospitalName,
    uniqueHospitalId,
    address: fullAddress,
    location: { lat, lng, city: application.district },
    phone: application.contactNumber,
    status: 'ACTIVE',
    createdAt: nowIso,
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: config.aws.hospitalsTable,
                Item: hospitalDynamoItem,
                ConditionExpression: 'attribute_not_exists(hospitalId)',
              },
            },
            {
              Put: {
                TableName: config.aws.hospitalStaffTable,
                Item: staffRecord,
                ConditionExpression: 'attribute_not_exists(staffId)',
              },
            },
            {
              Update: {
                TableName: config.aws.hospitalApplicationsTable,
                Key: { applicationId },
                UpdateExpression:
                  'SET #status = :approved, approvedHospitalId = :hid, approvedUniqueHospitalId = :uid, reviewedAt = :now, reviewedBy = :by, updatedAt = :now, rejectionReason = :nullVal',
                ConditionExpression: '#status = :pending',
                ExpressionAttributeNames: { '#status': 'status' },
                ExpressionAttributeValues: {
                  ':approved': 'APPROVED',
                  ':pending': 'PENDING',
                  ':hid': hospitalId,
                  ':uid': uniqueHospitalId,
                  ':now': nowIso,
                  ':by': adminUser?.email || 'admin',
                  ':nullVal': null,
                },
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err?.name === 'TransactionCanceledException') {
        throw new RegistrationError(
          409,
          'transaction_conflict',
          'Approval could not be completed because the application or hospital record was modified concurrently.'
        );
      }
      throw err;
    }
  } else {
    // Keep in-memory state consistent atomically
    await registerApprovedHospitalAndStaff({
      hospital: registeredHospitalRecord,
      staff: staffRecord,
    });
    registerApprovedHospitalInMemory(hospitalDynamoItem);

    const updatedApp = {
      ...application,
      status: 'APPROVED',
      approvedHospitalId: hospitalId,
      approvedUniqueHospitalId: uniqueHospitalId,
      reviewedAt: nowIso,
      reviewedBy: adminUser?.email || 'admin',
      rejectionReason: null,
      updatedAt: nowIso,
    };
    memoryApplications.set(applicationId, updatedApp);
  }

  const finalApp = await getHospitalApplicationById(applicationId);
  return {
    application: finalApp,
    uniqueHospitalId,
    hospitalId,
    activatedStaff: {
      staffId: staffRecord.staffId,
      name: staffRecord.name,
      email: staffRecord.email,
      role: staffRecord.role,
      status: staffRecord.status,
      hospitalId: staffRecord.hospitalId,
    },
  };
}

/**
 * Rejects a PENDING hospital application with a mandatory rejection reason.
 */
async function rejectHospitalApplication(applicationId, rejectionReason, adminUser) {
  const cleanReason = String(rejectionReason || '').trim();
  if (cleanReason.length < 5) {
    throw new RegistrationError(
      400,
      'invalid_rejection_reason',
      'Please provide a clear rejection reason (minimum 5 characters).'
    );
  }

  const application = await getApplicationRaw(applicationId);
  if (!application) {
    throw new RegistrationError(404, 'application_not_found', 'Hospital application not found.');
  }
  if (application.status !== 'PENDING') {
    throw new RegistrationError(
      409,
      'application_already_reviewed',
      `Application ${applicationId} has already been ${application.status.toLowerCase()}.`
    );
  }

  const nowIso = new Date().toISOString();
  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: config.aws.hospitalApplicationsTable,
          Key: { applicationId },
          UpdateExpression:
            'SET #status = :rejected, rejectionReason = :reason, reviewedAt = :now, reviewedBy = :by, updatedAt = :now',
          ConditionExpression: '#status = :pending',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':rejected': 'REJECTED',
            ':pending': 'PENDING',
            ':reason': cleanReason,
            ':now': nowIso,
            ':by': adminUser?.email || 'admin',
          },
        })
      );
    } catch (err) {
      if (err?.name === 'ConditionalCheckFailedException') {
        throw new RegistrationError(
          409,
          'application_already_reviewed',
          'Application was already reviewed by another administrator.'
        );
      }
      throw err;
    }
  } else {
    memoryApplications.set(applicationId, {
      ...application,
      status: 'REJECTED',
      rejectionReason: cleanReason,
      reviewedAt: nowIso,
      reviewedBy: adminUser?.email || 'admin',
      updatedAt: nowIso,
    });
  }

  return getHospitalApplicationById(applicationId);
}

/**
 * Directly registers a hospital and activates its initial staff account immediately
 * without requiring manual admin approval.
 * Uses an atomic DynamoDB counter (HospitalIdCounters) for unique Hospital IDs
 * and TransactWriteCommand to persist Hospitals + HospitalStaff consistently.
 */
async function registerHospitalDirectly(payload = {}) {
  const hospitalName = String(payload.hospitalName || '').trim();
  const hospitalType = String(payload.hospitalType || '').trim();
  const registrationNumber = String(payload.registrationNumber || '').trim().toUpperCase();
  const address = String(payload.address || '').trim();
  const district = String(payload.district || '').trim();
  const state = String(payload.state || '').trim();
  const pinCode = String(payload.pinCode || '').trim();
  const contactPerson = String(payload.contactPerson || '').trim();
  const designation = String(payload.designation || '').trim();
  const officialEmail = String(payload.officialEmail || '').trim().toLowerCase();
  const contactNumber = String(payload.contactNumber || '').trim();
  const initialStaffName = String(payload.initialStaffName || payload.contactPerson || '').trim();
  const initialStaffEmail = String(payload.initialStaffEmail || '').trim().toLowerCase();
  const password = typeof payload.password === 'string' ? payload.password : '';
  const confirmPassword = typeof payload.confirmPassword === 'string' ? payload.confirmPassword : '';

  if (hospitalName.length < 3) {
    throw new RegistrationError(400, 'invalid_hospital_name', 'Official hospital name is required (min 3 characters).');
  }
  if (!hospitalType) {
    throw new RegistrationError(400, 'invalid_hospital_type', 'Hospital type is required.');
  }
  if (registrationNumber.length < 4) {
    throw new RegistrationError(
      400,
      'invalid_registration_number',
      'Valid hospital registration/license number is required.'
    );
  }
  if (address.length < 5) {
    throw new RegistrationError(400, 'invalid_address', 'Complete hospital address is required.');
  }
  if (!district) {
    throw new RegistrationError(400, 'invalid_district', 'District is required.');
  }
  if (!state) {
    throw new RegistrationError(400, 'invalid_state', 'State is required.');
  }
  if (!isValidPinCode(pinCode)) {
    throw new RegistrationError(400, 'invalid_pin_code', 'PIN code must be a valid 6-digit number.');
  }
  if (contactPerson.length < 2) {
    throw new RegistrationError(400, 'invalid_contact_person', 'Contact person name is required.');
  }
  if (!isValidEmail(officialEmail)) {
    throw new RegistrationError(400, 'invalid_official_email', 'A valid official hospital email address is required.');
  }
  if (!isValidPhone(contactNumber)) {
    throw new RegistrationError(400, 'invalid_contact_number', 'A valid contact number is required.');
  }
  if (!isValidEmail(initialStaffEmail)) {
    throw new RegistrationError(400, 'invalid_staff_email', 'A valid staff login email address is required.');
  }
  if (password.length < 8) {
    throw new RegistrationError(400, 'weak_password', 'Password must be at least 8 characters long.');
  }
  if (confirmPassword !== '' && password !== confirmPassword) {
    throw new RegistrationError(400, 'password_mismatch', 'Password and Confirm Password do not match.');
  }

  let coordinates = null;
  if (payload.coordinates && (payload.coordinates.lat !== '' || payload.coordinates.lng !== '')) {
    const lat = Number(payload.coordinates.lat);
    const lng = Number(payload.coordinates.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new RegistrationError(
        400,
        'invalid_coordinates',
        'GPS coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).'
      );
    }
    coordinates = { lat, lng };
  }

  // Prevent duplicate hospital registration numbers and duplicate staff emails
  const existingApps = await listApplicationsRaw();
  const duplicateReg = existingApps.find(
    (app) => app.status !== 'REJECTED' && app.registrationNumber === registrationNumber
  );
  if (duplicateReg) {
    throw new RegistrationError(
      409,
      'duplicate_registration_number',
      `A hospital is already registered with license number ${registrationNumber}.`
    );
  }

  const existingStaff = await findStaffByIdentifier(initialStaffEmail);
  if (existingStaff) {
    throw new RegistrationError(
      409,
      'duplicate_staff_email',
      'This staff email address is already registered with an existing hospital.'
    );
  }

  const passwordHash = await hashPassword(password);
  const { uniqueHospitalId } = await nextUniqueHospitalId(state);
  const hospitalId = uniqueHospitalId;
  const staffId = generateStaffId(uniqueHospitalId);
  const applicationId = generateApplicationId();
  const nowIso = new Date().toISOString();
  const fullAddress = `${address}, ${district}, ${state} - ${pinCode}`;
  const lat = coordinates?.lat ?? 25.5941;
  const lng = coordinates?.lng ?? 85.1376;

  const hospitalDynamoItem = normalizeHospital({
    hospitalId,
    uniqueHospitalId,
    name: hospitalName,
    hospitalName,
    hospitalType,
    registrationNumber,
    address: fullAddress,
    district,
    state,
    pinCode,
    location: { lat, lng, city: district },
    lat,
    lng,
    phone: contactNumber,
    receptionPhone: contactNumber,
    officialEmail,
    contactPerson,
    designation,
    status: 'ACTIVE',
    verified: true,
    applicationId,
    createdAt: nowIso,
    lastUpdated: nowIso,
    lockedBeds: [],
    allocatedBeds: [],
    specialties: {
      cardiac: { bedsAvailable: 2, doctorsOnDuty: 2, waiting: 0 },
      neuro: { bedsAvailable: 2, doctorsOnDuty: 1, waiting: 0 },
      trauma: { bedsAvailable: 4, doctorsOnDuty: 2, waiting: 0 },
      respiratory: { bedsAvailable: 2, doctorsOnDuty: 1, waiting: 0 },
    },
  });

  const staffRecord = createHospitalStaffRecord({
    staffId,
    hospitalId,
    name: initialStaffName || contactPerson,
    email: initialStaffEmail,
    passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: nowIso,
  });

  const registeredHospitalRecord = createHospitalRecord({
    hospitalId,
    hospitalName,
    uniqueHospitalId,
    address: fullAddress,
    location: { lat, lng, city: district },
    phone: contactNumber,
    status: 'ACTIVE',
    createdAt: nowIso,
  });

  const appRecord = createHospitalApplicationRecord({
    applicationId,
    hospitalName,
    hospitalType,
    registrationNumber,
    address,
    district,
    state,
    pinCode,
    coordinates,
    contactPerson,
    designation: designation || 'Authorized Representative',
    officialEmail,
    contactNumber,
    documents: {
      registrationCertificate: null,
      governmentAuthorization: null,
      otherDocuments: [],
    },
    initialStaffEmail,
    initialStaffName: initialStaffName || contactPerson,
    passwordHash,
    status: 'APPROVED',
    createdAt: nowIso,
    updatedAt: nowIso,
    reviewedAt: nowIso,
    reviewedBy: 'AUTO_REGISTRATION',
    approvedHospitalId: hospitalId,
    approvedUniqueHospitalId: uniqueHospitalId,
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: config.aws.hospitalsTable,
                Item: hospitalDynamoItem,
                ConditionExpression: 'attribute_not_exists(hospitalId)',
              },
            },
            {
              Put: {
                TableName: config.aws.hospitalStaffTable,
                Item: staffRecord,
                ConditionExpression: 'attribute_not_exists(staffId)',
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err?.name === 'TransactionCanceledException') {
        throw new RegistrationError(
          409,
          'transaction_conflict',
          'Registration could not be completed due to a conflicting record. Please try again.'
        );
      }
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
        await registerApprovedHospitalAndStaff({
          hospital: registeredHospitalRecord,
          staff: staffRecord,
        });
        registerApprovedHospitalInMemory(hospitalDynamoItem);
        memoryApplications.set(applicationId, appRecord);
      } else {
        throw err;
      }
    }
  } else {
    await registerApprovedHospitalAndStaff({
      hospital: registeredHospitalRecord,
      staff: staffRecord,
    });
    registerApprovedHospitalInMemory(hospitalDynamoItem);
    memoryApplications.set(applicationId, appRecord);
  }

  return {
    registered: true,
    hospitalId,
    uniqueHospitalId,
    hospitalName,
    staffEmail: initialStaffEmail,
    status: 'ACTIVE',
    message: 'Your hospital has been successfully registered with JeevanSetu!',
  };
}

module.exports = {
  RegistrationError,
  registerHospitalDirectly,
  submitHospitalApplication,
  listHospitalApplications,
  getHospitalApplicationById,
  approveHospitalApplication,
  rejectHospitalApplication,
  nextUniqueHospitalId,
  resetRegistrationStore,
};
