import type {
  AuthenticatedStaffHospital,
  Hospital,
  HospitalStaffUser,
  RegisteredHospitalOption,
  StaffAdminContact,
  StaffLoginPayload,
  StaffSession,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class StaffApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'StaffApiError';
    this.status = status;
    this.code = code;
  }
}

export interface RegisteredHospitalsResponse {
  hospitals: RegisteredHospitalOption[];
  registrationNotice: string;
  adminContact: StaffAdminContact;
}

export interface StaffHospitalDetailResponse {
  hospital: Hospital;
  registeredHospital: AuthenticatedStaffHospital;
  staff: HospitalStaffUser;
}

export async function fetchHospitalCities(): Promise<string[]> {
  const res = await fetch(apiUrl('/api/staff-auth/cities'), {
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StaffApiError(
      res.status,
      body.error || 'failed_to_list_cities',
      body.message || 'Unable to load hospital cities.'
    );
  }
  return Array.isArray(body.cities) ? body.cities : [];
}

export async function fetchRegisteredHospitals(params?: {
  city?: string;
  state?: string;
  location?: string;
  q?: string;
}): Promise<RegisteredHospitalsResponse> {
  const search = new URLSearchParams();
  if (params?.city) search.set('city', params.city);
  if (params?.state) search.set('state', params.state);
  if (params?.location) search.set('location', params.location);
  if (params?.q) search.set('q', params.q);
  const qs = search.toString();

  const res = await fetch(apiUrl(`/api/staff-auth/hospitals${qs ? `?${qs}` : ''}`), {
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StaffApiError(
      res.status,
      body.error || 'failed_to_list_hospitals',
      body.message || 'Unable to load registered hospitals.'
    );
  }
  return body;
}

export async function loginHospitalStaff(payload: StaffLoginPayload): Promise<StaffSession> {
  const res = await fetch(apiUrl('/api/staff-auth/login'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StaffApiError(
      res.status,
      body.error || 'invalid_credentials',
      body.message || 'Invalid hospital staff credentials.'
    );
  }
  return {
    staff: body.staff,
    hospital: body.hospital,
    expiresAt: body.expiresAt || null,
  };
}

export async function fetchStaffSession(): Promise<StaffSession | null> {
  const res = await fetch(apiUrl('/api/staff-auth/me'), {
    credentials: 'include',
  });
  if (res.status === 401) {
    return null;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.authenticated) {
    return null;
  }
  return {
    staff: body.staff,
    hospital: body.hospital,
    expiresAt: body.expiresAt || null,
  };
}

export async function fetchStaffHospitalDetail(): Promise<StaffHospitalDetailResponse> {
  const res = await fetch(apiUrl('/api/staff-auth/hospital'), {
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StaffApiError(
      res.status,
      body.error || 'failed_to_load_assigned_hospital',
      body.message || 'Unable to load your hospital capacity desk.'
    );
  }
  return body;
}

export async function logoutHospitalStaff(): Promise<void> {
  await fetch(apiUrl('/api/staff-auth/logout'), {
    method: 'POST',
    credentials: 'include',
  });
}

export async function requestStaffPasswordReset(payload: {
  email: string;
  uniqueHospitalId?: string;
}): Promise<{ ok: boolean; message: string; adminContact: StaffAdminContact }> {
  const res = await fetch(apiUrl('/api/staff-auth/forgot-password'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StaffApiError(
      res.status,
      body.error || 'forgot_password_failed',
      body.message || 'Unable to submit password reset request.'
    );
  }
  return body;
}
