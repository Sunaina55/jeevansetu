import type { HospitalRegistrationPayload } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface RegistrationMeta {
  hospitalTypes: string[];
  states: string[];
  maxDocumentSizeBytes: number;
  allowedDocumentTypes: string[];
}

export interface RegistrationSubmitResponse {
  registered: boolean;
  hospitalId: string;
  uniqueHospitalId: string;
  hospitalName: string;
  staffEmail: string;
  status: 'ACTIVE';
  message: string;
}

export interface ExistingHospitalStaffRegistrationPayload {
  hospitalId: string;
  licenceNumber: string;
  staffName?: string;
  staffEmail: string;
  password: string;
  confirmPassword: string;
}

export interface ExistingHospitalStaffRegistrationResponse {
  registered: boolean;
  staffId: string;
  staffLoginId: string;
  hospitalId: string;
  hospitalName: string;
  staffEmail: string;
  status: 'ACTIVE';
  message: string;
}

export async function registerStaffForExistingHospital(
  payload: ExistingHospitalStaffRegistrationPayload
): Promise<ExistingHospitalStaffRegistrationResponse> {
  const res = await fetch(`${API_BASE}/api/staff-auth/register-existing`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to register staff account for the selected hospital.');
  }
  return body;
}

export async function fetchRegistrationMeta(): Promise<RegistrationMeta> {
  const res = await fetch(`${API_BASE}/api/staff-auth/register/meta`, {
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to load registration form options.');
  }
  return body;
}

export async function submitHospitalRegistration(
  payload: HospitalRegistrationPayload
): Promise<RegistrationSubmitResponse> {
  const res = await fetch(`${API_BASE}/api/staff-auth/register`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || 'Unable to submit hospital registration application.');
  }
  return body;
}
