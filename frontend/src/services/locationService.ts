import type { LocationAccuracy, LocationChoice, UserLocation } from '../types';

const STORAGE_KEY_PREFIX = 'jeevansetu_location_';

export type GeolocationFailureReason =
  | 'unsupported'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout'
  | 'unknown';

export class LocationError extends Error {
  reason: GeolocationFailureReason;

  constructor(reason: GeolocationFailureReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

export function loadSavedLocation(userId: string): UserLocation | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserLocation;
    if (!parsed || !parsed.label) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveUserLocation(userId: string, location: UserLocation): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(location));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function clearUserLocation(userId: string): void {
  try {
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}${userId}`);
  } catch {
    // Ignore
  }
}
function formatCoord(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(4)}° ${value >= 0 ? positive : negative}`;
}

async function reverseGeocode(lat: number, lng: number): Promise<{ city?: string; area?: string; label: string }> {
  const fallbackLabel = `${formatCoord(lat, 'N', 'S')}, ${formatCoord(lng, 'E', 'W')}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=14`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { label: fallbackLabel };
    }
    const data = await res.json();
    const addr = data.address || {};
    const area = addr.suburb || addr.neighbourhood || addr.road || addr.town;
    const city = addr.city || addr.state_district || addr.county || addr.state;
    const parts = [area, city].filter(Boolean);
    return {
      area,
      city,
      label: parts.length > 0 ? parts.join(', ') : fallbackLabel,
    };
  } catch {
    return { label: fallbackLabel };
  } finally {
    window.clearTimeout(timer);
  }
}

export function supportsBackgroundGeolocation(): boolean {
  // Standard web browsers do not support persistent background geolocation
  // outside an active browser tab/session.
  return false;
}
function roundCoord(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export async function requestBrowserLocation(
  choice: LocationChoice,
  accuracy: LocationAccuracy = 'precise'
): Promise<UserLocation> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    throw new LocationError(
      'unsupported',
      'Geolocation is not supported by your browser. Please enter your location manually.'
    );
  }

  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: accuracy === 'precise',
      timeout: 12000,
      maximumAge: accuracy === 'precise' ? 30000 : 120000,
    });
  }).catch((err: GeolocationPositionError) => {
    switch (err.code) {
      case err.PERMISSION_DENIED:
        throw new LocationError(
          'permission_denied',
          'Location permission was denied in your browser. You can enable it in browser settings or enter your city/area manually below.'
        );
      case err.POSITION_UNAVAILABLE:
        throw new LocationError(
          'position_unavailable',
          'Your device could not determine its current location. Please enter your city or PIN code manually.'
        );
      case err.TIMEOUT:
        throw new LocationError(
          'timeout',
          'Location lookup timed out. Please try again or enter your area manually.'
        );
      default:
        throw new LocationError(
          'unknown',
          'Unable to access location services right now. You can enter your location manually.'
        );
    }
  });

  const { latitude: rawLat, longitude: rawLng } = position.coords;
const latitude = accuracy === 'approximate' ? roundCoord(rawLat, 2) : rawLat;
const longitude = accuracy === 'approximate' ? roundCoord(rawLng, 2) : rawLng;
  const place = await reverseGeocode(latitude, longitude);

  return {
    mode: 'gps',
    choice,
    accuracy,
    lat: latitude,
    lng: longitude,
    city: place.city,
    area: place.area,
    label: place.label,
    updatedAt: new Date().toISOString(),
  };
}

export interface PlaceSuggestion {
  id: string;
  label: string;
  sublabel: string;
  city?: string;
  lat: number;
  lng: number;
}

export const QUICK_CITY_PRESETS: PlaceSuggestion[] = [
  {
    id: 'city-kolkata',
    label: 'Kolkata',
    sublabel: 'West Bengal, India',
    city: 'Kolkata',
    lat: 22.5726,
    lng: 88.3639,
  },
  {
    id: 'city-varanasi',
    label: 'Varanasi',
    sublabel: 'Uttar Pradesh, India',
    city: 'Varanasi',
    lat: 25.3176,
    lng: 82.9739,
  },
  {
    id: 'city-delhi',
    label: 'New Delhi',
    sublabel: 'Delhi, India',
    city: 'New Delhi',
    lat: 28.6139,
    lng: 77.209,
  },
  {
    id: 'city-mumbai',
    label: 'Mumbai',
    sublabel: 'Maharashtra, India',
    city: 'Mumbai',
    lat: 19.076,
    lng: 72.8777,
  },
];

interface NominatimSearchItem {
  place_id: number | string;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

export async function searchIndianPlaces(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=5&q=${encodeURIComponent(
    trimmed
  )}`;
  const res = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Unable to search locations right now.');
  }

  const items = (await res.json()) as NominatimSearchItem[];
  return items
    .map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

      const parts = (item.display_name || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const primary = item.name?.trim() || parts[0] || trimmed;
      const secondaryParts = parts.slice(1, 3);
      const label =
        secondaryParts.length > 0 && secondaryParts[0] !== primary
          ? `${primary}, ${secondaryParts[0]}`
          : primary;

      return {
        id: String(item.place_id),
        label,
        sublabel: parts.slice(1).join(', '),
        city: primary,
        lat,
        lng,
      } satisfies PlaceSuggestion;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}

export function buildSelectedPlaceLocation(place: PlaceSuggestion): UserLocation {
  return {
    mode: 'manual',
    choice: 'never',
    accuracy: 'approximate',
    lat: place.lat,
    lng: place.lng,
    label: place.label,
    city: place.city || place.label,
    updatedAt: new Date().toISOString(),
  };
}

export function buildManualLocation(query: string): UserLocation {
  const trimmed = query.trim();
  const presetMatch = QUICK_CITY_PRESETS.find(
    (c) => c.label.toLowerCase() === trimmed.toLowerCase()
  );
  if (presetMatch) {
    return buildSelectedPlaceLocation(presetMatch);
  }
  return {
    mode: 'manual',
    choice: 'never',
    accuracy: 'approximate',
    label: trimmed,
    city: trimmed,
    updatedAt: new Date().toISOString(),
  };
}
