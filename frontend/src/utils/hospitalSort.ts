import type { Hospital, SpecialtyKey } from '../types';

export type SortOption = 'smart' | 'beds_desc' | 'beds_asc' | 'distance_asc';

export type ActiveSpecialtyFilter =
  | SpecialtyKey
  | 'all'
  | 'All Specialties'
  | ''
  | null
  | undefined;

export const SORT_OPTION_LABELS: Array<{ value: SortOption; label: string }> = [
  { value: 'smart', label: 'Smart (Recommended)' },
  { value: 'beds_desc', label: 'Beds: High to Low' },
  { value: 'beds_asc', label: 'Beds: Low to High' },
  { value: 'distance_asc', label: 'Nearest First' },
];

const SPECIALTY_KEYS: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const CROSS_CITY_THRESHOLD_KM = 100;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function hasValidCoords(hospital: Pick<Hospital, 'lat' | 'lng'>): boolean {
  return (
    typeof hospital.lat === 'number' &&
    typeof hospital.lng === 'number' &&
    Number.isFinite(hospital.lat) &&
    Number.isFinite(hospital.lng) &&
    !(hospital.lat === 0 && hospital.lng === 0)
  );
}

function isSpecialtyKey(value: ActiveSpecialtyFilter): value is SpecialtyKey {
  return (
    value === 'cardiac' ||
    value === 'neuro' ||
    value === 'trauma' ||
    value === 'respiratory'
  );
}

/**
 * Returns live available beds relevant to the current specialty filter.
 * - On All Specialties (or unset): returns total live available beds across wards/specialties.
 * - On a specific specialty: returns available beds for that specialty (defaulting to 0).
 */
export function getRelevantBedCount(
  hospital: Hospital,
  activeSpecialty?: ActiveSpecialtyFilter
): number {
  if (isSpecialtyKey(activeSpecialty)) {
    const raw = hospital.specialties?.[activeSpecialty]?.bedsAvailable;
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : 0;
  }

  if (typeof hospital.availableBeds === 'number' && Number.isFinite(hospital.availableBeds)) {
    return Math.max(0, hospital.availableBeds);
  }
  if (typeof hospital.available === 'number' && Number.isFinite(hospital.available)) {
    return Math.max(0, hospital.available);
  }

  if (hospital.bedTypes) {
    const wardSum =
      (hospital.bedTypes.emergency?.available ?? 0) +
      (hospital.bedTypes.icu?.available ?? 0) +
      (hospital.bedTypes.normal?.available ?? 0);
    return Math.max(0, wardSum);
  }

  const specSum = SPECIALTY_KEYS.reduce(
    (sum, key) => sum + Math.max(0, hospital.specialties?.[key]?.bedsAvailable ?? 0),
    0
  );
  return Math.max(0, specSum);
}

function computeCityCentroid(hospitals: Hospital[]): { lat: number; lng: number } | null {
  const located = hospitals.filter(hasValidCoords);
  if (located.length === 0) return null;
  const sum = located.reduce(
    (acc, h) => ({ lat: acc.lat + h.lat, lng: acc.lng + h.lng }),
    { lat: 0, lng: 0 }
  );
  return {
    lat: sum.lat / located.length,
    lng: sum.lng / located.length,
  };
}

/**
 * Returns effective distance in km for ranking within the active view:
 * - Uses valid hospital.distanceKm when present and consistent with local search.
 * - Falls back to Haversine distance from the selected city's centroid when distanceKm is missing
 *   or when all hospitals show cross-city distances (> 100 km, e.g., GPS in one city while viewing another).
 * - Returns null when a hospital has no valid coordinates yet.
 */
export function getEffectiveDistanceKm(
  hospital: Hospital,
  allHospitalsInView: Hospital[]
): number | null {
  const rawDist =
    typeof hospital.distanceKm === 'number' &&
    Number.isFinite(hospital.distanceKm) &&
    hospital.distanceKm >= 0
      ? hospital.distanceKm
      : null;

  const validDistances = allHospitalsInView
    .map((h) => h.distanceKm)
    .filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d >= 0);

  const isCrossCityView =
    validDistances.length > 0 && validDistances.every((d) => d > CROSS_CITY_THRESHOLD_KM);

  if (rawDist !== null && !isCrossCityView) {
    return rawDist;
  }

  if (!hasValidCoords(hospital)) {
    return null;
  }

  const centroid = computeCityCentroid(allHospitalsInView);
  if (!centroid) {
    return rawDist;
  }

  return Number(haversineKm(centroid.lat, centroid.lng, hospital.lat, hospital.lng).toFixed(2));
}

function compareNullableDistanceAsc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/**
 * Universally sorts hospitals across any city and specialty filter without mutating the input array.
 */
export function sortHospitals(
  hospitals: Hospital[],
  activeSpecialty: ActiveSpecialtyFilter = 'all',
  sortBy: SortOption = 'smart'
): Hospital[] {
  if (hospitals.length <= 1) {
    return [...hospitals];
  }

  const enriched = hospitals.map((hospital) => ({
    hospital,
    beds: getRelevantBedCount(hospital, activeSpecialty),
    dist: getEffectiveDistanceKm(hospital, hospitals),
  }));

  if (sortBy === 'beds_desc') {
    return enriched
      .sort((a, b) => {
        if (b.beds !== a.beds) return b.beds - a.beds;
        const distDiff = compareNullableDistanceAsc(a.dist, b.dist);
        if (distDiff !== 0) return distDiff;
        return a.hospital.name.localeCompare(b.hospital.name);
      })
      .map((entry) => entry.hospital);
  }

  if (sortBy === 'beds_asc') {
    return enriched
      .sort((a, b) => {
        if (a.beds !== b.beds) return a.beds - b.beds;
        const distDiff = compareNullableDistanceAsc(a.dist, b.dist);
        if (distDiff !== 0) return distDiff;
        return a.hospital.name.localeCompare(b.hospital.name);
      })
      .map((entry) => entry.hospital);
  }

  if (sortBy === 'distance_asc') {
    return enriched
      .sort((a, b) => {
        const distDiff = compareNullableDistanceAsc(a.dist, b.dist);
        if (distDiff !== 0) return distDiff;
        if (b.beds !== a.beds) return b.beds - a.beds;
        return a.hospital.name.localeCompare(b.hospital.name);
      })
      .map((entry) => entry.hospital);
  }

  // 'smart' (Recommended): available hospitals (>0 relevant beds) always rank ahead of 0-bed hospitals
  const logBedsValues = enriched.map((e) => Math.log1p(e.beds));
  const minLog = Math.min(...logBedsValues);
  const maxLog = Math.max(...logBedsValues);

  const validDists = enriched
    .map((e) => e.dist)
    .filter((d): d is number => d !== null && Number.isFinite(d));
  const hasValidDistances = validDists.length > 0;
  const minDist = hasValidDistances ? Math.min(...validDists) : 0;
  const maxDist = hasValidDistances ? Math.max(...validDists) : 0;
  const distSpan = maxDist - minDist;

  const scored = enriched.map((entry) => {
    const logVal = Math.log1p(entry.beds);
    const normBeds = maxLog === minLog ? 1 : (logVal - minLog) / (maxLog - minLog);

    let normProximity = 0.5;
    if (hasValidDistances && distSpan > 0) {
      normProximity = entry.dist === null ? 0 : (maxDist - entry.dist) / distSpan;
    }

    const score = 0.55 * normBeds + 0.45 * normProximity;
    return {
      ...entry,
      hasBeds: entry.beds > 0 ? 1 : 0,
      score,
    };
  });

  return scored
    .sort((a, b) => {
      if (b.hasBeds !== a.hasBeds) return b.hasBeds - a.hasBeds;
      if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
      if (b.beds !== a.beds) return b.beds - a.beds;
      const distDiff = compareNullableDistanceAsc(a.dist, b.dist);
      if (distDiff !== 0) return distDiff;
      return a.hospital.name.localeCompare(b.hospital.name);
    })
    .map((entry) => entry.hospital);
}
