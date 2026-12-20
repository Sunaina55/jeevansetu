const APPLICATION_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'REJECTED']);

const HOSPITAL_TYPES = Object.freeze([
  'Government Hospital',
  'Private Multispeciality Hospital',
  'Trust / Charitable Hospital',
  'Medical College & Hospital',
  'Emergency & Trauma Centre',
  'Specialty Clinic / Nursing Home',
]);

const ALLOWED_DOCUMENT_TYPES = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024; // 2 MB per document for safe payload handling

function sanitizeDocument(doc, defaultCategory) {
  if (!doc || typeof doc !== 'object') return null;
  const fileName = String(doc.fileName || '').trim().slice(0, 180);
  const mimeType = String(doc.mimeType || '').trim().toLowerCase();
  const sizeBytes = Number(doc.sizeBytes || 0);
  const category = String(doc.category || defaultCategory || 'other').trim();
  const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl : '';
  const storageKey = typeof doc.storageKey === 'string' ? doc.storageKey : '';

  if (!fileName) return null;
  if (mimeType && !ALLOWED_DOCUMENT_TYPES.includes(mimeType)) {
    throw new Error(`Unsupported file type "${mimeType}" for ${fileName}. Allowed: PDF, JPG, PNG, WebP.`);
  }
  if (Number.isFinite(sizeBytes) && sizeBytes > MAX_DOCUMENT_BYTES) {
    throw new Error(`File "${fileName}" exceeds the 2 MB upload limit.`);
  }

  // Validate dataUrl prefix if inline upload is provided (when no S3 bucket is configured)
  if (dataUrl && !/^data:(application\/pdf|image\/(jpeg|jpg|png|webp));base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    throw new Error(`Invalid uploaded file encoding for "${fileName}".`);
  }

  return {
    category,
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? Math.round(sizeBytes) : 0,
    uploadedAt: doc.uploadedAt || new Date().toISOString(),
    ...(storageKey ? { storageKey } : {}),
    ...(dataUrl ? { dataUrl } : {}),
  };
}

/**
 * Creates a validated HospitalApplications DynamoDB record.
 * Partition key: applicationId
 * Never stores a plain-text password — callers must supply scrypt passwordHash.
 */
function createHospitalApplicationRecord({
  applicationId,
  hospitalName,
  hospitalType,
  registrationNumber,
  address,
  district,
  state,
  pinCode,
  coordinates = null,
  contactPerson,
  designation,
  officialEmail,
  contactNumber,
  documents = {},
  initialStaffEmail,
  initialStaffName,
  passwordHash,
  status = 'PENDING',
  createdAt = new Date().toISOString(),
  updatedAt = createdAt,
  reviewedAt = null,
  reviewedBy = null,
  rejectionReason = null,
  approvedHospitalId = null,
  approvedUniqueHospitalId = null,
}) {
  if (!applicationId || typeof applicationId !== 'string') {
    throw new Error('applicationId is required.');
  }
  if (!hospitalName || typeof hospitalName !== 'string') {
    throw new Error('hospitalName is required.');
  }
  if (!registrationNumber || typeof registrationNumber !== 'string') {
    throw new Error('registrationNumber is required.');
  }
  if (!passwordHash || typeof passwordHash !== 'string' || !passwordHash.startsWith('scrypt$')) {
    throw new Error('A valid scrypt passwordHash is required.');
  }
  const normalizedStatus = String(status || 'PENDING').toUpperCase();
  if (!APPLICATION_STATUSES.includes(normalizedStatus)) {
    throw new Error(`Invalid application status: ${status}`);
  }

  return {
    applicationId: applicationId.trim(),
    hospitalName: hospitalName.trim(),
    hospitalType: String(hospitalType || 'Private Multispeciality Hospital').trim(),
    registrationNumber: registrationNumber.trim().toUpperCase(),
    address: String(address || '').trim(),
    district: String(district || '').trim(),
    state: String(state || '').trim(),
    pinCode: String(pinCode || '').trim(),
    coordinates:
      coordinates &&
      Number.isFinite(Number(coordinates.lat)) &&
      Number.isFinite(Number(coordinates.lng))
        ? {
            lat: Number(Number(coordinates.lat).toFixed(6)),
            lng: Number(Number(coordinates.lng).toFixed(6)),
          }
        : null,
    contactPerson: String(contactPerson || '').trim(),
    designation: String(designation || '').trim(),
    officialEmail: String(officialEmail || '').trim().toLowerCase(),
    contactNumber: String(contactNumber || '').trim(),
    documents: {
      registrationCertificate: documents.registrationCertificate || null,
      governmentAuthorization: documents.governmentAuthorization || null,
      otherDocuments: Array.isArray(documents.otherDocuments) ? documents.otherDocuments : [],
    },
    initialStaffEmail: String(initialStaffEmail || '').trim().toLowerCase(),
    initialStaffName: String(initialStaffName || '').trim(),
    passwordHash,
    status: normalizedStatus,
    createdAt,
    updatedAt,
    reviewedAt,
    reviewedBy,
    rejectionReason,
    approvedHospitalId,
    approvedUniqueHospitalId,
  };
}

/**
 * Strips passwordHash before returning an application to Admin or Applicant API clients.
 */
function toSafeApplicationResponse(record) {
  if (!record) return null;
  const { passwordHash: _omitted, ...safe } = record;
  return safe;
}

module.exports = {
  APPLICATION_STATUSES,
  HOSPITAL_TYPES,
  ALLOWED_DOCUMENT_TYPES,
  MAX_DOCUMENT_BYTES,
  sanitizeDocument,
  createHospitalApplicationRecord,
  toSafeApplicationResponse,
};
