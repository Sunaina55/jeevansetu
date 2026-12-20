import type {
  BedTypeKey,
  Hospital,
  Lodge,
  SpecialtyKey,
  WaitlistResponse,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface HospitalsResponse {
  hospitals: Hospital[];
  lodges: Lodge[];
}

export interface CityOption {
  value: string;
  label: string;
}

export async function fetchAvailableCities(): Promise<CityOption[]> {
  const res = await fetch(`${API_BASE}/api/hospitals/cities`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load available cities.');
  }
  const data = (await res.json()) as { cities?: CityOption[] };
  return Array.isArray(data.cities) ? data.cities : [];
}

export interface HospitalDetailResponse {
  hospital: Hospital;
  lodges: Lodge[];
  nearbyShelters?: Lodge[];
}

export interface BookBedResponse {
  bedId: string;
  expiresAt: string;
  hospital: Hospital;
}

export interface ReleaseBedResponse {
  released: boolean;
  alreadyReleased: boolean;
  hospital: Hospital;
}

export interface AllocateBedResponse {
  allocated: boolean;
  hospital: Hospital;
}

export interface StaffStatusUpdateResponse {
  updated: boolean;
  hospital: Hospital;
}

function buildCoordQuery(
  lat?: number,
  lng?: number,
  specialty?: SpecialtyKey | null,
  city?: string
): string {
  const search = new URLSearchParams();
  if (lat !== undefined && lng !== undefined) {
    search.set('lat', String(lat));
    search.set('lng', String(lng));
  }
  if (specialty) {
    search.set('specialty', specialty);
  }
  if (city) {
    search.set('city', city);
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchHospitals(params?: {
  lat?: number;
  lng?: number;
  specialty?: SpecialtyKey | null;
  city?: string;
}): Promise<HospitalsResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng, params?.specialty, params?.city);
  const res = await fetch(`${API_BASE}/api/hospitals${qs}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load nearby hospital availability.');
  }
  return res.json();
}

export async function fetchHospitalDetail(
  hospitalId: string,
  params?: { lat?: number; lng?: number }
): Promise<HospitalDetailResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(`${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}${qs}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load hospital details.');
  }
  return res.json();
}

export async function bookHospitalBed(
  hospitalId: string,
  payload: { specialty?: SpecialtyKey; bedType?: BedTypeKey },
  params?: { lat?: number; lng?: number }
): Promise<BookBedResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/book-bed${qs}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to lock a bed at this hospital.');
  }
  return body;
}

export async function releaseHospitalBed(
  hospitalId: string,
  bedId: string,
  params?: { lat?: number; lng?: number }
): Promise<ReleaseBedResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/release-bed${qs}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bedId }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to release bed hold.');
  }
  return body;
}

export async function joinHospitalWaitlist(
  hospitalId: string,
  payload: { bedType?: BedTypeKey; specialty?: SpecialtyKey },
  params?: { lat?: number; lng?: number }
): Promise<WaitlistResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/waitlist${qs}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to join waitlist.');
  }
  return body;
}

export async function allocateHospitalBed(
  hospitalId: string,
  bedId: string,
  params?: { lat?: number; lng?: number }
): Promise<AllocateBedResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/allocate-bed${qs}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bedId }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to confirm arrival & allocate bed.');
  }
  return body;
}

export interface RejectBedResponse {
  rejected: boolean;
  bedId: string;
  reason: string;
  hospital: Hospital;
}

export async function rejectHospitalBed(
  hospitalId: string,
  bedId: string,
  reason?: string,
  params?: { lat?: number; lng?: number }
): Promise<RejectBedResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/reject-bed${qs}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bedId, reason }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to reject bed request.');
  }
  return body;
}

export async function updateHospitalStaffStatus(
  hospitalId: string,
  updates: {
    availableBeds?: number;
    waitingBeds?: number;
    nextDischargeMins?: number;
  },
  params?: { lat?: number; lng?: number }
): Promise<StaffStatusUpdateResponse> {
  const qs = buildCoordQuery(params?.lat, params?.lng);
  const res = await fetch(
    `${API_BASE}/api/hospitals/${encodeURIComponent(hospitalId)}/staff-status${qs}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to update hospital bed metrics.');
  }
  return body;
}
