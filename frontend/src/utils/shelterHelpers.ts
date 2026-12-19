import type { Hospital, Lodge, UserLocation } from '../types';

export interface EnrichedLodge extends Lodge {
  hospitalName?: string;
  hospitalAddress?: string;
  resolvedAddress: string;
  computedDistanceMeters: number;
  distanceKm: number;
  distanceLabel: string;
  estimatedTravelMins: number;
  mapsUrl: string;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatShelterDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.max(50, Math.round(meters))} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function enrichSingleLodge(
  lodge: Lodge,
  parentHospital: Hospital | undefined,
  location: UserLocation
): EnrichedLodge {
  const hasUserCoords =
    typeof location.lat === 'number' &&
    typeof location.lng === 'number' &&
    Number.isFinite(location.lat) &&
    Number.isFinite(location.lng);

  const hasLodgeCoords =
    typeof lodge.lat === 'number' &&
    typeof lodge.lng === 'number' &&
    Number.isFinite(lodge.lat) &&
    Number.isFinite(lodge.lng);

  const computedDistanceMeters =
    hasUserCoords && hasLodgeCoords
      ? haversineMeters(location.lat as number, location.lng as number, lodge.lat, lodge.lng)
      : Number(lodge.distanceMeters ?? 500);

  const distanceKm = Number((computedDistanceMeters / 1000).toFixed(1));
  const estimatedTravelMins = Math.max(2, Math.round((computedDistanceMeters / 1000 / 20) * 60));

  const resolvedAddress =
    lodge.address?.trim() ||
    (parentHospital?.address
      ? `Near ${parentHospital.name}, ${parentHospital.address}`
      : parentHospital?.name
      ? `Near ${parentHospital.name}`
      : location.label);

  const mapsUrl = hasLodgeCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        `${lodge.lat},${lodge.lng}`
      )}&travelmode=driving&dir_action=navigate`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        `${lodge.name}, ${resolvedAddress}`
      )}&travelmode=driving&dir_action=navigate`;

  return {
    ...lodge,
    address: lodge.address || resolvedAddress,
    hospitalName: parentHospital?.name,
    hospitalAddress: parentHospital?.address,
    resolvedAddress,
    computedDistanceMeters,
    distanceKm,
    distanceLabel: formatShelterDistance(computedDistanceMeters),
    estimatedTravelMins,
    mapsUrl,
  };
}

export function getSheltersForActiveLocation(
  hospitals: Hospital[],
  lodges: Lodge[],
  location: UserLocation
): EnrichedLodge[] {
  const hospitalMap = new Map<string, Hospital>();
  for (const h of hospitals) {
    hospitalMap.set(h.hospitalId, h);
  }

  // Scope shelters to active city hospitals when hospitals are loaded
  const relevantLodges =
    hospitalMap.size > 0
      ? lodges.filter((lodge) => hospitalMap.has(lodge.hospitalId))
      : lodges;

  const seenIds = new Set<string>();
  const enriched: EnrichedLodge[] = [];

  for (const lodge of relevantLodges) {
    if (seenIds.has(lodge.lodgeId)) continue;
    seenIds.add(lodge.lodgeId);

    const parentHospital = hospitalMap.get(lodge.hospitalId);
    enriched.push(enrichSingleLodge(lodge, parentHospital, location));
  }

  enriched.sort((a, b) => a.computedDistanceMeters - b.computedDistanceMeters);
  return enriched;
}
