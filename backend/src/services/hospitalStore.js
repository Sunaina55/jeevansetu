const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const {
  TABLE_NAMES,
  getBedPartitionKeyName,
  getDynamoDocClient,
  getHospitalSortKeyName,
  isDynamoConnectivityError,
  markDynamoUnavailable,
} = require('../config/dynamoClient');
const {
  GOVT_HOSPITALS_BY_CITY,
  canonicalizeCity,
  generateNinId,
} = require('../data/govtHospitalsSeed');
const {
  assignBookingToUser,
  assignWaitlistToUser,
  clearUserBookingLink,
} = require('./userService');

const MOCK_DATA_PATH = path.resolve(__dirname, '../../../ai-seed/mockData.json');
const VALID_SPECIALTIES = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const VALID_BED_TYPES = ['emergency', 'icu', 'normal'];
const BED_POOL_SIZES = [10, 15, 20];
const BED_TYPE_LABELS = {
  emergency: 'Emergency',
  icu: 'ICU',
  normal: 'Normal Ward',
};

const LOCK_DURATION_MS = 20 * 60 * 1000; // 20 minutes
const MAX_RADIUS_KM = 20;
const MAX_HOSPITALS_RETURNED = 15;
const BED_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function normalizeHospitalName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeCityKey(city) {
  return canonicalizeCity(city);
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

function deterministicHash(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function generateBedId() {
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += BED_ID_ALPHABET[bytes[i] % BED_ID_ALPHABET.length];
  }
  return `JS-${suffix}`;
}

function generateWaitlistToken(waitingNumber) {
  const suffix = 100 + ((waitingNumber * 37 + crypto.randomBytes(1)[0]) % 900);
  return `WL-${suffix}`;
}

function parseExpiryMs(expiresAt) {
  if (typeof expiresAt === 'number') {
    return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  }
  if (typeof expiresAt === 'string') {
    const parsed = Date.parse(expiresAt);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function buildDoctorCounts(NINId, declaredSpecialties = null) {
  const h = deterministicHash(String(NINId));
  // Ensure totalDoctors falls cleanly between 10 and 12
  const targetTotal = 10 + (h % 3); // 10, 11, or 12
  const activeSet = Array.isArray(declaredSpecialties)
    ? new Set(declaredSpecialties.map((s) => String(s).toLowerCase()))
    : null;

  const weights = {
    cardiac: !activeSet || activeSet.has('cardiac') ? 3 : 2,
    neuro: !activeSet || activeSet.has('neuro') ? 3 : 2,
    trauma: !activeSet || activeSet.has('trauma') ? 3 : 2,
    respiratory: 0,
  };
  weights.respiratory = Math.max(2, targetTotal - weights.cardiac - weights.neuro - weights.trauma);
  const sum = weights.cardiac + weights.neuro + weights.trauma + weights.respiratory;
  if (sum !== targetTotal) {
    weights.trauma += targetTotal - sum;
  }

  return {
    doctors: weights,
    totalDoctors:
      weights.cardiac + weights.neuro + weights.trauma + weights.respiratory,
  };
}

/**
 * Seeds beds ONCE for a hospital using totalBeds in [10, 15, 20] and exact 1:1:3 ratio:
 *   10 -> 2 E (E-01..E-02), 2 I (I-03..I-04), 6 N (N-05..N-10)
 *   15 -> 3 E (E-01..E-03), 3 I (I-04..I-06), 9 N (N-07..N-15)
 *   20 -> 4 E (E-01..E-04), 4 I (I-05..E-08), 12 N (N-09..N-20)
 */
function buildInitialBedsForHospital({
  NINId,
  city,
  hospitalId = '',
  totalBedsOverride = null,
  seedSpecialties = null,
  seedAllAvailable = false,
}) {
  const hash = deterministicHash(String(NINId));
  const totalBeds =
    totalBedsOverride && BED_POOL_SIZES.includes(totalBedsOverride)
      ? totalBedsOverride
      : BED_POOL_SIZES[hash % BED_POOL_SIZES.length];

  const emergencyCount = Math.floor(totalBeds / 5);
  const icuCount = Math.floor(totalBeds / 5);
  const normalizedCity = normalizeCityKey(city);

  const zeroSpecs = new Set();
  if (!seedAllAvailable && seedSpecialties && !Array.isArray(seedSpecialties)) {
    for (const sp of VALID_SPECIALTIES) {
      if (Number(seedSpecialties?.[sp]?.bedsAvailable ?? 1) <= 0) {
        zeroSpecs.add(sp);
      }
    }
  }

  // Deterministically make a minority of non-SSKM facilities have 0 ICU or 0 Emergency for waitlist demos
  const forceFullEmergency =
    !seedAllAvailable && !String(hospitalId).startsWith('hosp_') && hash % 7 === 0;
  const forceFullIcu =
    !seedAllAvailable && !String(hospitalId).startsWith('hosp_') && hash % 5 === 1;

  const beds = [];
  const availableSpecsAssigned = new Set();

  for (let seq = 1; seq <= totalBeds; seq += 1) {
    let bedType = 'normal';
    let prefix = 'N';
    if (seq <= emergencyCount) {
      bedType = 'emergency';
      prefix = 'E';
    } else if (seq <= emergencyCount + icuCount) {
      bedType = 'icu';
      prefix = 'I';
    }

    const bed_id = `${prefix}-${String(seq).padStart(2, '0')}`;
    const specialty = VALID_SPECIALTIES[(seq - 1) % VALID_SPECIALTIES.length];

    let isAllocated = false;
    if (!seedAllAvailable) {
      if (zeroSpecs.has(specialty)) {
        isAllocated = true;
      } else if (bedType === 'emergency' && forceFullEmergency) {
        isAllocated = true;
      } else if (bedType === 'icu' && forceFullIcu) {
        isAllocated = true;
      } else if (availableSpecsAssigned.has(specialty) && (seq + hash) % 4 === 0) {
        isAllocated = true;
      } else if (seq === totalBeds && beds.every((b) => !b.allocated)) {
        isAllocated = true;
      }
    }

    if (!isAllocated) {
      availableSpecsAssigned.add(specialty);
    }

    const isAvailable = !isAllocated;
    const dischargeTimeMins = isAllocated ? 10 + ((hash + seq * 13) % 51) : null;

    beds.push({
      NINId: String(NINId),
      bed_id,
      city: normalizedCity,
      bedType,
      specialty,
      available: isAvailable,
      locked: false,
      allocated: isAllocated,
      waiting: 0,
      dischargeTimeMins,
      patientId: null,
      userId: null,
      expiresAt: null,
    });
  }

  if (beds.every((b) => !b.available)) {
    const candidate = beds.find((b) => !zeroSpecs.has(b.specialty)) || beds[beds.length - 1];
    if (candidate) {
      candidate.available = true;
      candidate.allocated = false;
      candidate.locked = false;
      candidate.dischargeTimeMins = null;
    }
  }

  return beds;
}

/**
 * Derives hospital summary counts, bedTypes, specialties, lockedBeds, allocatedBeds,
 * waitlistQueue, and discharge timing strictly from JeevanSetu_Beds.
 */
function buildHospitalFromBeds(rawHospital, bedsList = []) {
  const NINId = String(rawHospital.NINId || rawHospital.NINid);
  const city = normalizeCityKey(rawHospital.city);
  const hash = deterministicHash(NINId);
  const beds = Array.isArray(bedsList) ? [...bedsList] : [];
  beds.sort((a, b) => String(a.bed_id).localeCompare(String(b.bed_id)));

  const doctorInfo = buildDoctorCounts(NINId, rawHospital.declaredSpecialties);
  const totalDoctors =
    typeof rawHospital.totalDoctors === 'number'
      ? rawHospital.totalDoctors
      : doctorInfo.totalDoctors;

  const totalBeds = beds.length > 0 ? beds.length : Number(rawHospital.totalBeds ?? 15);
  const availableCount = beds.filter((b) => b.available === true).length;
  const allocatedCount = beds.filter((b) => b.allocated === true).length;
  const lockedCount = beds.filter((b) => b.locked === true).length;

  const waitlistQueue = Array.isArray(rawHospital.waitlistQueue) ? rawHospital.waitlistQueue : [];
  const storedBedTypeWait = rawHospital.bedTypeWaiting || {};
  const storedSpecWait = rawHospital.specialtyWaiting || {};

  const bedTypes = {};
  for (let i = 0; i < VALID_BED_TYPES.length; i += 1) {
    const bt = VALID_BED_TYPES[i];
    const matching = beds.filter((b) => b.bedType === bt);
    const btAvail = matching.filter((b) => b.available === true).length;
    const queuedForBt = waitlistQueue.filter((q) => q.bedType === bt).length;
    const bedWaitingSum = matching.reduce((sum, b) => sum + Number(b.waiting ?? 0), 0);
    const rawWait = Number(storedBedTypeWait[bt] ?? bedWaitingSum);
    const btWaiting =
      btAvail > 0
        ? 0
        : Math.max(1, queuedForBt, bedWaitingSum, rawWait || 1 + ((hash >>> (i * 3)) % 3));

    bedTypes[bt] = {
      label: BED_TYPE_LABELS[bt],
      available: btAvail,
      waiting: btWaiting,
    };
  }

  const specialties = {};
  for (let i = 0; i < VALID_SPECIALTIES.length; i += 1) {
    const sp = VALID_SPECIALTIES[i];
    const matching = beds.filter((b) => (b.specialty || VALID_SPECIALTIES[i]) === sp);
    const spAvail = matching.filter((b) => b.available === true).length;
    const queuedForSp = waitlistQueue.filter((q) => q.specialty === sp).length;
    const rawWait = Number(storedSpecWait[sp] ?? 0);
    const spWaiting =
      spAvail > 0
        ? 0
        : Math.max(1, queuedForSp, rawWait || 1 + ((hash >>> (i * 2)) % 3));

    specialties[sp] = {
      bedsAvailable: spAvail,
      doctorsOnDuty: doctorInfo.doctors[sp],
      waiting: spWaiting,
    };
  }

  const lockedBeds = beds
    .filter((b) => b.locked === true)
    .map((b) => ({
      bedId: b.holdCode || b.bed_id,
      bed_id: b.bed_id,
      specialty: b.specialty || null,
      bedType: b.bedType,
      lockedAt: b.lockedAt || rawHospital.lastUpdated || new Date().toISOString(),
      expiresAt: b.expiresAt,
      patientId: b.patientId || null,
      userId: b.userId || null,
      status: 'LOCKED',
    }));

  const allocatedBeds = beds
    .filter((b) => b.allocated === true)
    .map((b) => ({
      bedId: b.holdCode || b.bed_id,
      bed_id: b.bed_id,
      specialty: b.specialty || null,
      bedType: b.bedType,
      lockedAt: b.lockedAt || undefined,
      allocatedAt: b.allocatedAt || rawHospital.lastUpdated || new Date().toISOString(),
      dischargeTimeMins: b.dischargeTimeMins ?? 45,
      patientId: b.patientId || null,
      userId: b.userId || null,
      status: 'ALLOCATED',
    }));

  const dischargeCandidates = beds
    .filter((b) => b.allocated === true && typeof b.dischargeTimeMins === 'number')
    .map((b) => b.dischargeTimeMins);
  const derivedNextDischarge =
    typeof rawHospital.staffNextDischargeOverride === 'number'
      ? rawHospital.staffNextDischargeOverride
      : dischargeCandidates.length > 0
        ? Math.min(...dischargeCandidates)
        : rawHospital.nextDischargeMins ?? 25;

  const waitingFromTypes = VALID_BED_TYPES.reduce(
    (sum, bt) => sum + Number(bedTypes[bt]?.waiting ?? 0),
    0
  );
  const bedWaitingTotal = beds.reduce((sum, b) => sum + Number(b.waiting ?? 0), 0);
  const derivedWaiting =
    typeof rawHospital.staffWaitingOverride === 'number'
      ? rawHospital.staffWaitingOverride
      : Math.max(waitlistQueue.length, bedWaitingTotal, waitingFromTypes);

  const effectiveAvailable =
    typeof rawHospital.staffAvailableOverride === 'number'
      ? rawHospital.staffAvailableOverride
      : availableCount;

  return {
    NINId,
    city,
    hospitalId: rawHospital.hospitalId || NINId,
    name: rawHospital.name,
    address: rawHospital.address || 'India',
    verified: true,
    lat: Number(rawHospital.lat),
    lng: Number(rawHospital.lng),
    phone: rawHospital.phone || '+91-108',
    receptionPhone: rawHospital.receptionPhone || rawHospital.phone || '+91-108',
    totalBeds,
    totalDoctors,
    available: effectiveAvailable,
    allocated: allocatedCount,
    locked: lockedCount,
    waiting: derivedWaiting,
    waitlistQueue,
    availableBeds: effectiveAvailable,
    waitingBeds: derivedWaiting,
    nextDischargeMins: derivedNextDischarge,
    bedTypes,
    specialties,
    lockedBeds,
    allocatedBeds,
    lastUpdated: rawHospital.lastUpdated || new Date().toISOString(),
  };
}

function toPersistedHospitalRecord(hospitalView) {
  const nin = String(hospitalView.NINId || hospitalView.NINid);
  return {
    city: normalizeCityKey(hospitalView.city),
    NINId: nin,
    NINid: nin,
    hospitalId: hospitalView.hospitalId,
    name: hospitalView.name,
    address: hospitalView.address,
    verified: true,
    lat: hospitalView.lat,
    lng: hospitalView.lng,
    phone: hospitalView.phone,
    receptionPhone: hospitalView.receptionPhone,
    totalBeds: hospitalView.totalBeds,
    totalDoctors: hospitalView.totalDoctors,
    available: hospitalView.available,
    allocated: hospitalView.allocated,
    locked: hospitalView.locked,
    waiting: hospitalView.waiting,
    waitlistQueue: Array.isArray(hospitalView.waitlistQueue) ? hospitalView.waitlistQueue : [],
    bedTypeWaiting: {
      emergency: hospitalView.bedTypes?.emergency?.waiting ?? 0,
      icu: hospitalView.bedTypes?.icu?.waiting ?? 0,
      normal: hospitalView.bedTypes?.normal?.waiting ?? 0,
    },
    specialtyWaiting: {
      cardiac: hospitalView.specialties?.cardiac?.waiting ?? 0,
      neuro: hospitalView.specialties?.neuro?.waiting ?? 0,
      trauma: hospitalView.specialties?.trauma?.waiting ?? 0,
      respiratory: hospitalView.specialties?.respiratory?.waiting ?? 0,
    },
    ...(typeof hospitalView.staffAvailableOverride === 'number'
      ? { staffAvailableOverride: hospitalView.staffAvailableOverride }
      : {}),
    ...(typeof hospitalView.staffWaitingOverride === 'number'
      ? { staffWaitingOverride: hospitalView.staffWaitingOverride }
      : {}),
    ...(typeof hospitalView.staffNextDischargeOverride === 'number'
      ? { staffNextDischargeOverride: hospitalView.staffNextDischargeOverride }
      : {}),
    lastUpdated: hospitalView.lastUpdated || new Date().toISOString(),
  };
}

function buildShelterForHospital(hospital) {
  return {
    lodgeId: `lodge_${hospital.hospitalId}`,
    hospitalId: hospital.hospitalId,
    NINId: hospital.NINId,
    name: `${String(hospital.name || 'Hospital').split(',')[0].slice(0, 28)} Attendant Shelter`,
    type: 'Shelter',
    address: hospital.address || 'India',
    distanceMeters: 280,
    pricePerNight: 0,
    phone: hospital.receptionPhone || hospital.phone || '+91-108',
    lat: Number((Number(hospital.lat) + 0.0015).toFixed(4)),
    lng: Number((Number(hospital.lng) + 0.0015).toFixed(4)),
  };
}

function loadStaticLodges() {
  try {
    const raw = JSON.parse(fs.readFileSync(MOCK_DATA_PATH, 'utf-8'));
    return raw.lodges || [];
  } catch {
    return [];
  }
}

function createGovtSeedRecords() {
  const hospitalsByNin = new Map();
  const bedsByNin = new Map();
  const idToNin = new Map();
  const lodges = [...loadStaticLodges()];
  const seenHospIds = new Set();

  // 1. Seed all 14 curated government hospital cities
  for (const [cityKey, entries] of Object.entries(GOVT_HOSPITALS_BY_CITY)) {
    const city = normalizeCityKey(cityKey);
    for (const entry of entries) {
      const NINId = generateNinId(city, entry.name);
      const hospitalId = entry.hospitalId || NINId;
      seenHospIds.add(hospitalId);

      const beds = buildInitialBedsForHospital({
        NINId,
        city,
        hospitalId,
        totalBedsOverride: entry.totalBeds,
      });

      const view = buildHospitalFromBeds(
        {
          NINId,
          city,
          hospitalId,
          name: entry.name,
          address: entry.address,
          lat: entry.lat,
          lng: entry.lng,
          phone: entry.phone,
          receptionPhone: entry.phone,
          declaredSpecialties: entry.specialties,
          waitlistQueue: [],
          lastUpdated: new Date().toISOString(),
        },
        beds
      );

      hospitalsByNin.set(NINId, toPersistedHospitalRecord(view));
      bedsByNin.set(NINId, beds);
      idToNin.set(NINId, NINId);
      idToNin.set(hospitalId, NINId);

      if (!lodges.some((l) => l.hospitalId === hospitalId)) {
        lodges.push(buildShelterForHospital(view));
      }
    }
  }

  // 2. Preserve legacy hosp_2..hosp_6 entries from mockData.json so existing staff auth tests continue working
  try {
    const mockRaw = JSON.parse(fs.readFileSync(MOCK_DATA_PATH, 'utf-8'));
    for (const item of mockRaw.hospitals || []) {
      if (seenHospIds.has(item.hospitalId)) continue;
      const city = 'kolkata';
      const NINId = generateNinId(city, item.name);
      if (hospitalsByNin.has(NINId)) continue;

      const beds = buildInitialBedsForHospital({
        NINId,
        city,
        hospitalId: item.hospitalId,
        totalBedsOverride: 15,
        seedSpecialties: item.specialties,
      });

      const view = buildHospitalFromBeds(
        {
          NINId,
          city,
          hospitalId: item.hospitalId,
          name: item.name,
          address: item.address || 'Kolkata, West Bengal',
          lat: item.lat,
          lng: item.lng,
          phone: item.phone,
          receptionPhone: item.phone,
          waitlistQueue: [],
          lastUpdated: item.lastUpdated || new Date().toISOString(),
        },
        beds
      );

      hospitalsByNin.set(NINId, toPersistedHospitalRecord(view));
      bedsByNin.set(NINId, beds);
      idToNin.set(NINId, NINId);
      idToNin.set(item.hospitalId, NINId);

      if (!lodges.some((l) => l.hospitalId === item.hospitalId)) {
        lodges.push(buildShelterForHospital(view));
      }
    }
  } catch {
    // Ignore missing mockData.json cleanly
  }

  return { hospitalsByNin, bedsByNin, idToNin, lodges };
}

let memoryStore = null;

function getMemoryStore() {
  if (!memoryStore) {
    memoryStore = createGovtSeedRecords();
  }
  return memoryStore;
}

function resetInMemoryStore() {
  memoryStore = createGovtSeedRecords();
}

function getLodgesForHospitals(hospitalsList) {
  const store = getMemoryStore();
  const ids = new Set(hospitalsList.map((h) => h.hospitalId));
  const result = [];
  const seen = new Set();

  for (const l of store.lodges) {
    if (ids.has(l.hospitalId) && !seen.has(l.lodgeId)) {
      seen.add(l.lodgeId);
      result.push({ ...l });
    }
  }

  // Ensure every returned hospital has at least one shelter entry
  for (const h of hospitalsList) {
    if (!result.some((l) => l.hospitalId === h.hospitalId)) {
      result.push(buildShelterForHospital(h));
    }
  }

  return result;
}

function indexHospitalInMemory(hospitalView, beds = []) {
  const store = getMemoryStore();
  const persisted = toPersistedHospitalRecord(hospitalView);
  store.hospitalsByNin.set(persisted.NINId, persisted);
  store.idToNin.set(persisted.NINId, persisted.NINId);
  store.idToNin.set(persisted.hospitalId, persisted.NINId);
  if (Array.isArray(beds) && beds.length > 0) {
    store.bedsByNin.set(persisted.NINId, beds.map((b) => ({ ...b })));
  }
  if (!store.lodges.some((l) => l.hospitalId === persisted.hospitalId)) {
    store.lodges.push(buildShelterForHospital(hospitalView));
  }
}

async function fetchBedsForHospitalDynamo(client, NINId) {
  const bedPk = getBedPartitionKeyName();
  const res = await client.send(
    new QueryCommand({
      TableName: TABLE_NAMES.BEDS,
      KeyConditionExpression: '#nin = :nin',
      ExpressionAttributeNames: { '#nin': bedPk },
      ExpressionAttributeValues: { ':nin': String(NINId) },
    })
  );
  return res.Items || [];
}

async function syncHospitalSummaryDynamo(client, city, NINId, hospitalView) {
  const nowIso = new Date().toISOString();
  const hospSk = getHospitalSortKeyName();
  await client
    .send(
      new UpdateCommand({
        TableName: TABLE_NAMES.HOSPITALS,
        Key: { city: normalizeCityKey(city), [hospSk]: String(NINId) },
        UpdateExpression:
          'SET #totBeds = :tb, #totDocs = :td, #avail = :av, #alloc = :al, #locked = :lk, #wait = :wt, #wq = :wq, #btw = :btw, #spw = :spw, #lastUpd = :now',
        ExpressionAttributeNames: {
          '#totBeds': 'totalBeds',
          '#totDocs': 'totalDoctors',
          '#avail': 'available',
          '#alloc': 'allocated',
          '#locked': 'locked',
          '#wait': 'waiting',
          '#wq': 'waitlistQueue',
          '#btw': 'bedTypeWaiting',
          '#spw': 'specialtyWaiting',
          '#lastUpd': 'lastUpdated',
        },
        ExpressionAttributeValues: {
          ':tb': hospitalView.totalBeds,
          ':td': hospitalView.totalDoctors,
          ':av': hospitalView.available,
          ':al': hospitalView.allocated,
          ':lk': hospitalView.locked,
          ':wt': hospitalView.waiting,
          ':wq': hospitalView.waitlistQueue || [],
          ':btw': {
            emergency: hospitalView.bedTypes?.emergency?.waiting ?? 0,
            icu: hospitalView.bedTypes?.icu?.waiting ?? 0,
            normal: hospitalView.bedTypes?.normal?.waiting ?? 0,
          },
          ':spw': {
            cardiac: hospitalView.specialties?.cardiac?.waiting ?? 0,
            neuro: hospitalView.specialties?.neuro?.waiting ?? 0,
            trauma: hospitalView.specialties?.trauma?.waiting ?? 0,
            respiratory: hospitalView.specialties?.respiratory?.waiting ?? 0,
          },
          ':now': nowIso,
        },
      })
    )
    .catch((err) => {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else if (err?.name !== 'ConditionalCheckFailedException') {
        console.warn('[DDB] Hospital summary sync warning:', err.message);
      }
    });
}

/**
 * Releases expired locked beds in JeevanSetu_Beds and clears user links in JeevanSetu_Users.
 */
async function releaseExpiredLocksIfNeeded(rawHospital, beds, client = getDynamoDocClient()) {
  const nowMs = Date.now();
  const expiredBeds = beds.filter(
    (b) =>
      b.locked === true &&
      b.expiresAt &&
      parseExpiryMs(b.expiresAt) > 0 &&
      parseExpiryMs(b.expiresAt) <= nowMs
  );

  if (expiredBeds.length === 0) {
    return { view: buildHospitalFromBeds(rawHospital, beds), beds };
  }

  const nextBeds = beds.map((b) => {
    const isExpired = expiredBeds.some((exp) => exp.bed_id === b.bed_id);
    if (!isExpired) return b;
    return {
      ...b,
      available: true,
      locked: false,
      allocated: false,
      dischargeTimeMins: null,
      patientId: null,
      userId: null,
      expiresAt: null,
      holdCode: null,
    };
  });

  const view = buildHospitalFromBeds(
    { ...rawHospital, lastUpdated: new Date(nowMs).toISOString() },
    nextBeds
  );

  if (client) {
    await Promise.all(
      expiredBeds.map((b) =>
        client
          .send(
            new UpdateCommand({
              TableName: TABLE_NAMES.BEDS,
              Key: { NINId: String(view.NINId), bed_id: String(b.bed_id) },
              ConditionExpression: '#locked = :t',
              UpdateExpression:
                'SET #avail = :t, #locked = :f, #alloc = :f, #disc = :nullVal, #pid = :nullVal, #uid = :nullVal, #exp = :nullVal, #hold = :nullVal',
              ExpressionAttributeNames: {
                '#avail': 'available',
                '#locked': 'locked',
                '#alloc': 'allocated',
                '#disc': 'dischargeTimeMins',
                '#pid': 'patientId',
                '#uid': 'userId',
                '#exp': 'expiresAt',
                '#hold': 'holdCode',
              },
              ExpressionAttributeValues: {
                ':t': true,
                ':f': false,
                ':nullVal': null,
              },
            })
          )
          .catch(() => null)
      )
    );
    await syncHospitalSummaryDynamo(client, view.city, view.NINId, view);
  }

  for (const expired of expiredBeds) {
    if (expired.userId) {
      await clearUserBookingLink(expired.userId).catch(() => null);
    }
  }

  indexHospitalInMemory(view, nextBeds);
  return { view, beds: nextBeds };
}

/**
 * Seeds all 14 cities into JeevanSetu_Hospitals (attribute_not_exists(NINId))
 * and JeevanSetu_Beds (attribute_not_exists(bed_id)) idempotently.
 */
async function seedAllGovtHospitalsToDynamo() {
  const client = getDynamoDocClient();
  if (!client) {
    return { seeded: false, fallback: true, hospitalsCount: 0, bedsCount: 0 };
  }

  const store = getMemoryStore();
  const hospSk = getHospitalSortKeyName();
  const bedPk = getBedPartitionKeyName();
  let hospitalsInserted = 0;
  let bedsInserted = 0;

  for (const rawHospital of store.hospitalsByNin.values()) {
    if (!getDynamoDocClient()) break;

    const ninVal = String(rawHospital.NINId || rawHospital.NINid);
    const hospitalItem = {
      ...rawHospital,
      city: normalizeCityKey(rawHospital.city),
      NINId: ninVal,
      NINid: ninVal,
    };

    let insertedHospital = false;
    try {
      await client.send(
        new PutCommand({
          TableName: TABLE_NAMES.HOSPITALS,
          Item: hospitalItem,
          ConditionExpression: 'attribute_not_exists(#nin)',
          ExpressionAttributeNames: { '#nin': hospSk },
        })
      );
      insertedHospital = true;
      hospitalsInserted += 1;
    } catch (err) {
      if (err?.name !== 'ConditionalCheckFailedException') {
        if (isDynamoConnectivityError(err)) {
          markDynamoUnavailable(err);
          break;
        }
        console.warn(`[SEED] Hospital insert warning (${rawHospital.name}):`, err.message);
      }
    }

    // Ensure all beds exist idempotently (even if hospital row existed from an earlier partial run)
    const beds = store.bedsByNin.get(ninVal) || [];
    for (const rawBed of beds) {
      const bedItem = {
        ...rawBed,
        [bedPk]: String(rawBed.NINId || ninVal),
        NINId: String(rawBed.NINId || ninVal),
        bed_id: String(rawBed.bed_id),
        city: normalizeCityKey(rawBed.city || rawHospital.city),
      };
      try {
        await client.send(
          new PutCommand({
            TableName: TABLE_NAMES.BEDS,
            Item: bedItem,
            ConditionExpression: 'attribute_not_exists(#bid)',
            ExpressionAttributeNames: { '#bid': 'bed_id' },
          })
        );
        bedsInserted += 1;
      } catch (err) {
        if (err?.name !== 'ConditionalCheckFailedException') {
          if (isDynamoConnectivityError(err)) {
            markDynamoUnavailable(err);
            break;
          }
          console.warn(`[SEED] Bed insert warning (${bedItem.bed_id}):`, err.message);
        }
      }
    }
    void insertedHospital;
  }

  return {
    seeded: true,
    fallback: false,
    hospitalsInserted,
    bedsInserted,
    totalCatalogHospitals: store.hospitalsByNin.size,
  };
}

async function hydrateDynamoHospital(client, rawHospital) {
  const nin = String(rawHospital.NINId || rawHospital.NINid);
  let beds = await fetchBedsForHospitalDynamo(client, nin).catch(() => []);
  if (beds.length === 0) {
    beds = buildInitialBedsForHospital({
      NINId: nin,
      city: rawHospital.city,
      hospitalId: rawHospital.hospitalId,
      totalBedsOverride: rawHospital.totalBeds,
    });
    const bedPk = getBedPartitionKeyName();
    await Promise.all(
      beds.map((bed) =>
        client
          .send(
            new PutCommand({
              TableName: TABLE_NAMES.BEDS,
              Item: { ...bed, [bedPk]: nin, NINId: nin },
              ConditionExpression: 'attribute_not_exists(#bid)',
              ExpressionAttributeNames: { '#bid': 'bed_id' },
            })
          )
          .catch(() => null)
      )
    );
  }

  const checked = await releaseExpiredLocksIfNeeded({ ...rawHospital, NINId: nin }, beds, client);
  indexHospitalInMemory(checked.view, checked.beds);
  return checked.view;
}

async function queryHospitalsByCityDynamo(client, cityKey) {
  try {
    const res = await client.send(
      new QueryCommand({
        TableName: TABLE_NAMES.HOSPITALS,
        KeyConditionExpression: '#city = :city',
        ExpressionAttributeNames: { '#city': 'city' },
        ExpressionAttributeValues: { ':city': normalizeCityKey(cityKey) },
      })
    );
    const items = res.Items || [];
    if (items.length === 0) return [];
    return Promise.all(items.map((raw) => hydrateDynamoHospital(client, raw)));
  } catch (err) {
    if (isDynamoConnectivityError(err)) {
      markDynamoUnavailable(err);
    } else {
      console.warn('[DDB] City query warning:', err.message);
    }
    return [];
  }
}

async function scanAllHospitalsDynamo(client) {
  try {
    const items = [];
    let lastKey = undefined;
    do {
      const res = await client.send(
        new ScanCommand({
          TableName: TABLE_NAMES.HOSPITALS,
          ExclusiveStartKey: lastKey,
        })
      );
      if (Array.isArray(res.Items)) {
        items.push(...res.Items);
      }
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);

    if (items.length === 0) return [];
    return Promise.all(items.map((raw) => hydrateDynamoHospital(client, raw)));
  } catch (err) {
    if (isDynamoConnectivityError(err)) {
      markDynamoUnavailable(err);
    } else {
      console.warn('[DDB] Hospitals scan warning:', err.message);
    }
    return [];
  }
}

function formatCityLabel(cityKey) {
  return String(cityKey || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Returns distinct city values currently stored in JeevanSetu_Hospitals
 * (falling back to the active in-memory hospital store only when DynamoDB is unavailable).
 */
async function listAvailableCities() {
  const seen = new Set();
  const client = getDynamoDocClient();
  let dynamoQueried = false;

  if (client) {
    try {
      let lastKey = undefined;
      do {
        const res = await client.send(
          new ScanCommand({
            TableName: TABLE_NAMES.HOSPITALS,
            ProjectionExpression: 'city',
            ExclusiveStartKey: lastKey,
          })
        );
        for (const item of res.Items || []) {
          const val = String(item?.city || '').trim().toLowerCase();
          if (val) seen.add(val);
        }
        lastKey = res.LastEvaluatedKey;
      } while (lastKey);
      dynamoQueried = true;
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[DDB] Cities scan warning:', err.message);
      }
    }
  }

  if (!dynamoQueried) {
    const store = getMemoryStore();
    for (const rawHospital of store.hospitalsByNin.values()) {
      const val = String(rawHospital?.city || '').trim().toLowerCase();
      if (val) seen.add(val);
    }
  }

  return Array.from(seen)
    .map((value) => ({
      value,
      label: formatCityLabel(value),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Queries JeevanSetu_Hospitals by city (or scans across cities if city is omitted or near a border),
 * filters within 20 km using Haversine when (lat, lng) is provided, sorts nearest-first,
 * and caps to the top 15 hospitals — zero Overpass calls, never fails.
 */
async function listHospitalsAndLodges({ lat = null, lng = null, city = '' } = {}) {
  const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const cityKey = normalizeCityKey(city);

  try {
    const client = getDynamoDocClient();
    const store = getMemoryStore();

    let candidateViews = [];

    if (client) {
      if (cityKey) {
        candidateViews = await queryHospitalsByCityDynamo(client, cityKey);
      }
      if (candidateViews.length === 0) {
        candidateViews = await scanAllHospitalsDynamo(client);
      }
    }

    // If DynamoDB is disabled or empty for the requested city, fall back seamlessly to curated seed store
    if (candidateViews.length === 0) {
      for (const rawHospital of store.hospitalsByNin.values()) {
        if (cityKey && rawHospital.city !== cityKey && hasCoords) {
          // Include cross-border check only if within 20km
          if (haversineKm(lat, lng, rawHospital.lat, rawHospital.lng) > MAX_RADIUS_KM) {
            continue;
          }
        } else if (cityKey && !hasCoords && rawHospital.city !== cityKey) {
          continue;
        }
        const beds = store.bedsByNin.get(rawHospital.NINId) || [];
        const checked = await releaseExpiredLocksIfNeeded(rawHospital, beds, null);
        candidateViews.push(checked.view);
      }
    }

    if (hasCoords) {
      let within20Km = candidateViews.filter(
        (h) => haversineKm(lat, lng, h.lat, h.lng) <= MAX_RADIUS_KM
      );

      // Border fallback: if querying by city missed border hospitals in DynamoDB, scan across all cities
      if (within20Km.length === 0 && cityKey) {
        if (client && getDynamoDocClient()) {
          const scanned = await scanAllHospitalsDynamo(client);
          within20Km = scanned.filter(
            (h) => haversineKm(lat, lng, h.lat, h.lng) <= MAX_RADIUS_KM
          );
        } else {
          const memAll = [];
          for (const rawHospital of store.hospitalsByNin.values()) {
            const beds = store.bedsByNin.get(rawHospital.NINId) || [];
            const checked = await releaseExpiredLocksIfNeeded(rawHospital, beds, null);
            memAll.push(checked.view);
          }
          within20Km = memAll.filter(
            (h) => haversineKm(lat, lng, h.lat, h.lng) <= MAX_RADIUS_KM
          );
        }
      }

      within20Km.sort(
        (a, b) => haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng)
      );
      const topHospitals = within20Km.slice(0, MAX_HOSPITALS_RETURNED);
      return {
        hospitals: topHospitals,
        lodges: getLodgesForHospitals(topHospitals),
      };
    }

    const capped = candidateViews.slice(0, MAX_HOSPITALS_RETURNED);
    return {
      hospitals: capped,
      lodges: getLodgesForHospitals(capped),
    };
  } catch (err) {
    console.warn('[hospitalStore] Safe fallback for listHospitalsAndLodges:', err.message);
    return { hospitals: [], lodges: [] };
  }
}

async function resolveHospitalRecord(hospitalIdOrNin) {
  const target = String(hospitalIdOrNin || '').trim();
  if (!target) return null;

  const store = getMemoryStore();
  const mappedNin = store.idToNin.get(target) || target;
  const memHospital = store.hospitalsByNin.get(mappedNin);
  const client = getDynamoDocClient();

  if (client && memHospital) {
    try {
      const beds = await fetchBedsForHospitalDynamo(client, memHospital.NINId);
      if (beds.length > 0) {
        return releaseExpiredLocksIfNeeded(memHospital, beds, client);
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      }
    }
  }

  if (client) {
    try {
      const scanRes = await client.send(
        new ScanCommand({
          TableName: TABLE_NAMES.HOSPITALS,
          FilterExpression: '#nin = :id OR #ninAlt = :id OR #hid = :id',
          ExpressionAttributeNames: {
            '#nin': 'NINId',
            '#ninAlt': 'NINid',
            '#hid': 'hospitalId',
          },
          ExpressionAttributeValues: { ':id': target },
          Limit: 1,
        })
      );
      const item = scanRes.Items?.[0];
      if (item) {
        const nin = String(item.NINId || item.NINid);
        const beds = await fetchBedsForHospitalDynamo(client, nin).catch(() => []);
        const effectiveBeds =
          beds.length > 0
            ? beds
            : buildInitialBedsForHospital({
                NINId: nin,
                city: item.city,
                hospitalId: item.hospitalId,
                totalBedsOverride: item.totalBeds,
              });
        return releaseExpiredLocksIfNeeded({ ...item, NINId: nin }, effectiveBeds, client);
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      }
    }
  }

  if (memHospital) {
    const beds = store.bedsByNin.get(memHospital.NINId) || [];
    return releaseExpiredLocksIfNeeded(memHospital, beds, getDynamoDocClient());
  }

  return null;
}

async function getHospitalDetail(hospitalIdOrNin) {
  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) return null;

  const lodges = getLodgesForHospitals([resolved.view]).sort(
    (a, b) => Number(a.distanceMeters ?? 0) - Number(b.distanceMeters ?? 0)
  );

  return { hospital: resolved.view, lodges };
}

class StoreError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function bookBed(hospitalIdOrNin, { specialty = null, bedType = null, userId = null } = {}) {
  const validSpec = specialty && VALID_SPECIALTIES.includes(specialty) ? specialty : null;
  const validBedType = bedType && VALID_BED_TYPES.includes(bedType) ? bedType : null;

  if (!validSpec && !validBedType) {
    throw new StoreError(
      'invalid_booking_target',
      400,
      'Either a valid specialty or bedType is required.'
    );
  }

  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const { view: currentHospital, beds } = resolved;

  if (validBedType && Number(currentHospital.bedTypes?.[validBedType]?.available ?? 0) <= 0) {
    throw new StoreError(
      'no_beds_available',
      409,
      `No ${BED_TYPE_LABELS[validBedType]} beds available right now. Please join the waitlist.`
    );
  }

  if (
    !validBedType &&
    validSpec &&
    Number(currentHospital.specialties?.[validSpec]?.bedsAvailable ?? 0) <= 0
  ) {
    throw new StoreError(
      'no_beds_available',
      409,
      'No available beds remain in this specialty right now.'
    );
  }

  let targetBed = null;
  if (validBedType) {
    targetBed = beds.find((b) => b.available === true && b.bedType === validBedType) || null;
  } else if (validSpec) {
    targetBed =
      beds.find((b) => b.available === true && b.specialty === validSpec && b.bedType === 'emergency') ||
      beds.find((b) => b.available === true && b.specialty === validSpec) ||
      null;
  }

  if (!targetBed) {
    throw new StoreError(
      'no_beds_available',
      409,
      'No available beds remain at this hospital right now.'
    );
  }

  const nowMs = Date.now();
  const lockedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + LOCK_DURATION_MS).toISOString();
  const holdBedId = generateBedId();

  // Strictly generate patientId ONLY on booking and link user -> NINId -> activeBooking
  const patientId = await assignBookingToUser(userId, {
    specialty: validSpec,
    bedType: validBedType || targetBed.bedType,
    linkedNINId: currentHospital.NINId,
    activeBooking: {
      NINId: currentHospital.NINId,
      city: currentHospital.city,
      hospitalName: currentHospital.name,
      bed_id: targetBed.bed_id,
      bedId: holdBedId,
      bedType: targetBed.bedType,
      expiresAt,
    },
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: TABLE_NAMES.BEDS,
          Key: { NINId: String(currentHospital.NINId), bed_id: String(targetBed.bed_id) },
          ConditionExpression: '#avail = :t AND #locked = :f AND #alloc = :f',
          UpdateExpression:
            'SET #avail = :f, #locked = :t, #alloc = :f, #disc = :nullVal, #pid = :pid, #uid = :uid, #exp = :exp, #hold = :hold, #lockedAt = :now',
          ExpressionAttributeNames: {
            '#avail': 'available',
            '#locked': 'locked',
            '#alloc': 'allocated',
            '#disc': 'dischargeTimeMins',
            '#pid': 'patientId',
            '#uid': 'userId',
            '#exp': 'expiresAt',
            '#hold': 'holdCode',
            '#lockedAt': 'lockedAt',
          },
          ExpressionAttributeValues: {
            ':t': true,
            ':f': false,
            ':nullVal': null,
            ':pid': patientId,
            ':uid': userId ? String(userId) : null,
            ':exp': expiresAt,
            ':hold': holdBedId,
            ':now': lockedAt,
          },
        })
      );
    } catch (err) {
      if (err?.name === 'ConditionalCheckFailedException') {
        throw new StoreError(
          'no_beds_available',
          409,
          'This bed was just reserved. Please try another option.'
        );
      }
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        throw new StoreError('no_beds_available', 409, 'Unable to lock bed right now.');
      }
    }
  }

  const nextBeds = beds.map((b) =>
    b.bed_id === targetBed.bed_id
      ? {
          ...b,
          available: false,
          locked: true,
          allocated: false,
          dischargeTimeMins: null,
          patientId,
          userId: userId ? String(userId) : null,
          expiresAt,
          holdCode: holdBedId,
          lockedAt,
        }
      : b
  );

  const store = getMemoryStore();
  const rawHospital = store.hospitalsByNin.get(currentHospital.NINId) || currentHospital;
  const nextRaw = {
    ...rawHospital,
    lastUpdated: lockedAt,
    ...(typeof rawHospital.staffAvailableOverride === 'number'
      ? { staffAvailableOverride: Math.max(0, rawHospital.staffAvailableOverride - 1) }
      : {}),
  };
  const updatedView = buildHospitalFromBeds(nextRaw, nextBeds);
  indexHospitalInMemory(updatedView, nextBeds);

  if (getDynamoDocClient()) {
    await syncHospitalSummaryDynamo(getDynamoDocClient(), updatedView.city, updatedView.NINId, updatedView);
  }

  return {
    bedId: holdBedId,
    bed_id: targetBed.bed_id,
    patientId,
    expiresAt,
    hospital: updatedView,
  };
}

async function releaseBed(hospitalIdOrNin, bedIdOrCode, { userId = null } = {}) {
  if (!bedIdOrCode || typeof bedIdOrCode !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const { view: currentHospital, beds } = resolved;
  const targetBed = beds.find(
    (b) => b.locked === true && (b.holdCode === bedIdOrCode || b.bed_id === bedIdOrCode)
  );

  if (!targetBed) {
    if (userId) {
      await clearUserBookingLink(userId).catch(() => null);
    }
    return {
      released: false,
      alreadyReleased: true,
      hospital: currentHospital,
    };
  }

  const nowIso = new Date().toISOString();
  const client = getDynamoDocClient();
  if (client) {
    await client
      .send(
        new UpdateCommand({
          TableName: TABLE_NAMES.BEDS,
          Key: { NINId: String(currentHospital.NINId), bed_id: String(targetBed.bed_id) },
          ConditionExpression: '#locked = :t',
          UpdateExpression:
            'SET #avail = :t, #locked = :f, #alloc = :f, #disc = :nullVal, #pid = :nullVal, #uid = :nullVal, #exp = :nullVal, #hold = :nullVal',
          ExpressionAttributeNames: {
            '#avail': 'available',
            '#locked': 'locked',
            '#alloc': 'allocated',
            '#disc': 'dischargeTimeMins',
            '#pid': 'patientId',
            '#uid': 'userId',
            '#exp': 'expiresAt',
            '#hold': 'holdCode',
          },
          ExpressionAttributeValues: {
            ':t': true,
            ':f': false,
            ':nullVal': null,
          },
        })
      )
      .catch((err) => {
        if (isDynamoConnectivityError(err)) markDynamoUnavailable(err);
        return null;
      });
  }

  const nextBeds = beds.map((b) =>
    b.bed_id === targetBed.bed_id
      ? {
          ...b,
          available: true,
          locked: false,
          allocated: false,
          dischargeTimeMins: null,
          patientId: null,
          userId: null,
          expiresAt: null,
          holdCode: null,
        }
      : b
  );

  const store = getMemoryStore();
  const rawHospital = store.hospitalsByNin.get(currentHospital.NINId) || currentHospital;
  const nextRaw = {
    ...rawHospital,
    lastUpdated: nowIso,
    ...(typeof rawHospital.staffAvailableOverride === 'number'
      ? { staffAvailableOverride: rawHospital.staffAvailableOverride + 1 }
      : {}),
  };
  const updatedView = buildHospitalFromBeds(nextRaw, nextBeds);
  indexHospitalInMemory(updatedView, nextBeds);

  if (getDynamoDocClient()) {
    await syncHospitalSummaryDynamo(getDynamoDocClient(), updatedView.city, updatedView.NINId, updatedView);
  }

  const ownerUserId = targetBed.userId || userId;
  if (ownerUserId) {
    await clearUserBookingLink(ownerUserId).catch(() => null);
  }

  return {
    released: true,
    alreadyReleased: false,
    hospital: updatedView,
  };
}

/**
 * Releases any unallocated (LOCKED) bed holds belonging to a user on sign-out.
 */
async function releaseUserLockedBeds(userId) {
  if (!userId) return 0;
  const normalizedUserId = String(userId);
  let releasedCount = 0;

  const store = getMemoryStore();
  for (const [ninId, beds] of store.bedsByNin.entries()) {
    const userLocks = beds.filter((b) => b.locked === true && b.userId === normalizedUserId);
    for (const lock of userLocks) {
      const res = await releaseBed(ninId, lock.holdCode || lock.bed_id, {
        userId: normalizedUserId,
      }).catch(() => null);
      if (res?.released) releasedCount += 1;
    }
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      const scanRes = await client.send(
        new ScanCommand({
          TableName: TABLE_NAMES.BEDS,
          FilterExpression: '#locked = :t AND #uid = :uid',
          ExpressionAttributeNames: { '#locked': 'locked', '#uid': 'userId' },
          ExpressionAttributeValues: { ':t': true, ':uid': normalizedUserId },
        })
      );
      for (const item of scanRes.Items || []) {
        const res = await releaseBed(item.NINId, item.bed_id, {
          userId: normalizedUserId,
        }).catch(() => null);
        if (res?.released) releasedCount += 1;
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) markDynamoUnavailable(err);
    }
  }

  return releasedCount;
}

async function joinWaitlist(hospitalIdOrNin, { bedType = null, specialty = null, userId = null } = {}) {
  const validBedType = bedType && VALID_BED_TYPES.includes(bedType) ? bedType : null;
  const validSpec = specialty && VALID_SPECIALTIES.includes(specialty) ? specialty : null;

  if (!validBedType && !validSpec) {
    throw new StoreError(
      'invalid_waitlist_target',
      400,
      'Either a valid bedType or specialty is required.'
    );
  }

  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const { view: currentHospital, beds } = resolved;

  if (validBedType) {
    const bt = currentHospital.bedTypes?.[validBedType];
    if (bt && bt.available > 0) {
      throw new StoreError(
        'beds_available_no_waitlist',
        409,
        `${bt.label} beds are currently available (${bt.available}). You can book directly.`
      );
    }
  } else if (validSpec) {
    const sp = currentHospital.specialties?.[validSpec];
    if (sp && sp.bedsAvailable > 0) {
      throw new StoreError(
        'beds_available_no_waitlist',
        409,
        `Beds are currently available for ${validSpec} (${sp.bedsAvailable}). You can book directly.`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const targetKey = validBedType || validSpec;
  const currentWaiting = validBedType
    ? Number(currentHospital.bedTypes?.[validBedType]?.waiting ?? 0)
    : Number(currentHospital.specialties?.[validSpec]?.waiting ?? 0);
  const newPosition = currentWaiting + 1;
  const queueToken = generateWaitlistToken(newPosition);

  // Pick shortest-discharge allocated bed (preferring matching bedType/specialty)
  const allocatedCandidates = beds
    .filter((b) => b.allocated === true)
    .sort((a, b) => Number(a.dischargeTimeMins ?? 99) - Number(b.dischargeTimeMins ?? 99));

  const shortestAllocatedBed =
    allocatedCandidates.find((b) =>
      validBedType ? b.bedType === validBedType : b.specialty === validSpec
    ) ||
    allocatedCandidates[0] ||
    beds[0];

  const estimatedWaitMins = Number(shortestAllocatedBed?.dischargeTimeMins ?? 25);
  const linkedBedId = shortestAllocatedBed?.bed_id || 'E-01';

  const patientId = await assignWaitlistToUser(userId, {
    specialty: validSpec,
    bedType: validBedType,
    linkedNINId: currentHospital.NINId,
    activeWaitlist: {
      NINId: currentHospital.NINId,
      city: currentHospital.city,
      hospitalName: currentHospital.name,
      queueToken,
      bedType: validBedType || shortestAllocatedBed?.bedType || 'emergency',
      bedId: linkedBedId,
      joinedAt: nowIso,
      estimatedWaitMins,
    },
  });

  const nextBeds = beds.map((b) =>
    b.bed_id === linkedBedId ? { ...b, waiting: Number(b.waiting ?? 0) + 1 } : b
  );

  const client = getDynamoDocClient();
  if (client && shortestAllocatedBed) {
    await client
      .send(
        new UpdateCommand({
          TableName: TABLE_NAMES.BEDS,
          Key: {
            NINId: String(currentHospital.NINId),
            bed_id: String(shortestAllocatedBed.bed_id),
          },
          UpdateExpression: 'SET #wait = if_not_exists(#wait, :zero) + :one',
          ExpressionAttributeNames: { '#wait': 'waiting' },
          ExpressionAttributeValues: { ':zero': 0, ':one': 1 },
        })
      )
      .catch((err) => {
        if (isDynamoConnectivityError(err)) markDynamoUnavailable(err);
      });
  }

  const store = getMemoryStore();
  const rawHospital = store.hospitalsByNin.get(currentHospital.NINId) || currentHospital;
  const nextRaw = {
    ...rawHospital,
    bedTypeWaiting: { ...(rawHospital.bedTypeWaiting || {}) },
    specialtyWaiting: { ...(rawHospital.specialtyWaiting || {}) },
    waitlistQueue: [
      ...(Array.isArray(rawHospital.waitlistQueue) ? rawHospital.waitlistQueue : []),
      {
        queueToken,
        token: queueToken,
        patientId,
        userId: userId ? String(userId) : null,
        bedType: validBedType || shortestAllocatedBed?.bedType || null,
        specialty: validSpec,
        bedId: linkedBedId,
        targetKey,
        joinedAt: nowIso,
        estimatedWaitMins,
      },
    ],
    lastUpdated: nowIso,
  };

  if (validBedType) {
    nextRaw.bedTypeWaiting[validBedType] = newPosition;
  } else if (validSpec) {
    nextRaw.specialtyWaiting[validSpec] = newPosition;
  }

  const updatedView = buildHospitalFromBeds(nextRaw, nextBeds);
  indexHospitalInMemory(updatedView, nextBeds);

  if (getDynamoDocClient()) {
    await syncHospitalSummaryDynamo(getDynamoDocClient(), updatedView.city, updatedView.NINId, updatedView);
  }

  return {
    token: queueToken,
    queueToken,
    patientId,
    position: newPosition,
    targetKey,
    waitingCount: newPosition,
    estimatedWaitMins,
    hospital: updatedView,
  };
}

async function allocateBed(hospitalIdOrNin, bedIdOrCode) {
  if (!bedIdOrCode || typeof bedIdOrCode !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const { view: currentHospital, beds } = resolved;
  const targetBed = beds.find(
    (b) => b.locked === true && (b.holdCode === bedIdOrCode || b.bed_id === bedIdOrCode)
  );

  if (!targetBed) {
    throw new StoreError(
      'lock_not_found',
      404,
      `Locked bed ${bedIdOrCode} was not found or already expired.`
    );
  }

  const nowIso = new Date().toISOString();
  const dischargeTimeMins = 45;

  const client = getDynamoDocClient();
  if (client) {
    await client
      .send(
        new UpdateCommand({
          TableName: TABLE_NAMES.BEDS,
          Key: { NINId: String(currentHospital.NINId), bed_id: String(targetBed.bed_id) },
          ConditionExpression: '#locked = :t',
          UpdateExpression:
            'SET #avail = :f, #locked = :f, #alloc = :t, #disc = :disc, #exp = :nullVal, #allocAt = :now',
          ExpressionAttributeNames: {
            '#avail': 'available',
            '#locked': 'locked',
            '#alloc': 'allocated',
            '#disc': 'dischargeTimeMins',
            '#exp': 'expiresAt',
            '#allocAt': 'allocatedAt',
          },
          ExpressionAttributeValues: {
            ':t': true,
            ':f': false,
            ':disc': dischargeTimeMins,
            ':nullVal': null,
            ':now': nowIso,
          },
        })
      )
      .catch((err) => {
        if (isDynamoConnectivityError(err)) markDynamoUnavailable(err);
        return null;
      });
  }

  const nextBeds = beds.map((b) =>
    b.bed_id === targetBed.bed_id
      ? {
          ...b,
          available: false,
          locked: false,
          allocated: true,
          dischargeTimeMins,
          expiresAt: null,
          allocatedAt: nowIso,
        }
      : b
  );

  const store = getMemoryStore();
  const rawHospital = store.hospitalsByNin.get(currentHospital.NINId) || currentHospital;
  const updatedView = buildHospitalFromBeds({ ...rawHospital, lastUpdated: nowIso }, nextBeds);
  indexHospitalInMemory(updatedView, nextBeds);

  if (getDynamoDocClient()) {
    await syncHospitalSummaryDynamo(getDynamoDocClient(), updatedView.city, updatedView.NINId, updatedView);
  }

  const allocatedEntry = updatedView.allocatedBeds.find(
    (entry) => entry.bed_id === targetBed.bed_id || entry.bedId === bedIdOrCode
  );

  return {
    allocated: true,
    allocatedBed: allocatedEntry,
    hospital: updatedView,
  };
}

async function rejectBed(hospitalIdOrNin, bedIdOrCode, reason = '') {
  if (!bedIdOrCode || typeof bedIdOrCode !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  const releasedResult = await releaseBed(hospitalIdOrNin, bedIdOrCode);
  if (!releasedResult.released) {
    throw new StoreError(
      'lock_not_found',
      404,
      `Locked bed ${bedIdOrCode} was not found or already processed.`
    );
  }

  return {
    rejected: true,
    bedId: bedIdOrCode,
    reason: String(reason || '').trim() || 'Rejected by hospital reception desk.',
    hospital: releasedResult.hospital,
  };
}

async function updateHospitalStaffStatus(
  hospitalIdOrNin,
  { availableBeds, waitingBeds, nextDischargeMins } = {}
) {
  const resolved = await resolveHospitalRecord(hospitalIdOrNin);
  if (!resolved) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const { view: currentHospital, beds } = resolved;
  const nowIso = new Date().toISOString();
  const nextBeds = beds.map((b) => ({ ...b }));
  const changedBeds = [];

  if (availableBeds !== undefined && Number.isFinite(Number(availableBeds))) {
    const targetAvail = Math.max(0, Math.round(Number(availableBeds)));
    const unlocked = nextBeds.filter((b) => !b.locked);
    const cappedTarget = Math.min(unlocked.length, targetAvail);

    for (let i = 0; i < unlocked.length; i += 1) {
      const shouldBeAvail = i < cappedTarget;
      const bed = unlocked[i];
      if (bed.available !== shouldBeAvail) {
        bed.available = shouldBeAvail;
        bed.allocated = !shouldBeAvail;
        bed.locked = false;
        bed.dischargeTimeMins = shouldBeAvail ? null : bed.dischargeTimeMins || 25;
        changedBeds.push(bed);
      }
    }
  }

  const store = getMemoryStore();
  const rawHospital = store.hospitalsByNin.get(currentHospital.NINId) || currentHospital;
  const nextRaw = {
    ...rawHospital,
    lastUpdated: nowIso,
  };

  if (
    availableBeds !== undefined &&
    Number.isFinite(Number(availableBeds)) &&
    Math.round(Number(availableBeds)) > nextBeds.filter((b) => !b.locked).length
  ) {
    nextRaw.staffAvailableOverride = Math.max(0, Math.round(Number(availableBeds)));
  } else {
    delete nextRaw.staffAvailableOverride;
  }

  if (waitingBeds !== undefined && Number.isFinite(Number(waitingBeds))) {
    nextRaw.staffWaitingOverride = Math.max(0, Math.round(Number(waitingBeds)));
  }
  if (nextDischargeMins !== undefined && Number.isFinite(Number(nextDischargeMins))) {
    nextRaw.staffNextDischargeOverride = Math.max(0, Math.round(Number(nextDischargeMins)));
  }

  const updatedView = buildHospitalFromBeds(nextRaw, nextBeds);
  indexHospitalInMemory(updatedView, nextBeds);

  const client = getDynamoDocClient();
  if (client) {
    await Promise.all(
      changedBeds.map((bed) =>
        client
          .send(
            new UpdateCommand({
              TableName: TABLE_NAMES.BEDS,
              Key: { NINId: String(updatedView.NINId), bed_id: String(bed.bed_id) },
              UpdateExpression: 'SET #avail = :av, #alloc = :al, #disc = :disc',
              ExpressionAttributeNames: {
                '#avail': 'available',
                '#alloc': 'allocated',
                '#disc': 'dischargeTimeMins',
              },
              ExpressionAttributeValues: {
                ':av': bed.available,
                ':al': bed.allocated,
                ':disc': bed.dischargeTimeMins,
              },
            })
          )
          .catch(() => null)
      )
    );
    await syncHospitalSummaryDynamo(client, updatedView.city, updatedView.NINId, updatedView);
  }

  return {
    updated: true,
    hospital: updatedView,
  };
}

function normalizeHospital(raw) {
  const city = normalizeCityKey(raw.city || raw.location?.city || raw.district || raw.address || 'kolkata');
  const NINId = generateNinId(city, raw.name || raw.hospitalName || 'Hospital');
  const beds = buildInitialBedsForHospital({
    NINId,
    city,
    hospitalId: raw.hospitalId || NINId,
    totalBedsOverride: 20,
    seedAllAvailable: true,
  });
  const view = buildHospitalFromBeds(
    {
      ...raw,
      NINId,
      city,
      hospitalId: raw.hospitalId || NINId,
      name: raw.name || raw.hospitalName || 'Hospital',
    },
    beds
  );
  return {
    ...raw,
    ...view,
  };
}

function registerApprovedHospitalInMemory(rawHospital) {
  const city = normalizeCityKey(rawHospital.city || rawHospital.address || 'kolkata');
  const NINId = generateNinId(city, rawHospital.name);
  const beds = buildInitialBedsForHospital({
    NINId,
    city,
    hospitalId: rawHospital.hospitalId || NINId,
    totalBedsOverride: 20,
    seedAllAvailable: true,
  });
  const view = buildHospitalFromBeds(
    {
      ...rawHospital,
      NINId,
      city,
      hospitalId: rawHospital.hospitalId || NINId,
    },
    beds
  );
  indexHospitalInMemory(view, beds);
  return view;
}

module.exports = {
  VALID_SPECIALTIES,
  VALID_BED_TYPES,
  BED_POOL_SIZES,
  LOCK_DURATION_MS,
  MAX_RADIUS_KM,
  StoreError,
  generateNinId,
  buildInitialBedsForHospital,
  normalizeCityKey,
  normalizeHospital,
  seedAllGovtHospitalsToDynamo,
  listAvailableCities,
  listHospitalsAndLodges,
  getHospitalDetail,
  bookBed,
  releaseBed,
  releaseUserLockedBeds,
  joinWaitlist,
  allocateBed,
  rejectBed,
  updateHospitalStaffStatus,
  registerApprovedHospitalInMemory,
  resetInMemoryStore,
};
