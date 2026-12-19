const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const config = require('../config');
const { CITY_FALLBACK_DATASETS } = require('../data/cityHospitalsFallback');

const DATA_PATH = path.resolve(__dirname, '../../../ai-seed/mockData.json');
const VALID_SPECIALTIES = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const VALID_BED_TYPES = ['emergency', 'icu', 'normal'];
const BED_TYPE_LABELS = {
  emergency: 'Emergency',
  icu: 'ICU',
  normal: 'Normal Ward',
};
const LOCK_DURATION_MS = 20 * 60 * 1000; // 20 minutes
const SEEDED_RADIUS_KM = 25;
const OVERPASS_RADIUS_METERS = 20000; // 20 km
const DEDUPE_RADIUS_KM = 0.2; // 200m
const MIN_HOSPITALS_TARGET = 10;
const MAX_HOSPITALS_RETURNED = 15;
const BED_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const HOSPITAL_EXTRAS = {
  hosp_1: {
    address: '244, AJC Bose Road, Bhowanipore, Kolkata 700020',
    receptionPhone: '+91-33-22041101',
    waitingBeds: 2,
    nextDischargeMins: 15,
  },
  hosp_2: {
    address: '58, Canal Circular Road, Kadapara, Kolkata 700054',
    receptionPhone: '+91-33-23203041',
    waitingBeds: 1,
    nextDischargeMins: 25,
  },
  hosp_3: {
    address: '127, Mukundapur, E.M. Bypass, Kolkata 700099',
    receptionPhone: '+91-33-66520001',
    waitingBeds: 3,
    nextDischargeMins: 40,
  },
  hosp_4: {
    address: 'P-4 & 5, CIT Scheme LXXII, Gariahat Road, Dhakuria, Kolkata 700029',
    receptionPhone: '+91-33-66800001',
    waitingBeds: 2,
    nextDischargeMins: 20,
  },
  hosp_5: {
    address: 'Kasba Golpark, E.M. Bypass, Kolkata 700107',
    receptionPhone: '+91-33-66871801',
    waitingBeds: 4,
    nextDischargeMins: 30,
  },
  hosp_6: {
    address: '360, Panchasayar, Kolkata 700094',
    receptionPhone: '+91-33-40111223',
    waitingBeds: 1,
    nextDischargeMins: 18,
  },
};

function normalizeHospitalName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isDuplicateHospital(existingList, candidate) {
  const candNorm = normalizeHospitalName(candidate.name);
  for (const existing of existingList) {
    if (existing.hospitalId === candidate.hospitalId) return true;
    const existNorm = normalizeHospitalName(existing.name);
    if (candNorm && existNorm && (candNorm === existNorm || (candNorm.length >= 8 && existNorm.includes(candNorm)) || (existNorm.length >= 8 && candNorm.includes(existNorm)))) {
      return true;
    }
    if (
      typeof existing.lat === 'number' &&
      typeof existing.lng === 'number' &&
      typeof candidate.lat === 'number' &&
      typeof candidate.lng === 'number' &&
      haversineKm(existing.lat, existing.lng, candidate.lat, candidate.lng) <= DEDUPE_RADIUS_KM
    ) {
      return true;
    }
  }
  return false;
}

function mergeUniqueHospitals(baseList, candidates) {
  const merged = [...baseList];
  const added = [];
  for (const cand of candidates) {
    if (!isDuplicateHospital(merged, cand)) {
      merged.push(cand);
      added.push(cand);
    }
  }
  return { merged, added };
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

function buildDeterministicSpecialties(seedKey) {
  const h = deterministicHash(seedKey);
  const cardiacAvail = h % 5; // 0..4
  const neuroAvail = (h >>> 3) % 4; // 0..3
  const traumaAvail = 1 + ((h >>> 6) % 5); // 1..5
  const respAvail = (h >>> 9) % 6; // 0..5

  return {
    cardiac: {
      bedsAvailable: cardiacAvail,
      doctorsOnDuty: 1 + (h % 3),
      waiting: cardiacAvail > 0 ? 0 : 1 + (h % 4),
    },
    neuro: {
      bedsAvailable: neuroAvail,
      doctorsOnDuty: 1 + ((h >>> 4) % 2),
      waiting: neuroAvail > 0 ? 0 : 1 + ((h >>> 2) % 3),
    },
    trauma: {
      bedsAvailable: traumaAvail,
      doctorsOnDuty: 1 + ((h >>> 8) % 3),
      waiting: traumaAvail > 0 ? 0 : 1 + ((h >>> 5) % 4),
    },
    respiratory: {
      bedsAvailable: respAvail,
      doctorsOnDuty: 1 + ((h >>> 12) % 2),
      waiting: respAvail > 0 ? 0 : 1 + ((h >>> 7) % 5),
    },
  };
}

function enforceSpecialtyInvariant(specialties, seedKey) {
  const hash = deterministicHash(seedKey);
  const out = {};
  VALID_SPECIALTIES.forEach((key, idx) => {
    const rawSpec = specialties?.[key] || {};
    const beds = Math.max(0, Number(rawSpec.bedsAvailable ?? 0));
    const docs = Math.max(1, Number(rawSpec.doctorsOnDuty ?? 1));
    const waiting =
      beds > 0 ? 0 : Math.max(1, Number(rawSpec.waiting ?? 1 + ((hash >>> (idx * 2)) % 4)));
    out[key] = {
      bedsAvailable: beds,
      doctorsOnDuty: docs,
      waiting,
    };
  });
  return out;
}

function buildDefaultBedTypes(seedKey) {
  const h = deterministicHash(seedKey);
  const emergencyAvail = h % 5; // 0..4
  const icuAvail = (h >>> 4) % 4; // 0..3
  const normalAvail = 2 + ((h >>> 8) % 7); // 2..8

  return {
    emergency: {
      label: BED_TYPE_LABELS.emergency,
      available: emergencyAvail,
      waiting: emergencyAvail > 0 ? 0 : 1 + (h % 4),
    },
    icu: {
      label: BED_TYPE_LABELS.icu,
      available: icuAvail,
      waiting: icuAvail > 0 ? 0 : 1 + ((h >>> 2) % 5),
    },
    normal: {
      label: BED_TYPE_LABELS.normal,
      available: normalAvail,
      waiting: normalAvail > 0 ? 0 : 1 + ((h >>> 5) % 4),
    },
  };
}

function enforceBedTypesInvariant(bedTypes, seedKey) {
  if (!bedTypes || typeof bedTypes !== 'object') {
    return buildDefaultBedTypes(seedKey);
  }
  const hash = deterministicHash(seedKey);
  const out = {};
  VALID_BED_TYPES.forEach((key, idx) => {
    const raw = bedTypes[key] || {};
    const available = Math.max(0, Number(raw.available ?? 0));
    const waiting =
      available > 0 ? 0 : Math.max(1, Number(raw.waiting ?? 1 + ((hash >>> (idx * 3)) % 4)));
    out[key] = {
      label: raw.label || BED_TYPE_LABELS[key],
      available,
      waiting,
    };
  });
  return out;
}

function computeSpecialtyTotal(specialties) {
  if (!specialties || typeof specialties !== 'object') return 0;
  return VALID_SPECIALTIES.reduce(
    (sum, key) => sum + Number(specialties[key]?.bedsAvailable ?? 0),
    0
  );
}

function computeWaitingTotal(bedTypes, specialties) {
  const bedTypeWait = VALID_BED_TYPES.reduce(
    (sum, key) => sum + Number(bedTypes?.[key]?.waiting ?? 0),
    0
  );
  if (bedTypeWait > 0) return bedTypeWait;
  return VALID_SPECIALTIES.reduce(
    (sum, key) => sum + Number(specialties?.[key]?.waiting ?? 0),
    0
  );
}

function normalizeHospital(raw) {
  const seedKey = raw.hospitalId || raw.name || 'hosp';
  const extras = HOSPITAL_EXTRAS[raw.hospitalId] || {};
  const specialties = enforceSpecialtyInvariant(
    raw.specialties || buildDeterministicSpecialties(seedKey),
    seedKey
  );
  const bedTypes = enforceBedTypesInvariant(raw.bedTypes, seedKey);
  const availableBeds =
    typeof raw.availableBeds === 'number'
      ? raw.availableBeds
      : computeSpecialtyTotal(specialties);

  const hash = deterministicHash(seedKey);
  const computedWaiting = computeWaitingTotal(bedTypes, specialties);

  return {
    ...raw,
    specialties,
    bedTypes,
    address: raw.address || extras.address || 'India',
    availableBeds,
    waitingBeds:
      typeof raw.waitingBeds === 'number' ? raw.waitingBeds : extras.waitingBeds ?? computedWaiting,
    nextDischargeMins:
      typeof raw.nextDischargeMins === 'number'
        ? raw.nextDischargeMins
        : extras.nextDischargeMins ?? (15 + (hash % 25)),
    receptionPhone: raw.receptionPhone || extras.receptionPhone || raw.phone,
    lockedBeds: Array.isArray(raw.lockedBeds) ? raw.lockedBeds : [],
    allocatedBeds: Array.isArray(raw.allocatedBeds) ? raw.allocatedBeds : [],
    lastUpdated: raw.lastUpdated || new Date().toISOString(),
  };
}

function buildShelterForHospital(hospital) {
  return {
    lodgeId: `lodge_${hospital.hospitalId}`,
    hospitalId: hospital.hospitalId,
    name: `${hospital.name.split(',')[0].slice(0, 28)} Attendant Shelter`,
    type: 'Shelter',
    distanceMeters: 280,
    pricePerNight: 0,
    phone: hospital.receptionPhone || hospital.phone,
    lat: Number((hospital.lat + 0.0015).toFixed(4)),
    lng: Number((hospital.lng + 0.0015).toFixed(4)),
  };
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

function cloneSeedStore() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  return {
    hospitals: (raw.hospitals || []).map(normalizeHospital),
    lodges: raw.lodges || [],
    bedHolds: new Map(),
  };
}

let memoryStore = null;
function getMemoryStore() {
  if (!memoryStore) {
    memoryStore = cloneSeedStore();
  }
  return memoryStore;
}

function resetInMemoryStore() {
  memoryStore = cloneSeedStore();
}

let docClient = null;
function getDocClient() {
  if (!config.aws.enabled) return null;
  if (!docClient) {
    const client = new DynamoDBClient({
      region: config.aws.region,
      credentials: {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      },
    });
    docClient = DynamoDBDocumentClient.from(client);
  }
  return docClient;
}

async function ensureDynamoHospitalDefaults(client, rawHospital) {
  const normalized = normalizeHospital(rawHospital);
  const needsInit =
    typeof rawHospital.availableBeds !== 'number' ||
    !rawHospital.bedTypes ||
    !Array.isArray(rawHospital.lockedBeds) ||
    !Array.isArray(rawHospital.allocatedBeds) ||
    typeof rawHospital.waitingBeds !== 'number' ||
    typeof rawHospital.nextDischargeMins !== 'number' ||
    !rawHospital.receptionPhone;

  if (!needsInit) {
    return normalized;
  }

  await client.send(
    new UpdateCommand({
      TableName: config.aws.hospitalsTable,
      Key: { hospitalId: normalized.hospitalId },
      UpdateExpression:
        'SET #addr = if_not_exists(#addr, :addr), availableBeds = if_not_exists(availableBeds, :avail), bedTypes = if_not_exists(bedTypes, :btypes), specialties = :specs, waitingBeds = if_not_exists(waitingBeds, :wait), nextDischargeMins = if_not_exists(nextDischargeMins, :disc), receptionPhone = if_not_exists(receptionPhone, :rphone), lockedBeds = if_not_exists(lockedBeds, :emptyArr), allocatedBeds = if_not_exists(allocatedBeds, :emptyArr)',
      ExpressionAttributeNames: {
        '#addr': 'address',
      },
      ExpressionAttributeValues: {
        ':addr': normalized.address,
        ':avail': normalized.availableBeds,
        ':btypes': normalized.bedTypes,
        ':specs': normalized.specialties,
        ':wait': normalized.waitingBeds,
        ':disc': normalized.nextDischargeMins,
        ':rphone': normalized.receptionPhone,
        ':emptyArr': [],
      },
    })
  );

  return normalized;
}

function splitExpiredLocks(hospital, nowMs = Date.now()) {
  const lockedBeds = Array.isArray(hospital.lockedBeds) ? hospital.lockedBeds : [];
  const active = [];
  const expired = [];

  for (const lock of lockedBeds) {
    const expMs = parseExpiryMs(lock.expiresAt);
    if (expMs > 0 && expMs <= nowMs) {
      expired.push(lock);
    } else {
      active.push(lock);
    }
  }

  return { active, expired };
}

function applyReleasedLocksToObject(hospital, locksToRelease, nowIso) {
  const count = locksToRelease.length;
  const nextSpecialties = hospital.specialties ? { ...hospital.specialties } : undefined;
  const nextBedTypes = hospital.bedTypes ? { ...hospital.bedTypes } : undefined;

  for (const lock of locksToRelease) {
    if (nextSpecialties && lock.specialty && nextSpecialties[lock.specialty]) {
      nextSpecialties[lock.specialty] = {
        ...nextSpecialties[lock.specialty],
        bedsAvailable: Number(nextSpecialties[lock.specialty].bedsAvailable ?? 0) + 1,
        waiting: 0,
      };
    }
    if (nextBedTypes && lock.bedType && nextBedTypes[lock.bedType]) {
      nextBedTypes[lock.bedType] = {
        ...nextBedTypes[lock.bedType],
        available: Number(nextBedTypes[lock.bedType].available ?? 0) + 1,
        waiting: 0,
      };
    }
  }

  const remaining = (hospital.lockedBeds || []).filter(
    (entry) => !locksToRelease.some((rel) => rel.bedId === entry.bedId)
  );

  return {
    ...hospital,
    availableBeds: Number(hospital.availableBeds ?? 0) + count,
    lockedBeds: remaining,
    specialties: nextSpecialties,
    bedTypes: nextBedTypes,
    lastUpdated: nowIso,
  };
}

async function releaseExpiredLocksIfNeeded(hospital, client = getDocClient()) {
  const nowMs = Date.now();
  const { active, expired } = splitExpiredLocks(hospital, nowMs);
  if (expired.length === 0) {
    return hospital;
  }

  const nowIso = new Date(nowMs).toISOString();
  const updated = applyReleasedLocksToObject(hospital, expired, nowIso);
  updated.lockedBeds = active;

  if (client) {
    await client.send(
      new UpdateCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId: hospital.hospitalId },
        UpdateExpression:
          'SET availableBeds = :avail, lockedBeds = :locked, specialties = :specs, bedTypes = :btypes, lastUpdated = :now',
        ExpressionAttributeValues: {
          ':avail': updated.availableBeds,
          ':locked': updated.lockedBeds,
          ':specs': updated.specialties,
          ':btypes': updated.bedTypes,
          ':now': nowIso,
        },
      })
    );

    await Promise.all(
      expired.map((lock) =>
        client
          .send(
            new DeleteCommand({
              TableName: config.aws.bedHoldsTable,
              Key: { bedId: lock.bedId },
            })
          )
          .catch(() => null)
      )
    );
  } else {
    const store = getMemoryStore();
    const idx = store.hospitals.findIndex((h) => h.hospitalId === hospital.hospitalId);
    if (idx !== -1) {
      store.hospitals[idx] = updated;
    }
    for (const lock of expired) {
      store.bedHolds.delete(lock.bedId);
    }
  }

  return updated;
}

function buildOverpassAddress(tags, fallbackCity) {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:district'] || fallbackCity,
    tags['addr:postcode'],
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : fallbackCity || 'India';
}

async function resolveCityNameFromCoords(lat, lng) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=12`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'JeevanSetu/1.0' },
    });
    if (!res.ok) return '';
    const data = await res.json();
    const addr = data.address || {};
    return addr.city || addr.town || addr.state_district || addr.county || addr.state || '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function queryOverpassHospitals(lat, lng, cityHint = '') {
  const query = `[out:json][timeout:15];(nwr["amenity"~"hospital|clinic"](around:${OVERPASS_RADIUS_METERS},${lat},${lng});nwr["healthcare"~"hospital|clinic"](around:${OVERPASS_RADIUS_METERS},${lat},${lng}););out center 30;`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': 'JeevanSetu/1.0',
      },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const elements = Array.isArray(data.elements) ? data.elements : [];

    const mapped = [];

    for (const el of elements) {
      const tags = el.tags || {};
      const name = (tags['name:en'] || tags.name || '').trim();
      if (!name) continue;

      const hLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
      const hLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
      if (typeof hLat !== 'number' || typeof hLng !== 'number') continue;

      const hospitalId = `osm_${el.type}_${el.id}`;
      const rawPhone = tags.phone || tags['contact:phone'] || '+91-108';
      const distKm = Number(haversineKm(lat, lng, hLat, hLng).toFixed(2));

      mapped.push({
        hospital: normalizeHospital({
          hospitalId,
          name,
          address: buildOverpassAddress(tags, cityHint),
          lat: Number(hLat.toFixed(6)),
          lng: Number(hLng.toFixed(6)),
          phone: rawPhone,
          receptionPhone: rawPhone,
          specialties: buildDeterministicSpecialties(hospitalId),
          bedTypes: buildDefaultBedTypes(hospitalId),
          lastUpdated: new Date().toISOString(),
        }),
        distKm,
      });
    }

    mapped.sort((a, b) => a.distKm - b.distKm);
    return mapped.map((item) => item.hospital);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function queryNominatimHospitals(lat, lng, cityName) {
  if (!cityName) return [];
  const queries = [`hospital in ${cityName}`, `nursing home in ${cityName}`];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    const responses = await Promise.all(
      queries.map((q) =>
        fetch(
          `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=15&q=${encodeURIComponent(
            q
          )}`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json', 'User-Agent': 'JeevanSetu/1.0' },
          }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      )
    );

    const mapped = [];

    for (const list of responses) {
      for (const item of Array.isArray(list) ? list : []) {
        const displayParts = String(item.display_name || '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const name = (item.name || displayParts[0] || '').trim();
        if (!name || name.toLowerCase() === cityName.toLowerCase()) continue;

        const hLat = Number(item.lat);
        const hLng = Number(item.lon);
        if (!Number.isFinite(hLat) || !Number.isFinite(hLng)) continue;

        const distKm = Number(haversineKm(lat, lng, hLat, hLng).toFixed(2));
        if (distKm > 35) continue;

        const hospitalId = `nom_${item.place_id}`;
        mapped.push({
          hospital: normalizeHospital({
            hospitalId,
            name,
            address: displayParts.slice(1, 4).join(', ') || cityName,
            lat: Number(hLat.toFixed(6)),
            lng: Number(hLng.toFixed(6)),
            phone: '+91-108',
            receptionPhone: '+91-108',
            specialties: buildDeterministicSpecialties(hospitalId),
            bedTypes: buildDefaultBedTypes(hospitalId),
            lastUpdated: new Date().toISOString(),
          }),
          distKm,
        });
      }
    }

    mapped.sort((a, b) => a.distKm - b.distKm);
    return mapped.map((entry) => entry.hospital);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function getCityFallbackHospitals(lat, lng, cityHint = '') {
  let nearestCity = null;
  let nearestDist = Infinity;

  for (const dataset of CITY_FALLBACK_DATASETS) {
    const dist = haversineKm(lat, lng, dataset.lat, dataset.lng);
    if (dist <= 50 && dist < nearestDist) {
      nearestDist = dist;
      nearestCity = dataset;
    }
  }

  if (nearestCity) {
    return nearestCity.hospitals.map((item) =>
      normalizeHospital({
        ...item,
        specialties: buildDeterministicSpecialties(item.hospitalId),
        bedTypes: buildDefaultBedTypes(item.hospitalId),
        lastUpdated: new Date().toISOString(),
      })
    );
  }

  // Generic local fallback list (10 facilities) using city name so any searched Indian city returns >=10 hospitals
  const cleanCity = (cityHint || 'Local City').split(',')[0].trim() || 'Local City';
  const slug = cleanCity.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'city';

  const templates = [
    { suffix: 'district_govt', name: `${cleanCity} District Government Hospital`, dLat: 0.012, dLng: 0.014, phone: '+91-108' },
    { suffix: 'medical_college', name: `${cleanCity} Medical College & Emergency Hospital`, dLat: 0.019, dLng: -0.011, phone: '+91-108' },
    { suffix: 'multispeciality', name: `${cleanCity} Multispeciality Hospital & Trauma Centre`, dLat: -0.016, dLng: 0.011, phone: '+91-102' },
    { suffix: 'sadar', name: `${cleanCity} Sadar Hospital`, dLat: -0.009, dLng: 0.019, phone: '+91-108' },
    { suffix: 'nursing_home', name: `Sanjeevani Nursing Home & Emergency Care, ${cleanCity}`, dLat: 0.008, dLng: -0.018, phone: '+91-108' },
    { suffix: 'lifeline', name: `LifeLine Critical Care & Nursing Home, ${cleanCity}`, dLat: -0.021, dLng: -0.015, phone: '+91-108' },
    { suffix: 'heart_neuro', name: `${cleanCity} Heart & Neuro Medical Institute`, dLat: 0.024, dLng: 0.009, phone: '+91-108' },
    { suffix: 'apex_care', name: `Apex Care Hospital & ICU, ${cleanCity}`, dLat: -0.027, dLng: 0.021, phone: '+91-108' },
    { suffix: 'city_clinic', name: `${cleanCity} City Polyclinic & Nursing Home`, dLat: 0.014, dLng: 0.028, phone: '+91-108' },
    { suffix: 'seva_trust', name: `Seva Charitable Hospital & Trauma Unit, ${cleanCity}`, dLat: -0.014, dLng: -0.028, phone: '+91-108' },
  ];

  return templates.map((tpl) => {
    const hospitalId = `loc_${slug}_${tpl.suffix}`;
    return normalizeHospital({
      hospitalId,
      name: tpl.name,
      address: `Central Emergency Zone, ${cleanCity}`,
      lat: Number((lat + tpl.dLat).toFixed(6)),
      lng: Number((lng + tpl.dLng).toFixed(6)),
      phone: tpl.phone,
      receptionPhone: tpl.phone,
      specialties: buildDeterministicSpecialties(hospitalId),
      bedTypes: buildDefaultBedTypes(hospitalId),
      lastUpdated: new Date().toISOString(),
    });
  });
}

async function cacheDynamicHospitalsAndLodges(hospitals, client) {
  if (!hospitals || hospitals.length === 0) return;
  const lodges = hospitals.map(buildShelterForHospital);

  if (client) {
    await Promise.all(
      hospitals.map((h) =>
        client
          .send(
            new PutCommand({
              TableName: config.aws.hospitalsTable,
              Item: h,
              ConditionExpression: 'attribute_not_exists(hospitalId)',
            })
          )
          .catch(() => null)
      )
    );
    await Promise.all(
      lodges.map((l) =>
        client
          .send(
            new PutCommand({
              TableName: config.aws.lodgesTable,
              Item: l,
              ConditionExpression: 'attribute_not_exists(lodgeId)',
            })
          )
          .catch(() => null)
      )
    );
    return;
  }

  const store = getMemoryStore();
  for (const h of hospitals) {
    if (!store.hospitals.some((existing) => existing.hospitalId === h.hospitalId)) {
      store.hospitals.push(h);
    }
  }
  for (const l of lodges) {
    if (!store.lodges.some((existing) => existing.lodgeId === l.lodgeId)) {
      store.lodges.push(l);
    }
  }
}

async function listHospitalsAndLodges({ lat = null, lng = null, city = '' } = {}) {
  const client = getDocClient();
  let allHospitals = [];
  let allLodges = [];

  if (client) {
    const [hospRes, lodgeRes] = await Promise.all([
      client.send(new ScanCommand({ TableName: config.aws.hospitalsTable })),
      client.send(new ScanCommand({ TableName: config.aws.lodgesTable })),
    ]);

    const normalized = await Promise.all(
      (hospRes.Items || []).map((item) => ensureDynamoHospitalDefaults(client, item))
    );
    allHospitals = await Promise.all(
      normalized.map((hospital) => releaseExpiredLocksIfNeeded(hospital, client))
    );
    allLodges = lodgeRes.Items || [];
  } else {
    const store = getMemoryStore();
    allHospitals = await Promise.all(
      store.hospitals.map((hospital) => releaseExpiredLocksIfNeeded(hospital, null))
    );
    allLodges = store.lodges.map((l) => ({ ...l }));
  }

  const hasCoords =
    lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

  if (!hasCoords) {
    return {
      hospitals: allHospitals.map((h) => ({ ...h })),
      lodges: allLodges,
    };
  }

  // Layer 1: Seeded & previously cached hospitals within 25 km (seeded marked verified)
  const nearbyCached = allHospitals
    .filter((h) => haversineKm(lat, lng, h.lat, h.lng) <= SEEDED_RADIUS_KM)
    .map((h) => (h.hospitalId.startsWith('hosp_') ? { ...h, verified: true } : { ...h }));

  // Prioritize verified seeded entries first so they always win deduplication
  nearbyCached.sort((a, b) => {
    if (Boolean(a.verified) !== Boolean(b.verified)) {
      return a.verified ? -1 : 1;
    }
    return haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng);
  });

  if (nearbyCached.length >= MIN_HOSPITALS_TARGET) {
    nearbyCached.sort((a, b) => haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng));
    return {
      hospitals: nearbyCached.slice(0, MAX_HOSPITALS_RETURNED),
      lodges: allLodges,
    };
  }

  let merged = [...nearbyCached];
  const newlyDiscovered = [];
  let resolvedCity = (city || '').split(',')[0].trim();

  // Layer 2: Always query Overpass API (20 km radius) when < 10 hospitals cached
  const overpassResults = await queryOverpassHospitals(lat, lng, resolvedCity);
  if (overpassResults.length > 0) {
    const res2 = mergeUniqueHospitals(merged, overpassResults);
    merged = res2.merged;
    newlyDiscovered.push(...res2.added);
  }

  // Layer 3: Nominatim fallback if total < 10
  if (merged.length < MIN_HOSPITALS_TARGET) {
    if (!resolvedCity) {
      resolvedCity = await resolveCityNameFromCoords(lat, lng);
    }
    const nominatimResults = await queryNominatimHospitals(lat, lng, resolvedCity);
    if (nominatimResults.length > 0) {
      const res3 = mergeUniqueHospitals(merged, nominatimResults);
      merged = res3.merged;
      newlyDiscovered.push(...res3.added);
    }
  }

  // Layer 4: Major city static fallback (10+ real hospitals) if still < 10
  if (merged.length < MIN_HOSPITALS_TARGET) {
    const fallbackResults = getCityFallbackHospitals(lat, lng, resolvedCity);
    const res4 = mergeUniqueHospitals(merged, fallbackResults);
    merged = res4.merged;
    newlyDiscovered.push(...res4.added);
  }

  // Sort nearest first and cap to 15 (guaranteeing 10-15 hospitals)
  merged.sort((a, b) => haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng));
  const finalHospitals = merged.slice(0, MAX_HOSPITALS_RETURNED);

  // Cache only the hospitals included in the response (plus their nearby shelters)
  const toCache = newlyDiscovered.filter((item) =>
    finalHospitals.some((finalItem) => finalItem.hospitalId === item.hospitalId)
  );
  if (toCache.length > 0) {
    await cacheDynamicHospitalsAndLodges(toCache, client);
  }
  const freshLodges = toCache.map(buildShelterForHospital);

  return {
    hospitals: finalHospitals,
    lodges: [...allLodges, ...freshLodges],
  };
}

async function getHospitalDetail(hospitalId) {
  const client = getDocClient();

  if (client) {
    const res = await client.send(
      new GetCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
      })
    );
    if (!res.Item) return null;

    const normalized = await ensureDynamoHospitalDefaults(client, res.Item);
    const hospital = await releaseExpiredLocksIfNeeded(normalized, client);

    const lodgeRes = await client.send(
      new ScanCommand({
        TableName: config.aws.lodgesTable,
        FilterExpression: 'hospitalId = :hid',
        ExpressionAttributeValues: { ':hid': hospitalId },
      })
    );
    const lodges = (lodgeRes.Items || []).sort(
      (a, b) => Number(a.distanceMeters ?? 0) - Number(b.distanceMeters ?? 0)
    );

    return { hospital, lodges };
  }

  const store = getMemoryStore();
  const found = store.hospitals.find((h) => h.hospitalId === hospitalId);
  if (!found) return null;

  const hospital = await releaseExpiredLocksIfNeeded(found, null);
  const lodges = store.lodges
    .filter((lodge) => lodge.hospitalId === hospitalId)
    .sort((a, b) => Number(a.distanceMeters ?? 0) - Number(b.distanceMeters ?? 0));

  return { hospital: { ...hospital }, lodges };
}

class StoreError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function bookBed(hospitalId, { specialty = null, bedType = null } = {}) {
  const validSpec = specialty && VALID_SPECIALTIES.includes(specialty) ? specialty : null;
  const validBedType = bedType && VALID_BED_TYPES.includes(bedType) ? bedType : null;

  if (!validSpec && !validBedType) {
    throw new StoreError(
      'invalid_booking_target',
      400,
      'Either a valid specialty or bedType is required.'
    );
  }

  const detail = await getHospitalDetail(hospitalId);
  if (!detail) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const currentHospital = detail.hospital;
  const targetBedType =
    validBedType ||
    (Number(currentHospital.bedTypes?.emergency?.available ?? 0) > 0
      ? 'emergency'
      : VALID_BED_TYPES.find((bt) => Number(currentHospital.bedTypes?.[bt]?.available ?? 0) > 0) ||
        null);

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
    Number(currentHospital.specialties?.[validSpec]?.bedsAvailable ?? 0) <= 0 &&
    Number(currentHospital.availableBeds ?? 0) <= 0
  ) {
    throw new StoreError(
      'no_beds_available',
      409,
      'No available beds remain at this hospital right now.'
    );
  }

  const nowMs = Date.now();
  const lockedAt = new Date(nowMs).toISOString();
  const expiresAtMs = nowMs + LOCK_DURATION_MS;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const ttlEpochSeconds = Math.floor(expiresAtMs / 1000);
  const bedId = generateBedId();

  const lockEntry = {
    bedId,
    specialty: validSpec,
    bedType: targetBedType,
    lockedAt,
    expiresAt,
    status: 'LOCKED',
  };

  const client = getDocClient();
  if (client) {
    const specBeds = validSpec
      ? Number(currentHospital.specialties?.[validSpec]?.bedsAvailable ?? 0)
      : 0;
    const decSpec = Boolean(validSpec && specBeds > 0);
    const btBeds = targetBedType
      ? Number(currentHospital.bedTypes?.[targetBedType]?.available ?? 0)
      : 0;
    const decBt = Boolean(targetBedType && btBeds > 0);

    const setClauses = [
      'availableBeds = availableBeds - :one',
      'lockedBeds = list_append(if_not_exists(lockedBeds, :emptyList), :newLock)',
      'lastUpdated = :now',
    ];
    const condClauses = ['availableBeds > :zero'];
    const exprNames = {};

    if (decSpec) {
      setClauses.push('specialties.#spec.bedsAvailable = specialties.#spec.bedsAvailable - :one');
      condClauses.push('specialties.#spec.bedsAvailable > :zero');
      exprNames['#spec'] = validSpec;
    }
    if (decBt) {
      setClauses.push('bedTypes.#bt.available = bedTypes.#bt.available - :one');
      condClauses.push('bedTypes.#bt.available > :zero');
      exprNames['#bt'] = targetBedType;
    }

    try {
      const updateParams = {
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
        ConditionExpression: condClauses.join(' AND '),
        UpdateExpression: `SET ${setClauses.join(', ')}`,
        ExpressionAttributeValues: {
          ':zero': 0,
          ':one': 1,
          ':emptyList': [],
          ':newLock': [lockEntry],
          ':now': lockedAt,
        },
        ReturnValues: 'ALL_NEW',
      };
      if (Object.keys(exprNames).length > 0) {
        updateParams.ExpressionAttributeNames = exprNames;
      }

      const updatedRes = await client.send(new UpdateCommand(updateParams));

      await client
        .send(
          new PutCommand({
            TableName: config.aws.bedHoldsTable,
            Item: {
              bedId,
              hospitalId,
              specialty: validSpec,
              bedType: targetBedType,
              lockedAt,
              expiresAt: ttlEpochSeconds,
              expiresAtIso: expiresAt,
              status: 'LOCKED',
            },
          })
        )
        .catch((err) => {
          console.warn('[BedHolds] Could not write hold record:', err.message);
        });

      return {
        bedId,
        expiresAt,
        hospital: normalizeHospital(updatedRes.Attributes),
      };
    } catch (err) {
      if (err && err.name === 'ConditionalCheckFailedException') {
        throw new StoreError(
          'no_beds_available',
          409,
          'No available beds remain at this hospital right now.'
        );
      }
      throw err;
    }
  }

  const store = getMemoryStore();
  const idx = store.hospitals.findIndex((h) => h.hospitalId === hospitalId);
  const hospital = store.hospitals[idx];

  if (!hospital || Number(hospital.availableBeds ?? 0) <= 0) {
    throw new StoreError(
      'no_beds_available',
      409,
      'No available beds remain at this hospital right now.'
    );
  }

  const nextSpecialties = { ...hospital.specialties };
  if (validSpec && nextSpecialties[validSpec] && Number(nextSpecialties[validSpec].bedsAvailable ?? 0) > 0) {
    nextSpecialties[validSpec] = {
      ...nextSpecialties[validSpec],
      bedsAvailable: Number(nextSpecialties[validSpec].bedsAvailable) - 1,
    };
  }

  const nextBedTypes = { ...hospital.bedTypes };
  if (targetBedType && nextBedTypes[targetBedType] && Number(nextBedTypes[targetBedType].available ?? 0) > 0) {
    nextBedTypes[targetBedType] = {
      ...nextBedTypes[targetBedType],
      available: Number(nextBedTypes[targetBedType].available) - 1,
    };
  }

  const updatedHospital = {
    ...hospital,
    availableBeds: Math.max(0, Number(hospital.availableBeds) - 1),
    specialties: nextSpecialties,
    bedTypes: nextBedTypes,
    lockedBeds: [...(hospital.lockedBeds || []), lockEntry],
    lastUpdated: lockedAt,
  };

  store.hospitals[idx] = updatedHospital;
  store.bedHolds.set(bedId, {
    bedId,
    hospitalId,
    specialty: validSpec,
    bedType: targetBedType,
    lockedAt,
    expiresAt: ttlEpochSeconds,
    expiresAtIso: expiresAt,
    status: 'LOCKED',
  });

  return {
    bedId,
    expiresAt,
    hospital: { ...updatedHospital },
  };
}

async function releaseBed(hospitalId, bedId) {
  if (!bedId || typeof bedId !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  const detail = await getHospitalDetail(hospitalId);
  if (!detail) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const hospital = detail.hospital;
  const targetLock = (hospital.lockedBeds || []).find((lock) => lock.bedId === bedId);

  if (!targetLock) {
    return {
      released: false,
      alreadyReleased: true,
      hospital,
    };
  }

  const nowIso = new Date().toISOString();
  const updatedHospital = applyReleasedLocksToObject(hospital, [targetLock], nowIso);

  const client = getDocClient();
  if (client) {
    await client.send(
      new UpdateCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
        UpdateExpression:
          'SET availableBeds = :avail, lockedBeds = :locked, specialties = :specs, bedTypes = :btypes, lastUpdated = :now',
        ExpressionAttributeValues: {
          ':avail': updatedHospital.availableBeds,
          ':locked': updatedHospital.lockedBeds,
          ':specs': updatedHospital.specialties,
          ':btypes': updatedHospital.bedTypes,
          ':now': nowIso,
        },
      })
    );

    await client
      .send(
        new DeleteCommand({
          TableName: config.aws.bedHoldsTable,
          Key: { bedId },
        })
      )
      .catch(() => null);

    return {
      released: true,
      alreadyReleased: false,
      hospital: updatedHospital,
    };
  }

  const store = getMemoryStore();
  const idx = store.hospitals.findIndex((h) => h.hospitalId === hospitalId);
  if (idx !== -1) {
    store.hospitals[idx] = updatedHospital;
  }
  store.bedHolds.delete(bedId);

  return {
    released: true,
    alreadyReleased: false,
    hospital: { ...updatedHospital },
  };
}

async function joinWaitlist(hospitalId, { bedType = null, specialty = null } = {}) {
  const validBedType = bedType && VALID_BED_TYPES.includes(bedType) ? bedType : null;
  const validSpec = specialty && VALID_SPECIALTIES.includes(specialty) ? specialty : null;

  if (!validBedType && !validSpec) {
    throw new StoreError(
      'invalid_waitlist_target',
      400,
      'Either a valid bedType or specialty is required.'
    );
  }

  const detail = await getHospitalDetail(hospitalId);
  if (!detail) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const hospital = detail.hospital;
  const nowIso = new Date().toISOString();

  if (validBedType) {
    const bt = hospital.bedTypes?.[validBedType];
    if (bt && bt.available > 0) {
      throw new StoreError(
        'beds_available_no_waitlist',
        409,
        `${bt.label} beds are currently available (${bt.available}). You can book directly.`
      );
    }
  } else if (validSpec) {
    const sp = hospital.specialties?.[validSpec];
    if (sp && sp.bedsAvailable > 0) {
      throw new StoreError(
        'beds_available_no_waitlist',
        409,
        `Beds are currently available for ${validSpec} (${sp.bedsAvailable}). You can book directly.`
      );
    }
  }

  const nextBedTypes = { ...hospital.bedTypes };
  const nextSpecialties = { ...hospital.specialties };
  let newPosition = 1;
  let targetKey = validBedType || validSpec;

  if (validBedType && nextBedTypes[validBedType]) {
    newPosition = Number(nextBedTypes[validBedType].waiting ?? 0) + 1;
    nextBedTypes[validBedType] = {
      ...nextBedTypes[validBedType],
      waiting: newPosition,
    };
  } else if (validSpec && nextSpecialties[validSpec]) {
    newPosition = Number(nextSpecialties[validSpec].waiting ?? 0) + 1;
    nextSpecialties[validSpec] = {
      ...nextSpecialties[validSpec],
      waiting: newPosition,
    };
  }

  const nextWaitingBeds = Number(hospital.waitingBeds ?? 0) + 1;
  const token = generateWaitlistToken(newPosition);

  const client = getDocClient();
  if (client) {
    const updatedRes = await client.send(
      new UpdateCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
        UpdateExpression:
          'SET bedTypes = :btypes, specialties = :specs, waitingBeds = :wait, lastUpdated = :now',
        ExpressionAttributeValues: {
          ':btypes': nextBedTypes,
          ':specs': nextSpecialties,
          ':wait': nextWaitingBeds,
          ':now': nowIso,
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    return {
      token,
      position: newPosition,
      targetKey,
      waitingCount: newPosition,
      hospital: normalizeHospital(updatedRes.Attributes),
    };
  }

  const store = getMemoryStore();
  const idx = store.hospitals.findIndex((h) => h.hospitalId === hospitalId);
  const updatedHospital = {
    ...hospital,
    bedTypes: nextBedTypes,
    specialties: nextSpecialties,
    waitingBeds: nextWaitingBeds,
    lastUpdated: nowIso,
  };
  if (idx !== -1) {
    store.hospitals[idx] = updatedHospital;
  }

  return {
    token,
    position: newPosition,
    targetKey,
    waitingCount: newPosition,
    hospital: { ...updatedHospital },
  };
}

async function allocateBed(hospitalId, bedId) {
  if (!bedId || typeof bedId !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  const detail = await getHospitalDetail(hospitalId);
  if (!detail) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const hospital = detail.hospital;
  const targetLock = (hospital.lockedBeds || []).find((lock) => lock.bedId === bedId);
  if (!targetLock) {
    throw new StoreError(
      'lock_not_found',
      404,
      `Locked bed ${bedId} was not found or already expired.`
    );
  }

  const nowIso = new Date().toISOString();
  const allocatedEntry = {
    bedId: targetLock.bedId,
    specialty: targetLock.specialty || null,
    bedType: targetLock.bedType || null,
    lockedAt: targetLock.lockedAt,
    allocatedAt: nowIso,
    status: 'ALLOCATED',
  };

  const nextLocked = (hospital.lockedBeds || []).filter((lock) => lock.bedId !== bedId);
  const nextAllocated = [allocatedEntry, ...(hospital.allocatedBeds || [])];

  const client = getDocClient();
  if (client) {
    const updatedRes = await client.send(
      new UpdateCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
        UpdateExpression:
          'SET lockedBeds = :locked, allocatedBeds = :allocated, lastUpdated = :now',
        ExpressionAttributeValues: {
          ':locked': nextLocked,
          ':allocated': nextAllocated,
          ':now': nowIso,
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    await client
      .send(
        new DeleteCommand({
          TableName: config.aws.bedHoldsTable,
          Key: { bedId },
        })
      )
      .catch(() => null);

    return {
      allocated: true,
      allocatedBed: allocatedEntry,
      hospital: normalizeHospital(updatedRes.Attributes),
    };
  }

  const store = getMemoryStore();
  const idx = store.hospitals.findIndex((h) => h.hospitalId === hospitalId);
  const updatedHospital = {
    ...hospital,
    lockedBeds: nextLocked,
    allocatedBeds: nextAllocated,
    lastUpdated: nowIso,
  };
  if (idx !== -1) {
    store.hospitals[idx] = updatedHospital;
  }
  store.bedHolds.delete(bedId);

  return {
    allocated: true,
    allocatedBed: allocatedEntry,
    hospital: { ...updatedHospital },
  };
}

async function updateHospitalStaffStatus(
  hospitalId,
  { availableBeds, waitingBeds, nextDischargeMins } = {}
) {
  const detail = await getHospitalDetail(hospitalId);
  if (!detail) {
    throw new StoreError('hospital_not_found', 404, 'Hospital not found.');
  }

  const hospital = detail.hospital;
  const nowIso = new Date().toISOString();

  const nextAvailable =
    availableBeds !== undefined && Number.isFinite(Number(availableBeds))
      ? Math.max(0, Math.round(Number(availableBeds)))
      : Number(hospital.availableBeds ?? 0);

  const nextWaiting =
    waitingBeds !== undefined && Number.isFinite(Number(waitingBeds))
      ? Math.max(0, Math.round(Number(waitingBeds)))
      : Number(hospital.waitingBeds ?? 0);

  const nextDischarge =
    nextDischargeMins !== undefined && Number.isFinite(Number(nextDischargeMins))
      ? Math.max(0, Math.round(Number(nextDischargeMins)))
      : Number(hospital.nextDischargeMins ?? 20);

  const client = getDocClient();
  if (client) {
    const updatedRes = await client.send(
      new UpdateCommand({
        TableName: config.aws.hospitalsTable,
        Key: { hospitalId },
        UpdateExpression:
          'SET availableBeds = :avail, waitingBeds = :wait, nextDischargeMins = :disc, lastUpdated = :now',
        ExpressionAttributeValues: {
          ':avail': nextAvailable,
          ':wait': nextWaiting,
          ':disc': nextDischarge,
          ':now': nowIso,
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    return {
      updated: true,
      hospital: normalizeHospital(updatedRes.Attributes),
    };
  }

  const store = getMemoryStore();
  const idx = store.hospitals.findIndex((h) => h.hospitalId === hospitalId);
  const updatedHospital = {
    ...hospital,
    availableBeds: nextAvailable,
    waitingBeds: nextWaiting,
    nextDischargeMins: nextDischarge,
    lastUpdated: nowIso,
  };
  if (idx !== -1) {
    store.hospitals[idx] = updatedHospital;
  }

  return {
    updated: true,
    hospital: { ...updatedHospital },
  };
}

async function rejectBed(hospitalId, bedId, reason = '') {
  if (!bedId || typeof bedId !== 'string') {
    throw new StoreError('invalid_bed_id', 400, 'bedId is required.');
  }

  // Reuse releaseBed so bed counts (availableBeds, bedTypes, specialties) are restored cleanly
  const releasedResult = await releaseBed(hospitalId, bedId);
  if (!releasedResult.released) {
    throw new StoreError(
      'lock_not_found',
      404,
      `Locked bed ${bedId} was not found or already processed.`
    );
  }

  return {
    rejected: true,
    bedId,
    reason: String(reason || '').trim() || 'Rejected by hospital reception desk.',
    hospital: releasedResult.hospital,
  };
}

function registerApprovedHospitalInMemory(rawHospital) {
  const store = getMemoryStore();
  const normalized = normalizeHospital(rawHospital);
  const existingIdx = store.hospitals.findIndex((h) => h.hospitalId === normalized.hospitalId);
  if (existingIdx !== -1) {
    store.hospitals[existingIdx] = normalized;
  } else {
    store.hospitals.push(normalized);
  }
  if (!store.lodges.some((l) => l.hospitalId === normalized.hospitalId)) {
    store.lodges.push(buildShelterForHospital(normalized));
  }
  return { ...normalized };
}

module.exports = {
  VALID_SPECIALTIES,
  VALID_BED_TYPES,
  LOCK_DURATION_MS,
  StoreError,
  listHospitalsAndLodges,
  getHospitalDetail,
  bookBed,
  releaseBed,
  joinWaitlist,
  allocateBed,
  rejectBed,
  updateHospitalStaffStatus,
  registerApprovedHospitalInMemory,
  normalizeHospital,
  resetInMemoryStore,
};
