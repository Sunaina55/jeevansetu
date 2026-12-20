import type {
  AdminSession,
  ApplicationCounts,
  ApplicationStatus,
  HospitalApplication,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class AdminApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApplicationsListResponse {
  applications: HospitalApplication[];
  counts: ApplicationCounts;
}

export interface ApproveApplicationResponse {
  approved: boolean;
  application: HospitalApplication;
  uniqueHospitalId: string;
  hospitalId: string;
  activatedStaff: {
    staffId: string;
    name: string;
    email: string;
    role: string;
    status: string;
    hospitalId: string;
  };
}

export async function loginAdmin(email: string, password: string): Promise<AdminSession> {
  const res = await fetch(`${API_BASE}/api/admin/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AdminApiError(
      res.status,
      body.error || 'invalid_admin_credentials',
      body.message || 'Invalid administrator credentials.'
    );
  }
  return { admin: body.admin, expiresAt: body.expiresAt || null };
}

export async function fetchAdminSession(): Promise<AdminSession | null> {
  const res = await fetch(`${API_BASE}/api/admin/me`, {
    credentials: 'include',
  });
  if (res.status === 401 || res.status === 403) {
    return null;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.authenticated) return null;
  return { admin: body.admin, expiresAt: body.expiresAt || null };
}

export async function logoutAdmin(): Promise<void> {
  await fetch(`${API_BASE}/api/admin/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function fetchAdminApplications(
  status: ApplicationStatus | 'ALL' = 'ALL'
): Promise<ApplicationsListResponse> {
  const qs = `?status=${encodeURIComponent(status)}`;
  const res = await fetch(`${API_BASE}/api/admin/applications${qs}`, {
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AdminApiError(
      res.status,
      body.error || 'failed_to_list_applications',
      body.message || 'Unable to load hospital applications.'
    );
  }
  return body;
}

export async function approveApplication(
  applicationId: string
): Promise<ApproveApplicationResponse> {
  const res = await fetch(
    `${API_BASE}/api/admin/applications/${encodeURIComponent(applicationId)}/approve`,
    {
      method: 'POST',
      credentials: 'include',
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AdminApiError(
      res.status,
      body.error || 'approval_failed',
      body.message || 'Unable to approve application.'
    );
  }
  return body;
}

export async function rejectApplication(
  applicationId: string,
  rejectionReason: string
): Promise<{ rejected: boolean; application: HospitalApplication }> {
  const res = await fetch(
    `${API_BASE}/api/admin/applications/${encodeURIComponent(applicationId)}/reject`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejectionReason }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AdminApiError(
      res.status,
      body.error || 'rejection_failed',
      body.message || 'Unable to reject application.'
    );
  }
  return body;
}
