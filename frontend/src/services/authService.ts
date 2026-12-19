import type { AuthConfig, AuthUser } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await fetch(apiUrl('/api/auth/config'), {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Unable to verify authentication service configuration.');
  }
  return res.json();
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch(apiUrl('/api/auth/me'), {
    credentials: 'include',
  });
  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw new Error('Failed to check active session.');
  }
  const data = await res.json();
  return data.authenticated ? data.user : null;
}

export function getGoogleAuthUrl(): string {
  // Redirects through the backend OAuth2 endpoint which sets CSRF state cookie
  // and requests Google's account chooser (`prompt=select_account`).
  return apiUrl('/api/auth/google');
}

export async function logoutSession(activeHold?: {
  hospitalId: string;
  bedId: string;
}): Promise<void> {
  const res = await fetch(apiUrl('/api/auth/logout'), {
    method: 'POST',
    credentials: 'include',
    headers: activeHold ? { 'Content-Type': 'application/json' } : undefined,
    body: activeHold ? JSON.stringify(activeHold) : undefined,
  });

  if (!res.ok) {
    throw new Error('Failed to sign out cleanly. Please try again.');
  }
}

export function mapAuthErrorCode(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case 'cancelled':
      return 'Google sign-in was cancelled. Select an account whenever you are ready.';
    case 'oauth_not_configured':
      return 'Google OAuth credentials are not configured yet on the server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to backend/.env to enable sign-in.';
    case 'invalid_state':
      return 'Your sign-in session expired or could not be verified. Please try again.';
    case 'verification_failed':
    case 'missing_id_token':
    case 'missing_code':
      return 'Google authentication could not be completed. Please try again.';
    default:
      return 'Unable to sign in with Google right now. Please try again.';
  }
}
