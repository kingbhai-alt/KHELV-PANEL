/**
 * KHELV PENEL / JUJUTSU LICENSE CLIENT SERVICE
 * Pure server-side verification, strict 1-Hardware-Device-ID binding (`deviceId` + `hardwareSig`),
 * 1-second/heartbeat expiration enforcement, and memory-only Bearer session tokens.
 * Zero signing secrets or admin bypass keys exist in client code.
 */

import { getDeviceFingerprint } from '../utils/deviceFingerprint';

export interface LicenseSession {
  key: string;
  keyId: string;
  tier: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN' | 'USER';
  duration: string;
  expiresAt: number; // Unix timestamp ms
  formattedExpiry: string;
  deviceId: string;
  hardwareSig?: string;
  deviceLabel: string;
  activatedAt: number;
  isAdmin: boolean;
  authToken?: string;
}

let inMemoryAuthToken: string | null = null;

export function getMemoryAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setMemoryAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export interface VerificationResponse {
  valid: boolean;
  error?: 'KEY_INVALID' | 'KEY_EXPIRED' | 'DEVICE_LOCKED' | 'RATE_LIMITED' | 'NETWORK_ERROR';
  message: string;
  session?: LicenseSession;
}

export function normalizeLicenseKey(keyString: string): string {
  return keyString
    .trim()
    .toUpperCase()
    .replace(/^(?:KHELV[\s_-]*GAME[\s_-]*PENEL[\s_-]*|KHELV[\s_-]*PENEL[\s_-]*|KHELV[\s_-]*)+/i, '')
    .trim();
}

/**
 * Returns null so license verification is strictly enforced every time the app is opened.
 */
export function getSavedSession(): LicenseSession | null {
  return null;
}

/**
 * Session stays strictly in React memory; never persisted across browser restarts.
 */
export function saveSession(session: LicenseSession): void {
  if (session.authToken) {
    setMemoryAuthToken(session.authToken);
  }
}

/**
 * Clears current in-memory session & token immediately.
 */
export function clearSession(): void {
  inMemoryAuthToken = null;
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('jujutsu_active_license_session');
    localStorage.removeItem('jujutsu_license_session');
    sessionStorage.removeItem('jujutsu_active_license_session');
  } catch {
    // Ignore storage cleanup errors
  }
}

/**
 * Verifies a key strictly against the backend license verification authority
 * using both hardware Device ID and hardware GPU/Canvas signature (`hardwareSig`).
 */
export async function verifyLicenseKey(keyToVerify: string): Promise<VerificationResponse> {
  const cleanKey = keyToVerify.trim();
  if (!cleanKey) {
    return {
      valid: false,
      error: 'KEY_INVALID',
      message: 'Please enter a valid encrypted license key.',
    };
  }

  const hw = await getDeviceFingerprint();

  try {
    const res = await fetch('/api/license/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        licenseKey: cleanKey,
        deviceFingerprint: hw.deviceId,
        hardwareSig: hw.hardwareSig,
        deviceLabel: hw.deviceLabel,
        platform: hw.platform,
        browser: hw.browser,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        valid: false,
        error: 'NETWORK_ERROR',
        message: 'Security authority unavailable. Please check server connection.',
      };
    }

    const data = await res.json();

    if (res.ok && data.valid && data.session) {
      const session: LicenseSession = {
        ...data.session,
        hardwareSig: data.session.hardwareSig || hw.hardwareSig,
      };
      saveSession(session);
      return {
        valid: true,
        message: data.message || 'Key verified and permanently bound to this hardware device!',
        session,
      };
    }

    return {
      valid: false,
      error: data.error || (res.status === 403 ? 'KEY_INVALID' : 'NETWORK_ERROR'),
      message: data.message || 'Verification rejected by security authority.',
    };
  } catch {
    return {
      valid: false,
      error: 'NETWORK_ERROR',
      message: 'Unable to reach hardware license verification server.',
    };
  }
}

/**
 * Checks session validity & hardware lock with server heartbeat.
 */
export async function checkSessionHeartbeat(session: LicenseSession): Promise<{
  active: boolean;
  reason?: string;
}> {
  if (session.expiresAt && Date.now() >= session.expiresAt) {
    clearSession();
    return {
      active: false,
      reason: 'KEY_EXPIRED',
    };
  }

  try {
    const hw = await getDeviceFingerprint();
    if (session.deviceId && hw.deviceId !== session.deviceId) {
      clearSession();
      return {
        active: false,
        reason: 'DEVICE_MISMATCH',
      };
    }
    if (session.hardwareSig && hw.hardwareSig !== session.hardwareSig) {
      clearSession();
      return {
        active: false,
        reason: 'DEVICE_MISMATCH',
      };
    }

    const token = session.authToken || getMemoryAuthToken();
    const res = await fetch('/api/license/check-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        keyId: session.keyId,
        licenseKey: session.key,
        deviceId: hw.deviceId,
        hardwareSig: hw.hardwareSig,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return { active: Date.now() < session.expiresAt };
    }

    const data = await res.json();
    if (!data.active) {
      clearSession();
      return {
        active: false,
        reason: data.reason || 'REVOKED_OR_EXPIRED',
      };
    }
    return { active: true };
  } catch {
    return { active: Date.now() < session.expiresAt };
  }
}

/**
 * Admin-only API call to mint a hardware-bound license key on the server.
 */
export async function generateHardwareBoundKey(params: {
  targetDeviceId: string;
  duration: '5M' | '1H' | '1D' | '7D' | '30D' | 'LIFETIME';
  tier: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN';
}): Promise<{
  success: boolean;
  key?: string;
  keyId?: string;
  formattedExpiry?: string;
  targetDeviceId?: string;
  error?: string;
}> {
  const token = getMemoryAuthToken();
  if (!token) {
    return { success: false, error: 'Admin session token required.' };
  }

  try {
    const res = await fetch('/api/license/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        targetDeviceId: params.targetDeviceId.trim().toUpperCase(),
        duration: params.duration,
        tier: params.tier,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'Failed to generate hardware-bound key.' };
    }
    return {
      success: true,
      key: data.key,
      keyId: data.keyId,
      formattedExpiry: data.formattedExpiry,
      targetDeviceId: data.targetDeviceId,
    };
  } catch {
    return { success: false, error: 'Network error while generating license key.' };
  }
}

/**
 * Format remaining time in a readable string.
 */
export function formatRemainingTime(expiresAt: number): string {
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'EXPIRED';

  const seconds = Math.floor((diff / 1000) % 60);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days > 365) return 'LIFETIME (VIP)';
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}
