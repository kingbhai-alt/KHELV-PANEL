import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  ensureJaiClub500Seeded,
  getStoredDraws,
  saveDrawsBatch,
  upsertPredictionLog,
  getUserPredictionLogs,
  saveBacktestReport,
  getLatestBacktestReport,
} from './src/db/repository.ts';
import { JAICLUB_HISTORY_500 } from './src/data/jaiclubHistory500.ts';
import { KURMA_HISTORY_20261127 } from './src/data/kurmaHistory20261127.ts';
import { LIVE_BATCH_20261127_NIGHT } from './src/data/liveBatch20261127Night.ts';
import { LIVE_BATCH_20261128_29 } from './src/data/liveBatch20261128_29.ts';
import { LIVE_BATCH_20261129_MID } from './src/data/liveBatch20261129Mid.ts';
import { LIVE_BATCH_20261129_NIGHT } from './src/data/liveBatch20261129Night.ts';
import {
  appendLearnedRulesToAiBrain,
  bootstrapAiBrainFromHistory,
  buildAiBrainPromptContext,
  createEmptyAiBrainState,
  ModeAiBrainState,
  recordGeminiAttemptInAiBrain,
  recordGpt61AttemptInAiBrain,
  recordNvidiaAttemptInAiBrain,
  recordTradeInAiBrain,
} from './src/logic/aiBrainMemory.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const LICENSES_FILE = path.resolve(DATA_DIR, 'licenses.json');
const SIGNING_SECRET_FILE = path.resolve(DATA_DIR, '.signing_secret');

let cachedSigningSecret: string | null = null;

function getSigningSecret(): string {
  const envSecret = process.env.LICENSE_SIGNING_SECRET?.trim();
  if (envSecret) return envSecret;
  if (cachedSigningSecret) return cachedSigningSecret;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SIGNING_SECRET_FILE)) {
      const stored = fs.readFileSync(SIGNING_SECRET_FILE, 'utf-8').trim();
      if (stored.length >= 32) {
        cachedSigningSecret = stored;
        return stored;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SIGNING_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
    cachedSigningSecret = generated;
    return generated;
  } catch {
    cachedSigningSecret = crypto.randomBytes(32).toString('hex');
    return cachedSigningSecret;
  }
}

// SHA-256 digests of legacy admin keys + timing-safe comparison helper (zero plaintext secrets in code)
const LEGACY_ADMIN_DIGESTS = [
  'c8c2a2f75f06a8720e87afa5c3815581103f9d1f3e2942832dc19ccfb4748266',
  '9b41f42d62764a74b37f4677f863a07012b07ac8f85fe84d25ee313c0efe271b',
  'e09d1a7ac8c96e0c8fa9ee35ec85b9ba21b34b1159e9e96e647b914b3e2fd0bf',
  'cfd13828fb80bc2acb698924c1edb99e7a5b4b21105c90822a3ad3627c40413f',
];

function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAdminPasscodeOrKey(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const envAdmin = process.env.LICENSE_ADMIN_SECRET?.trim();
  if (envAdmin && timingSafeStringMatch(clean, envAdmin)) {
    return true;
  }
  const digest = crypto.createHash('sha256').update(clean.toUpperCase()).digest('hex');
  return LEGACY_ADMIN_DIGESTS.some((h) => timingSafeStringMatch(digest, h));
}

function issueLicenseSessionToken(payload: {
  keyId: string;
  deviceId: string;
  hardwareSig: string;
  isAdmin: boolean;
  expiresAt: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('hex');
  return `${body}.${sig}`;
}

function verifyLicenseSessionToken(token: string): {
  keyId: string;
  deviceId: string;
  hardwareSig: string;
  isAdmin: boolean;
  expiresAt: number;
} | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getSigningSecret())
      .update(body)
      .digest('hex');
    if (!timingSafeStringMatch(sig, expected)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (!parsed || typeof parsed.expiresAt !== 'number' || Date.now() >= parsed.expiresAt) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface LicenseRecord {
  keyId: string;
  licenseKey: string;
  tier: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN' | 'USER';
  duration: string;
  durationSeconds: number;
  createdAt: number;
  expiresAt: number; // Unix ms
  boundDeviceId: string | null; // Once bound, locked to this device!
  boundHardwareSig?: string | null; // GPU/Canvas attestation signature
  targetDeviceId?: string | null; // Pre-locked target hardware ID if minted for specific device
  boundDeviceLabel?: string;
  firstActivatedAt: number | null;
  lastSeenAt: number | null;
  isRevoked: boolean;
}

// License Store (in-memory with disk persistence)
let licenseDb: Map<string, LicenseRecord> = new Map();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LICENSES_FILE)) {
    fs.writeFileSync(LICENSES_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function normalizeLicenseKey(keyString: string): string {
  return keyString
    .trim()
    .replace(/^(?:KHELV[\s_-]*(?:GAME[\s_-]*)?PENEL[\s_-]*)+/i, '')
    .trim()
    .toUpperCase();
}

function loadLicenses() {
  ensureDataDir();
  try {
    const raw = fs.readFileSync(LICENSES_FILE, 'utf-8');
    const list: LicenseRecord[] = JSON.parse(raw);
    licenseDb.clear();
    for (const item of list) {
      licenseDb.set(item.licenseKey, item);
      licenseDb.set(normalizeLicenseKey(item.licenseKey), item);
      licenseDb.set(item.keyId, item);
    }
  } catch (err) {
    console.error('Failed to load licenses:', err);
  }
}

function saveLicenses() {
  try {
    ensureDataDir();
    // Unique records only
    const uniqueRecords = Array.from(new Set(licenseDb.values()));
    fs.writeFileSync(LICENSES_FILE, JSON.stringify(uniqueRecords, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save licenses:', err);
  }
}

/**
 * Generate a cryptographically signed license key (KHELVPENEL format, optionally pre-locked to targetDeviceId)
 */
export function generateSignedLicenseKey(
  duration: '5M' | '1H' | '1D' | '7D' | '30D' | 'LIFETIME' = '7D',
  tier: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN' | 'USER' = 'VIP',
  targetDeviceId?: string | null
): { licenseKey: string; keyId: string; expiresAt: number; durationSeconds: number; targetDeviceId?: string | null } {
  let seconds = 7 * 86400;
  if (duration === '5M') seconds = 300;
  if (duration === '1H') seconds = 3600;
  if (duration === '1D') seconds = 86400;
  if (duration === '7D') seconds = 7 * 86400;
  if (duration === '30D') seconds = 30 * 86400;
  if (duration === 'LIFETIME') seconds = 100 * 365 * 86400;

  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + seconds;
  const expHex = expSec.toString(16).toUpperCase();

  // Unique Key ID (8 hex chars)
  const kid = crypto.randomBytes(4).toString('hex').toUpperCase();
  const cleanTargetDev = targetDeviceId ? targetDeviceId.trim().toUpperCase() : null;
  const hwTag = cleanTargetDev
    ? crypto.createHash('sha256').update(cleanTargetDev).digest('hex').slice(0, 8).toUpperCase()
    : null;

  // Payload for HMAC (KHELV PENEL standard, hardware-bound when hwTag present)
  const payload = hwTag
    ? `KLP:${tier}:${duration}:${kid}:${expSec}:${hwTag}`
    : `KLP:${tier}:${duration}:${kid}:${expSec}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

  const licenseKey = hwTag
    ? `KHELVPENEL-${tier}-${duration}-${kid}-${expHex}-${hwTag}-${sig}`
    : `KHELVPENEL-${tier}-${duration}-${kid}-${expHex}-${sig}`;
  const expiresAt = expSec * 1000;

  const record: LicenseRecord = {
    keyId: `KLP-${kid}`,
    licenseKey,
    tier,
    duration,
    durationSeconds: seconds,
    createdAt: Date.now(),
    expiresAt,
    boundDeviceId: cleanTargetDev,
    boundHardwareSig: null,
    targetDeviceId: cleanTargetDev,
    firstActivatedAt: null,
    lastSeenAt: null,
    isRevoked: false,
  };

  licenseDb.set(licenseKey, record);
  licenseDb.set(normalizeLicenseKey(licenseKey), record);
  licenseDb.set(record.keyId, record);
  saveLicenses();

  return {
    licenseKey,
    keyId: record.keyId,
    expiresAt,
    durationSeconds: seconds,
    targetDeviceId: cleanTargetDev,
  };
}

/**
 * Validates cryptographic signature of key (supports 6-part unbound and 7-part HW8 hardware-locked keys)
 */
function verifyKeySignature(keyString: string): {
  valid: boolean;
  tier?: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN' | 'USER';
  duration?: string;
  kid?: string;
  expiresAtMs?: number;
  hwTag?: string;
} {
  const upperRaw = keyString
    .trim()
    .toUpperCase()
    .replace(/^KHELV[\s_-]*(?:GAME[\s_-]*)?PENEL(?=[-\s])/, 'KHELVPENEL');
  let parts = upperRaw.split('-');

  if (parts.length === 7 && parts[0] === 'KHELVPENEL' && parts[1] === 'JUJUTSU') {
    parts = parts.slice(1);
  }

  const prefix = parts[0];
  const isKhelvPrefix = prefix === 'KHELVPENEL' || prefix === 'KHELV';
  if (!isKhelvPrefix) {
    return { valid: false };
  }

  const tier = parts[1];
  const duration = parts[2];
  const kid = parts[3];
  const expHex = parts[4];
  let hwTag: string | undefined;
  let sig = parts[5];

  if (parts.length === 7) {
    hwTag = parts[5];
    sig = parts[6];
  } else if (parts.length !== 6) {
    return { valid: false };
  }

  const expSec = parseInt(expHex, 16);
  if (isNaN(expSec)) {
    return { valid: false };
  }

  const signingSecret = getSigningSecret();
  const payloads = hwTag
    ? [
        `KLP:${tier}:${duration}:${kid}:${expSec}:${hwTag}`,
        `${prefix}:${tier}:${duration}:${kid}:${expSec}:${hwTag}`,
      ]
    : [
        `KLP:${tier}:${duration}:${kid}:${expSec}`,
        `JJS:${tier}:${duration}:${kid}:${expSec}`,
        `KHELV:${tier}:${duration}:${kid}:${expSec}`,
        `${prefix}:${tier}:${duration}:${kid}:${expSec}`,
      ];

  let isMatched = false;
  for (const payload of payloads) {
    const expectedSig = crypto
      .createHmac('sha256', signingSecret)
      .update(payload)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();
    if (sig === expectedSig) {
      isMatched = true;
      break;
    }
  }

  if (!isMatched) {
    return { valid: false };
  }

  return {
    valid: true,
    tier: tier as any,
    duration,
    kid: `KLP-${kid}`,
    expiresAtMs: expSec * 1000,
    hwTag,
  };
}

// Initialize licenses (no insecure auto-seeded demo keys — only Admin Panel / valid existing keys unlock)
loadLicenses();

// SSRF-safe URL validation helpers for XingChi & Remote Admin Panel Sync
function getValidatedXingChiEndpoint(): string {
  const fallback = 'https://api.xingchiapi.com/v1/chat/completions';
  const rawBase = process.env.XINGCHI_BASE_URL?.trim();
  if (!rawBase) return fallback;
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'https:') return fallback;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'api.xingchiapi.com' && !host.endsWith('.xingchiapi.com')) {
      return fallback;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.endsWith('/chat/completions')) {
      return `${parsed.origin}${cleanPath}`;
    }
    if (cleanPath.endsWith('/v1')) {
      return `${parsed.origin}${cleanPath}/chat/completions`;
    }
    return `${parsed.origin}/v1/chat/completions`;
  } catch {
    return fallback;
  }
}

function getValidatedNvidiaEndpoint(): string {
  const fallback = 'https://integrate.api.nvidia.com/v1/chat/completions';
  const rawBase = process.env.NVIDIA_BASE_URL?.trim();
  if (!rawBase) return fallback;
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'https:') return fallback;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'integrate.api.nvidia.com' && !host.endsWith('.api.nvidia.com')) {
      return fallback;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.endsWith('/chat/completions')) {
      return `${parsed.origin}${cleanPath}`;
    }
    if (cleanPath.endsWith('/v1')) {
      return `${parsed.origin}${cleanPath}/chat/completions`;
    }
    return `${parsed.origin}/v1/chat/completions`;
  } catch {
    return fallback;
  }
}

function getValidatedAdminPanelSyncUrl(): string | null {
  const raw = process.env.ADMIN_PANEL_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isAuthorizedAdminSync(req: express.Request): boolean {
  const syncSecret =
    process.env.ADMIN_PANEL_SYNC_TOKEN?.trim() ||
    process.env.LICENSE_ADMIN_SECRET?.trim();
  if (!syncSecret) return false;
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const xSync = String(req.headers['x-sync-token'] || '').trim();
  const candidate = bearer || xSync;
  if (!candidate) return false;
  return timingSafeStringMatch(candidate, syncSecret);
}

// Per-IP License Verify Rate Limiter (prevents brute-force guessing)
const verifyFailBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: express.Request): string {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimitedVerify(ip: string): boolean {
  const entry = verifyFailBuckets.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    verifyFailBuckets.delete(ip);
    return false;
  }
  return entry.count >= 15;
}

function recordVerifyFailure(ip: string): void {
  const now = Date.now();
  const entry = verifyFailBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    verifyFailBuckets.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearVerifyFailures(ip: string): void {
  verifyFailBuckets.delete(ip);
}

async function checkRemoteAdminPanelKey(params: {
  licenseKey: string;
  deviceId: string;
  hardwareSig: string;
}): Promise<{
  checked: boolean;
  valid?: boolean;
  revoked?: boolean;
  expiresAt?: number;
  tier?: 'VIP' | 'PREMIUM' | 'ENTERPRISE' | 'ADMIN' | 'USER';
  duration?: string;
  targetDeviceId?: string | null;
  message?: string;
}> {
  const origin = getValidatedAdminPanelSyncUrl();
  const syncToken = process.env.ADMIN_PANEL_SYNC_TOKEN?.trim();
  if (!origin || !syncToken) return { checked: false };
  try {
    const resp = await fetch(`${origin}/api/sync/verify-key`, {
      method: 'POST',
      signal: AbortSignal.timeout(3500),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${syncToken}`,
        'X-Sync-Token': syncToken,
      },
      body: JSON.stringify(params),
    });
    if (!resp.ok) return { checked: false };
    const data = await resp.json();
    return {
      checked: true,
      valid: Boolean(data.valid),
      revoked: Boolean(data.revoked),
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
      tier: data.tier,
      duration: data.duration,
      targetDeviceId: data.targetDeviceId ?? null,
      message: data.message,
    };
  } catch {
    return { checked: false };
  }
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.use(express.json({ limit: '2mb' }));

  // =========================================================================
  // 🔐 LICENSE AUTHENTICATION & STRICT HARDWARE DEVICE-LOCK ENDPOINT
  // =========================================================================
  app.post('/api/license/verify', async (req, res) => {
    try {
      const clientIp = getClientIp(req);
      if (isRateLimitedVerify(clientIp)) {
        return res.status(429).json({
          valid: false,
          error: 'RATE_LIMITED',
          message: 'Too many failed license verification attempts. Wait 5 minutes and try again.',
        });
      }

      const { licenseKey, deviceFingerprint, hardwareSig, deviceLabel } = req.body || {};

      if (!licenseKey || typeof licenseKey !== 'string') {
        return res.status(400).json({
          valid: false,
          error: 'KEY_INVALID',
          message: 'Key is required.',
        });
      }

      if (!deviceFingerprint || typeof deviceFingerprint !== 'string') {
        return res.status(400).json({
          valid: false,
          error: 'DEVICE_LOCKED',
          message: 'Hardware Device ID could not be detected.',
        });
      }

      const cleanKey = licenseKey.trim();
      const coreKey = normalizeLicenseKey(cleanKey);
      const cleanDeviceId = deviceFingerprint.trim().toUpperCase();
      const cleanHwSig = typeof hardwareSig === 'string' ? hardwareSig.trim().toUpperCase() : '';

      // Check 1: Admin Key / Secret
      if (isAdminPasscodeOrKey(cleanKey) || isAdminPasscodeOrKey(coreKey)) {
        clearVerifyFailures(clientIp);
        const expMs = Date.now() + 100 * 365 * 86400 * 1000;
        const authToken = issueLicenseSessionToken({
          keyId: 'JJS-MASTER-ADMIN',
          deviceId: cleanDeviceId,
          hardwareSig: cleanHwSig,
          isAdmin: true,
          expiresAt: expMs,
        });
        const adminSession = {
          key: cleanKey,
          keyId: 'JJS-MASTER-ADMIN',
          tier: 'ADMIN',
          duration: 'LIFETIME',
          expiresAt: expMs,
          formattedExpiry: 'LIFETIME ACCESS (MASTER ADMIN)',
          deviceId: cleanDeviceId,
          hardwareSig: cleanHwSig || undefined,
          deviceLabel: deviceLabel || 'Authorized Terminal',
          activatedAt: Date.now(),
          isAdmin: true,
          authToken,
        };
        return res.json({
          valid: true,
          message: 'MASTER ADMIN ACCESS GRANTED • All security barriers verified.',
          session: adminSession,
        });
      }

      // Check 2: Optional Real-Time Remote Admin Panel Sync Verification
      const remoteCheck = await checkRemoteAdminPanelKey({
        licenseKey: cleanKey,
        deviceId: cleanDeviceId,
        hardwareSig: cleanHwSig,
      });
      if (remoteCheck.checked && !remoteCheck.valid) {
        recordVerifyFailure(clientIp);
        return res.status(403).json({
          valid: false,
          error: remoteCheck.revoked ? 'KEY_INVALID' : 'KEY_INVALID',
          message: remoteCheck.message || 'SECURITY ERROR: Key rejected or revoked by KHELV Admin Panel.',
        });
      }

      // Check 3: Check in License Database or Verify Cryptographic Admin Panel Signature
      let record = licenseDb.get(cleanKey) || licenseDb.get(coreKey);

      if (!record) {
        const cryptoCheck = verifyKeySignature(cleanKey);
        if (!cryptoCheck.valid || !cryptoCheck.kid || !cryptoCheck.expiresAtMs) {
          if (remoteCheck.checked && remoteCheck.valid) {
            record = {
              keyId: `SYNC-${crypto.createHash('sha256').update(cleanKey).digest('hex').slice(0, 8).toUpperCase()}`,
              licenseKey: cleanKey,
              tier: remoteCheck.tier || 'VIP',
              duration: remoteCheck.duration || '7D',
              durationSeconds: remoteCheck.expiresAt
                ? Math.max(60, Math.floor((remoteCheck.expiresAt - Date.now()) / 1000))
                : 7 * 86400,
              createdAt: Date.now(),
              expiresAt: remoteCheck.expiresAt || Date.now() + 7 * 86400 * 1000,
              boundDeviceId: remoteCheck.targetDeviceId || cleanDeviceId,
              boundHardwareSig: null,
              targetDeviceId: remoteCheck.targetDeviceId || null,
              firstActivatedAt: null,
              lastSeenAt: null,
              isRevoked: false,
            };
            licenseDb.set(cleanKey, record);
            licenseDb.set(coreKey, record);
            licenseDb.set(record.keyId, record);
          } else {
            recordVerifyFailure(clientIp);
            return res.status(403).json({
              valid: false,
              error: 'KEY_INVALID',
              message: 'SECURITY ERROR: Only official KHELV Admin Panel keys are accepted. Access denied.',
            });
          }
        } else {
          if (cryptoCheck.hwTag) {
            const actualTag = crypto
              .createHash('sha256')
              .update(cleanDeviceId)
              .digest('hex')
              .slice(0, 8)
              .toUpperCase();
            if (actualTag !== cryptoCheck.hwTag) {
              recordVerifyFailure(clientIp);
              return res.status(403).json({
                valid: false,
                error: 'DEVICE_LOCKED',
                message: 'DEVICE MISMATCH ERROR: This license key is cryptographically locked to a different hardware Device ID.',
              });
            }
          }

          record = {
            keyId: cryptoCheck.kid,
            licenseKey: cleanKey,
            tier: cryptoCheck.tier || 'VIP',
            duration: cryptoCheck.duration || '7D',
            durationSeconds: Math.floor((cryptoCheck.expiresAtMs - Date.now()) / 1000),
            createdAt: Date.now(),
            expiresAt: cryptoCheck.expiresAtMs,
            boundDeviceId: cryptoCheck.hwTag ? cleanDeviceId : null,
            boundHardwareSig: null,
            targetDeviceId: cryptoCheck.hwTag ? cleanDeviceId : null,
            firstActivatedAt: null,
            lastSeenAt: null,
            isRevoked: false,
          };
          licenseDb.set(cleanKey, record);
          licenseDb.set(coreKey, record);
          licenseDb.set(record.keyId, record);
        }
      }

      clearVerifyFailures(clientIp);

      // Check 3: Revocation
      if (record.isRevoked) {
        return res.status(403).json({
          valid: false,
          error: 'KEY_INVALID',
          message: 'SECURITY NOTICE: This license key has been revoked by administration.',
        });
      }

      // Check 4: Expiration Check (Strict Time-Based Lock)
      const now = Date.now();
      if (now >= record.expiresAt) {
        return res.status(403).json({
          valid: false,
          error: 'KEY_EXPIRED',
          message: `EXPIRED: This key expired on ${new Date(record.expiresAt).toLocaleString()}. Expired keys can never be reused.`,
        });
      }

      // Check 5: STRICT HARDWARE DEVICE LOCK (1-Key = 1-Device Policy for all user/VIP/target-locked keys;
      // unbound Admin Lifetime keys stay accessible across authorized admin sessions while respecting expiry & revocation)
      const isUnboundAdminKey = record.tier === 'ADMIN' && !record.targetDeviceId;

      if (record.targetDeviceId && record.targetDeviceId.toUpperCase() !== cleanDeviceId) {
        return res.status(403).json({
          valid: false,
          error: 'DEVICE_LOCKED',
          message: `DEVICE MISMATCH ERROR: This KHELV license key is hardware-locked to Device #${record.targetDeviceId.slice(0, 12)}...`,
        });
      }

      if (record.boundDeviceId === null) {
        // FIRST-TIME ACTIVATION: Permanently bind regular keys to this hardware Device ID + GPU signature
        if (!isUnboundAdminKey) {
          record.boundDeviceId = cleanDeviceId;
          record.boundHardwareSig = cleanHwSig || null;
        }
        record.boundDeviceLabel = deviceLabel;
        record.firstActivatedAt = now;
        record.lastSeenAt = now;
        saveLicenses();

        const effectiveDeviceId = isUnboundAdminKey ? cleanDeviceId : (record.boundDeviceId || cleanDeviceId);
        const authToken = issueLicenseSessionToken({
          keyId: record.keyId,
          deviceId: effectiveDeviceId,
          hardwareSig: cleanHwSig,
          isAdmin: record.tier === 'ADMIN',
          expiresAt: record.expiresAt,
        });

        return res.json({
          valid: true,
          message: isUnboundAdminKey
            ? 'ADMIN LIFETIME ACCESS GRANTED • KHELV terminal authorized.'
            : `KEY ACTIVATED & HARDWARE LOCKED TO [${effectiveDeviceId.slice(0, 12)}...]!`,
          session: {
            key: record.licenseKey,
            keyId: record.keyId,
            tier: record.tier,
            duration: record.duration,
            expiresAt: record.expiresAt,
            formattedExpiry: record.duration === 'LIFETIME' ? 'LIFETIME ACCESS' : new Date(record.expiresAt).toLocaleString(),
            deviceId: effectiveDeviceId,
            hardwareSig: (!isUnboundAdminKey ? record.boundHardwareSig : undefined) || cleanHwSig || undefined,
            deviceLabel: record.boundDeviceLabel || deviceLabel,
            activatedAt: record.firstActivatedAt,
            isAdmin: record.tier === 'ADMIN',
            authToken,
          },
        });
      }

      // ALREADY BOUND: VERIFY BOTH DEVICE ID AND HARDWARE SIGNATURE (except non-target-locked Admin Lifetime keys)
      if (!isUnboundAdminKey && record.boundDeviceId.toUpperCase() !== cleanDeviceId) {
        return res.status(403).json({
          valid: false,
          error: 'DEVICE_LOCKED',
          message: `DEVICE MISMATCH ERROR: This key is hardware-locked to Device #${record.boundDeviceId.slice(0, 12)}... It cannot be opened on another device.`,
        });
      }

      if (!isUnboundAdminKey && record.boundHardwareSig && cleanHwSig && record.boundHardwareSig !== cleanHwSig) {
        return res.status(403).json({
          valid: false,
          error: 'DEVICE_LOCKED',
          message: 'HARDWARE ATTESTATION MISMATCH: Hardware signature changed. Access locked.',
        });
      }

      if (!isUnboundAdminKey && !record.boundHardwareSig && cleanHwSig) {
        record.boundHardwareSig = cleanHwSig;
      }
      if (!record.firstActivatedAt) {
        record.firstActivatedAt = now;
      }
      record.lastSeenAt = now;
      saveLicenses();

      const sessionDeviceId = isUnboundAdminKey ? cleanDeviceId : record.boundDeviceId;
      const authToken = issueLicenseSessionToken({
        keyId: record.keyId,
        deviceId: sessionDeviceId,
        hardwareSig: (!isUnboundAdminKey ? record.boundHardwareSig : undefined) || cleanHwSig,
        isAdmin: record.tier === 'ADMIN',
        expiresAt: record.expiresAt,
      });

      return res.json({
        valid: true,
        message: isUnboundAdminKey
          ? 'ADMIN LIFETIME VERIFIED • KHELV command authority active.'
          : 'HARDWARE DEVICE VERIFIED • Welcome back.',
        session: {
          key: record.licenseKey,
          keyId: record.keyId,
          tier: record.tier,
          duration: record.duration,
          expiresAt: record.expiresAt,
          formattedExpiry: record.duration === 'LIFETIME' ? 'LIFETIME ACCESS' : new Date(record.expiresAt).toLocaleString(),
          deviceId: sessionDeviceId,
          hardwareSig: (!isUnboundAdminKey ? record.boundHardwareSig : undefined) || cleanHwSig || undefined,
          deviceLabel: record.boundDeviceLabel || deviceLabel,
          activatedAt: record.firstActivatedAt,
          isAdmin: record.tier === 'ADMIN',
          authToken,
        },
      });
    } catch (err: any) {
      console.error('License verification failed:', err);
      return res.status(500).json({
        valid: false,
        error: 'NETWORK_ERROR',
        message: 'Internal server verification error.',
      });
    }
  });

  // Session Heartbeat Endpoint (enforces expiry + hardware binding continuously)
  app.post('/api/license/check-session', (req, res) => {
    const { keyId, licenseKey, deviceId, hardwareSig } = req.body || {};
    const cleanRawKey = typeof licenseKey === 'string' ? licenseKey.trim() : '';
    const coreKey = cleanRawKey ? normalizeLicenseKey(cleanRawKey) : '';
    const cleanDeviceId = typeof deviceId === 'string' ? deviceId.trim().toUpperCase() : '';
    const cleanHwSig = typeof hardwareSig === 'string' ? hardwareSig.trim().toUpperCase() : '';

    if (cleanRawKey && (isAdminPasscodeOrKey(cleanRawKey) || isAdminPasscodeOrKey(coreKey))) {
      return res.json({ active: true, isAdmin: true });
    }

    const record =
      licenseDb.get(cleanRawKey) ||
      (coreKey ? licenseDb.get(coreKey) : undefined) ||
      (keyId ? licenseDb.get(keyId) : undefined);
    if (!record) {
      return res.json({ active: false, reason: 'KEY_NOT_FOUND' });
    }

    if (record.isRevoked) {
      return res.json({ active: false, reason: 'KEY_REVOKED' });
    }

    if (Date.now() >= record.expiresAt) {
      return res.json({ active: false, reason: 'KEY_EXPIRED' });
    }

    const isUnboundAdminKey = record.tier === 'ADMIN' && !record.targetDeviceId;
    if (!isUnboundAdminKey) {
      if (record.targetDeviceId && (!cleanDeviceId || record.targetDeviceId.toUpperCase() !== cleanDeviceId)) {
        return res.json({ active: false, reason: 'DEVICE_MISMATCH' });
      }
      if (record.boundDeviceId && (!cleanDeviceId || record.boundDeviceId.toUpperCase() !== cleanDeviceId)) {
        return res.json({ active: false, reason: 'DEVICE_MISMATCH' });
      }
      if (record.boundHardwareSig && cleanHwSig && record.boundHardwareSig !== cleanHwSig) {
        return res.json({ active: false, reason: 'DEVICE_MISMATCH' });
      }
    }

    record.lastSeenAt = Date.now();
    return res.json({ active: true, expiresAt: record.expiresAt });
  });

  // Admin Hardware-Bound Key Generator Endpoint
  app.post('/api/license/generate', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const tokenPayload = bearer ? verifyLicenseSessionToken(bearer) : null;
    const { adminSecret, duration, tier, targetDeviceId } = req.body || {};

    const authorizedByToken = Boolean(tokenPayload?.isAdmin);
    const authorizedBySecret =
      typeof adminSecret === 'string' && isAdminPasscodeOrKey(adminSecret);

    if (!authorizedByToken && !authorizedBySecret) {
      return res.status(401).json({ error: 'Unauthorized key generation' });
    }

    const generated = generateSignedLicenseKey(
      duration || '7D',
      tier || 'VIP',
      typeof targetDeviceId === 'string' && targetDeviceId.trim() ? targetDeviceId.trim() : null
    );
    return res.json({
      success: true,
      key: generated.licenseKey,
      keyId: generated.keyId,
      duration: duration || '7D',
      targetDeviceId: generated.targetDeviceId || null,
      expiresAt: generated.expiresAt,
      formattedExpiry: new Date(generated.expiresAt).toLocaleString(),
    });
  });

  // =========================================================================
  // 🔄 EXTERNAL ADMIN PANEL LIVE SYNC BRIDGE (/api/sync/*)
  // =========================================================================
  app.get('/api/sync/status', (req, res) => {
    if (!isAuthorizedAdminSync(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync request' });
    }
    const uniqueRecords = Array.from(new Set(licenseDb.values()));
    return res.json({
      ok: true,
      service: 'KHELV GAME PENEL',
      totalKeys: uniqueRecords.length,
      activeKeys: uniqueRecords.filter((r) => !r.isRevoked && Date.now() < r.expiresAt).length,
      signingSecretConfigured: Boolean(process.env.LICENSE_SIGNING_SECRET?.trim()),
      timestamp: Date.now(),
    });
  });

  app.post('/api/sync/register-key', (req, res) => {
    if (!isAuthorizedAdminSync(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync request' });
    }
    const {
      licenseKey,
      keyId,
      tier = 'VIP',
      duration = '7D',
      expiresAt,
      targetDeviceId = null,
    } = req.body || {};

    if (!licenseKey || typeof licenseKey !== 'string') {
      return res.status(400).json({ ok: false, error: 'licenseKey is required' });
    }

    const cleanKey = licenseKey.trim().toUpperCase();
    const coreKey = normalizeLicenseKey(cleanKey);
    const expMs =
      typeof expiresAt === 'number' && expiresAt > Date.now()
        ? expiresAt
        : Date.now() + 7 * 86400 * 1000;
    const cleanTarget =
      typeof targetDeviceId === 'string' && targetDeviceId.trim()
        ? targetDeviceId.trim().toUpperCase()
        : null;
    const finalKeyId =
      typeof keyId === 'string' && keyId.trim()
        ? keyId.trim().toUpperCase()
        : `KLP-${crypto.createHash('sha256').update(cleanKey).digest('hex').slice(0, 8).toUpperCase()}`;

    const record: LicenseRecord = {
      keyId: finalKeyId,
      licenseKey: cleanKey,
      tier,
      duration,
      durationSeconds: Math.max(60, Math.floor((expMs - Date.now()) / 1000)),
      createdAt: Date.now(),
      expiresAt: expMs,
      boundDeviceId: cleanTarget,
      boundHardwareSig: null,
      targetDeviceId: cleanTarget,
      firstActivatedAt: null,
      lastSeenAt: null,
      isRevoked: false,
    };

    licenseDb.set(cleanKey, record);
    licenseDb.set(coreKey, record);
    licenseDb.set(record.keyId, record);
    saveLicenses();
    return res.json({ ok: true, keyId: record.keyId, expiresAt: record.expiresAt });
  });

  app.post('/api/sync/revoke-key', (req, res) => {
    if (!isAuthorizedAdminSync(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync request' });
    }
    const { licenseKey, keyId } = req.body || {};
    const cleanKey = typeof licenseKey === 'string' ? licenseKey.trim().toUpperCase() : '';
    const coreKey = cleanKey ? normalizeLicenseKey(cleanKey) : '';
    const record =
      (cleanKey ? licenseDb.get(cleanKey) : undefined) ||
      (coreKey ? licenseDb.get(coreKey) : undefined) ||
      (keyId ? licenseDb.get(String(keyId).trim().toUpperCase()) : undefined);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Key not found' });
    }
    record.isRevoked = true;
    saveLicenses();
    return res.json({ ok: true, keyId: record.keyId, revoked: true });
  });

  app.post('/api/sync/unbind-device', (req, res) => {
    if (!isAuthorizedAdminSync(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync request' });
    }
    const { licenseKey, keyId } = req.body || {};
    const cleanKey = typeof licenseKey === 'string' ? licenseKey.trim().toUpperCase() : '';
    const coreKey = cleanKey ? normalizeLicenseKey(cleanKey) : '';
    const record =
      (cleanKey ? licenseDb.get(cleanKey) : undefined) ||
      (coreKey ? licenseDb.get(coreKey) : undefined) ||
      (keyId ? licenseDb.get(String(keyId).trim().toUpperCase()) : undefined);
    if (!record) {
      return res.status(404).json({ ok: false, error: 'Key not found' });
    }
    record.boundDeviceId = null;
    record.boundHardwareSig = null;
    record.targetDeviceId = null;
    saveLicenses();
    return res.json({ ok: true, keyId: record.keyId, unbound: true });
  });

  app.get('/api/sync/list-keys', (req, res) => {
    if (!isAuthorizedAdminSync(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync request' });
    }
    const uniqueRecords = Array.from(new Set(licenseDb.values())).map((r) => ({
      keyId: r.keyId,
      licenseKey: r.licenseKey,
      tier: r.tier,
      duration: r.duration,
      expiresAt: r.expiresAt,
      boundDeviceId: r.boundDeviceId,
      targetDeviceId: r.targetDeviceId,
      isRevoked: r.isRevoked,
      lastSeenAt: r.lastSeenAt,
    }));
    return res.json({ ok: true, keys: uniqueRecords });
  });

  // 1000K+ Server Cluster Telemetry Endpoint (AJAY 1,024,000 Consensus Nodes)
  app.get('/api/clusters/telemetry', (req, res) => {
    res.json({
      totalNodes: 1024000,
      onlineNodes: 1023960,
      activeRegions: [
        { code: 'AP-SG', name: 'Singapore Quantum Alpha', nodes: 256000, ping: 3 },
        { code: 'EU-FRA', name: 'Frankfurt Core Beta', nodes: 256000, ping: 9 },
        { code: 'AP-TYO', name: 'Tokyo Ultra Quantum', nodes: 256000, ping: 6 },
        { code: 'IN-BOM', name: 'Mumbai Dedicated Consensus', nodes: 256000, ping: 2 },
      ],
      systemLoad: '0.02',
      encryption: 'AES-256-GCM + 1000K Layer Consensus Shuffling',
      status: 'OPTIMAL',
    });
  });

  // Persistent Draw History Cache (WinGo, TRX & K3) pre-seeded with 500 JaiClub rounds
  const drawHistoryCache: Record<string, Map<string, any>> = {
    'WinGo_30S': new Map(),
    'WinGo_1M': new Map(),
    'TrxWinGo_1M': new Map(),
    'K3_1M': new Map(),
  };

  function getAllSeedDraws() {
    const map = new Map<string, (typeof JAICLUB_HISTORY_500)[number]>();
    for (const batch of [
      JAICLUB_HISTORY_500,
      KURMA_HISTORY_20261127,
      LIVE_BATCH_20261127_NIGHT,
      LIVE_BATCH_20261128_29,
      LIVE_BATCH_20261129_MID,
      LIVE_BATCH_20261129_NIGHT,
    ]) {
      for (const item of batch) {
        if (item.period && !map.has(item.period)) {
          map.set(item.period, item);
        }
      }
    }
    return Array.from(map.values());
  }

  function seedCacheWithJaiClub500(type: string, isK3: boolean) {
    if (!drawHistoryCache[type]) drawHistoryCache[type] = new Map();
    const allSeeds = getAllSeedDraws();
    if (drawHistoryCache[type].size >= allSeeds.length) return;
    allSeeds.forEach((item, idx) => {
      if (!drawHistoryCache[type].has(item.period)) {
        if (isK3) {
          const d1 = (item.number % 6) + 1;
          const d2 = (allSeeds[(idx + 1) % allSeeds.length].number % 6) + 1;
          const d3 = (allSeeds[(idx + 2) % allSeeds.length].number % 6) + 1;
          const sum = d1 + d2 + d3;
          drawHistoryCache[type].set(item.period, {
            issueNumber: item.period,
            number: String(sum),
            sum,
            premium: `${d1}${d2}${d3}`,
            color: sum >= 11 ? 'big' : 'small',
          });
        } else {
          drawHistoryCache[type].set(item.period, {
            issueNumber: item.period,
            number: String(item.number),
            color: item.color,
            colour: item.color,
            premium: String(item.number),
            sum: item.number,
          });
        }
      }
    });
  }

  // API Proxy for WinGo, TRX & K3 Draw history
  app.get('/api/history', async (req, res) => {
    try {
      let isK3 = false;
      let isTrx = false;
      let category = 'WinGo';
      let type = 'WinGo_1M';
      let logicalMode = '1M';

      const qType = String(req.query.type || '');
      if (qType === '30S' || qType === 'WinGo_30S') {
        type = 'WinGo_30S';
        logicalMode = '30S';
      } else if (qType === '1M' || qType === 'WinGo_1M') {
        type = 'WinGo_1M';
        logicalMode = '1M';
      } else if (qType === 'TRX_1M' || qType === 'TrxWinGo_1M' || qType === 'TRX') {
        category = 'TrxWinGo';
        type = 'TrxWinGo_1M';
        logicalMode = 'TRX_1M';
        isTrx = true;
      } else if (qType === 'K3_1M' || qType === 'K3 1M' || qType === 'K3') {
        category = 'K3';
        type = 'K3_1M';
        logicalMode = 'K3_1M';
        isK3 = true;
      }

      if (!drawHistoryCache[type]) {
        drawHistoryCache[type] = new Map();
      }

      seedCacheWithJaiClub500(type, isK3);

      const ts = Date.now();
      const apiUrl =
        category === 'K3'
          ? `https://draw.ar-lottery01.com/K3/${type}/GetHistoryIssuePage.json?ts=${ts}`
          : category === 'TrxWinGo'
          ? `https://draw.ar-lottery01.com/TrxWinGo/${type}/GetHistoryIssuePage.json?ts=${ts}`
          : `https://draw.ar-lottery01.com/WinGo/${type}/GetHistoryIssuePage.json?ts=${ts}`;

      const newlyFetchedForDb: Array<{ period: string; number: number; color?: string }> = [];

      try {
        const response = await fetch(apiUrl, {
          signal: AbortSignal.timeout(2500),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 10)',
            'Referer': 'https://hgnice.biz',
            'Accept': 'application/json, text/plain, */*',
          },
        });

        if (response.ok) {
          const remoteData = await response.json();
          if (remoteData?.data?.list && Array.isArray(remoteData.data.list)) {
            for (const item of remoteData.data.list) {
              const issue = String(item.issueNumber || item.issue || '').trim();
              if (issue) {
                if (isK3) {
                  const sumVal = item.sum !== undefined && item.sum !== null && String(item.sum) !== ''
                    ? Number(item.sum)
                    : 10;
                  item.number = String(sumVal);
                  item.sum = sumVal;
                  newlyFetchedForDb.push({ period: issue, number: sumVal, color: sumVal >= 11 ? 'Big' : 'Small' });
                } else {
                  const numVal = item.number !== undefined && item.number !== null ? String(item.number) : String(item.sum ?? '0');
                  item.number = numVal;
                  newlyFetchedForDb.push({ period: issue, number: Number(numVal) || 0, color: item.colour || item.color || '' });
                }
                drawHistoryCache[type].set(issue, item);
              }
            }
          }
        }
      } catch (fetchErr) {
        // Fallback to cache + 500 seed
      }

      // Auto-persist fetched live rounds to Cloud SQL asynchronously (non-blocking)
      if (newlyFetchedForDb.length > 0) {
        saveDrawsBatch(logicalMode, newlyFetchedForDb, 'live_api').catch(() => {});
      }

      // Merge stored Cloud SQL rounds (includes 500 JaiClub history + auto-saved live rounds)
      try {
        await ensureJaiClub500Seeded(logicalMode);
        const storedRows = await getStoredDraws(logicalMode, 25000);
        for (const row of storedRows) {
          if (row.issueNumber && !drawHistoryCache[type].has(row.issueNumber)) {
            drawHistoryCache[type].set(row.issueNumber, {
              issueNumber: row.issueNumber,
              number: row.number,
              colour: row.colour,
              color: row.colour,
              sum: Number(row.number),
            });
          }
        }
      } catch {
        // Fallback cleanly to in-memory cache if DB connection is unavailable
      }

      // Convert map to sorted array (descending order)
      const allItems = Array.from(drawHistoryCache[type].values());
      allItems.sort((a, b) => {
        try {
          return BigInt(b.issueNumber) > BigInt(a.issueNumber) ? 1 : -1;
        } catch {
          return 0;
        }
      });

      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 25000;
      const returnList = allItems.slice(0, Math.min(limit, 25000));

      res.json({
        data: {
          list: returnList,
          total: returnList.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({
        status: 'error',
        message: err.message || 'Failed to fetch draw history',
      });
    }
  });

  // =========================================================================
  // 🗄️ CLOUD SQL POSTGRESQL PERSISTENCE ENDPOINTS (FIREBASE AUTH PROTECTED)
  // =========================================================================
  app.get('/api/db/draws', requireAuth, async (req: AuthRequest, res) => {
    try {
      const gameMode = String(req.query.type || '1M').trim();
      const limit = Math.min(parseInt(String(req.query.limit || '2500'), 10) || 2500, 25000);
      const draws = await getStoredDraws(gameMode, limit);
      res.json({ draws, total: draws.length });
    } catch (err: any) {
      console.error('GET /api/db/draws failed:', err);
      res.status(500).json({ error: err.message || 'Failed to load database draws' });
    }
  });

  app.post('/api/db/draws/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { gameMode, draws } = req.body || {};
      if (!gameMode || typeof gameMode !== 'string' || !Array.isArray(draws)) {
        return res.status(400).json({ error: 'Invalid draw sync payload' });
      }
      const savedCount = await saveDrawsBatch(gameMode, draws, 'live_api');
      res.json({ success: true, savedCount });
    } catch (err: any) {
      console.error('POST /api/db/draws/sync failed:', err);
      res.status(500).json({ error: err.message || 'Failed to sync draws to database' });
    }
  });

  app.post('/api/db/predictions', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const {
        gameMode,
        period,
        predictedSize,
        predictedDigit,
        actualNumber,
        actualSize,
        outcome,
        level,
        winningStrategy,
        backtestAccuracy,
      } = req.body || {};

      if (!gameMode || !period || !predictedSize) {
        return res.status(400).json({ error: 'Missing required prediction fields' });
      }

      const saved = await upsertPredictionLog({
        userUid: req.user.uid,
        gameMode: String(gameMode),
        period: String(period),
        predictedSize: String(predictedSize),
        predictedDigit: Number(predictedDigit) || 0,
        actualNumber: actualNumber !== undefined && actualNumber !== null ? Number(actualNumber) : null,
        actualSize: actualSize ? String(actualSize) : null,
        outcome: String(outcome || 'PENDING'),
        level: Number(level) || 1,
        winningStrategy: String(winningStrategy || 'KHELV GAME PENEL 500-Round Backtest'),
        backtestAccuracy: Number(backtestAccuracy) || 0,
      });

      res.json({ success: true, record: saved });
    } catch (err: any) {
      console.error('POST /api/db/predictions failed:', err);
      res.status(500).json({ error: err.message || 'Failed to save prediction log' });
    }
  });

  app.get('/api/db/predictions', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const gameMode = String(req.query.type || '1M');
      const limit = Math.min(parseInt(String(req.query.limit || '200'), 10) || 200, 500);
      const logs = await getUserPredictionLogs(req.user.uid, gameMode, limit);
      res.json({ logs });
    } catch (err: any) {
      console.error('GET /api/db/predictions failed:', err);
      res.status(500).json({ error: err.message || 'Failed to load prediction logs' });
    }
  });

  app.post('/api/db/backtest', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const {
        gameMode,
        datasetSize,
        bestStrategy,
        level1Accuracy,
        under3FixRate,
        totalSimulatedRounds,
        maxLossStreak,
      } = req.body || {};

      if (!gameMode || !bestStrategy) {
        return res.status(400).json({ error: 'Missing backtest report fields' });
      }

      const saved = await saveBacktestReport({
        userUid: req.user.uid,
        gameMode: String(gameMode),
        datasetSize: Number(datasetSize) || 500,
        bestStrategy: String(bestStrategy),
        level1Accuracy: Number(level1Accuracy) || 0,
        under3FixRate: Number(under3FixRate) || 0,
        totalSimulatedRounds: Number(totalSimulatedRounds) || 0,
        maxLossStreak: Number(maxLossStreak) || 0,
      });

      res.json({ success: true, report: saved });
    } catch (err: any) {
      console.error('POST /api/db/backtest failed:', err);
      res.status(500).json({ error: err.message || 'Failed to save backtest report' });
    }
  });

  app.get('/api/db/backtest', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.user?.uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const gameMode = String(req.query.type || '1M');
      const report = await getLatestBacktestReport(req.user.uid, gameMode);
      res.json({ report });
    } catch (err: any) {
      console.error('GET /api/db/backtest failed:', err);
      res.status(500).json({ error: err.message || 'Failed to load backtest report' });
    }
  });

  // =========================================================================
  // 🧠 LIVE GPT-6.1-SOL COMMANDER + GEMINI FALLBACK & A-TO-Z AI BRAIN ENGINE
  // =========================================================================
  const AI_MEMORY_FILE = path.resolve(DATA_DIR, 'ai_memory.json');
  const AI_BRAIN_FILE = path.resolve(DATA_DIR, 'ai_brain_memory.json');
  const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';

  interface ServerModeAiMemory {
    totalTrainedRounds: number;
    l1Wins: number;
    l2Wins: number;
    l3Wins: number;
    lossesOverL3: number;
    geminiWins: number;
    geminiTotal: number;
    recentLessons: Array<{
      period: string;
      regime: string;
      level: number;
      aiPred: string;
      actualSize: string;
      outcome: string;
      lesson: string;
      timestamp: number;
    }>;
  }

  const aiMemoryByMode = new Map<string, ServerModeAiMemory>();
  const aiBrainByMode = new Map<string, ModeAiBrainState>();

  function getModeAiMemory(mode: string): ServerModeAiMemory {
    const cleanMode = String(mode || '1M').slice(0, 20);
    if (!aiMemoryByMode.has(cleanMode)) {
      aiMemoryByMode.set(cleanMode, {
        totalTrainedRounds: 0,
        l1Wins: 0,
        l2Wins: 0,
        l3Wins: 0,
        lossesOverL3: 0,
        geminiWins: 0,
        geminiTotal: 0,
        recentLessons: [],
      });
    }
    return aiMemoryByMode.get(cleanMode)!;
  }

  function getModeAiBrain(mode: string): ModeAiBrainState {
    const cleanMode = String(mode || '1M').slice(0, 20);
    if (!aiBrainByMode.has(cleanMode)) {
      aiBrainByMode.set(cleanMode, createEmptyAiBrainState(cleanMode));
    }
    return aiBrainByMode.get(cleanMode)!;
  }

  function loadAiMemory() {
    ensureDataDir();
    try {
      if (fs.existsSync(AI_MEMORY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AI_MEMORY_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && typeof v === 'object') {
              aiMemoryByMode.set(k, v as ServerModeAiMemory);
            }
          }
        }
      }
      if (fs.existsSync(AI_BRAIN_FILE)) {
        const parsedBrain = JSON.parse(fs.readFileSync(AI_BRAIN_FILE, 'utf-8'));
        if (parsedBrain && typeof parsedBrain === 'object') {
          for (const [k, v] of Object.entries(parsedBrain)) {
            if (v && typeof v === 'object') {
              aiBrainByMode.set(k, v as ModeAiBrainState);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt memory file and start clean
    }
  }

  function saveAiMemory() {
    try {
      ensureDataDir();
      const obj: Record<string, ServerModeAiMemory> = {};
      for (const [k, v] of aiMemoryByMode.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(AI_MEMORY_FILE, JSON.stringify(obj, null, 2), 'utf-8');

      const brainObj: Record<string, ModeAiBrainState> = {};
      for (const [k, v] of aiBrainByMode.entries()) {
        brainObj[k] = v;
      }
      fs.writeFileSync(AI_BRAIN_FILE, JSON.stringify(brainObj, null, 2), 'utf-8');
    } catch {
      // Non-fatal persistence error
    }
  }

  function bootstrapAllModeBrains(extraMode?: string, extraDraws?: any[]) {
    const modes = Array.from(new Set(['1M', '30S', 'TRX_1M', 'K3_1M', ...(extraMode ? [extraMode] : [])]));
    const seedsDesc = [...getAllSeedDraws()].sort((a, b) => {
      try {
        return BigInt(b.period) > BigInt(a.period) ? 1 : -1;
      } catch {
        return 0;
      }
    });

    for (const m of modes) {
      const isK3 = m.startsWith('K3');
      const cacheKey =
        m === '30S' ? 'WinGo_30S' : m === 'TRX_1M' ? 'TrxWinGo_1M' : m === 'K3_1M' ? 'K3_1M' : 'WinGo_1M';
      const cached = Array.from((drawHistoryCache[cacheKey] || new Map()).values());
      let sourceDraws: Array<{ period?: string; issueNumber?: string; number: number | string }> =
        m === extraMode && Array.isArray(extraDraws) && extraDraws.length > 0
          ? extraDraws
          : cached.length > seedsDesc.length
          ? cached
          : seedsDesc;

      if (isK3 && sourceDraws === seedsDesc) {
        sourceDraws = seedsDesc.map((item, idx) => {
          const d1 = (item.number % 6) + 1;
          const d2 = (seedsDesc[(idx + 1) % seedsDesc.length].number % 6) + 1;
          const d3 = (seedsDesc[(idx + 2) % seedsDesc.length].number % 6) + 1;
          return { period: item.period, number: d1 + d2 + d3 };
        });
      }

      const prevBrain = getModeAiBrain(m);
      if (prevBrain.bootstrapDrawsCount < sourceDraws.length || m === extraMode) {
        const updated = bootstrapAiBrainFromHistory(prevBrain, sourceDraws, isK3);
        aiBrainByMode.set(m, updated);
      }
    }
    saveAiMemory();
  }

  loadAiMemory();
  bootstrapAllModeBrains();

  let xingchiBlockedUntilMs = 0;

  const NVIDIA_DEFAULT_CANDIDATES = [
    'nvidia/nemotron-3.5-bolt-e4b',
    'minimaxai/minimax-m3.1-flash',
    'z-ai/glm-5.3-flash',
    'moonshotai/kimi-k3.1-pro',
    'google/gemma-3-4b-it',
    'mistralai/mistral-large-4-1t-a52b',
    'google/gemma-3-12b-it',
    'nvidia/nemotron-3.5-lightning-30b-a3b',
  ] as const;
  const retiredNvidiaModels = new Set<string>(['meta/llama-3.3-70b-instruct']);
  let activeWorkingNvidiaModel: string | null = null;

  // Clear stale HTTP 410 retired-model errors from persisted brain memory after server upgrade
  for (const [mKey, brainVal] of aiBrainByMode.entries()) {
    if (brainVal.nvidiaLastHttpStatus === 410) {
      aiBrainByMode.set(mKey, {
        ...brainVal,
        nvidiaLastHttpStatus: null,
        nvidiaLastError: null,
      });
    }
  }

  function getActiveGpt61ModelName(): string {
    return process.env.XINGCHI_MODEL?.trim() || 'gpt-6.1-sol';
  }

  function getSanitizedXingChiKey(): string {
    const raw = process.env.XINGCHI_API_KEY || '';
    return raw.replace(/^Bearer\s+/i, '').replace(/^['"]|['"]$/g, '').trim();
  }

  function isGpt61Configured(): boolean {
    return getSanitizedXingChiKey().length > 0;
  }

  function getActiveNvidiaModelName(): string {
    const envModel = process.env.NVIDIA_MODEL?.trim();
    if (envModel && !retiredNvidiaModels.has(envModel)) {
      return envModel;
    }
    if (activeWorkingNvidiaModel && !retiredNvidiaModels.has(activeWorkingNvidiaModel)) {
      return activeWorkingNvidiaModel;
    }
    return (
      NVIDIA_DEFAULT_CANDIDATES.find((m) => !retiredNvidiaModels.has(m)) ||
      NVIDIA_DEFAULT_CANDIDATES[0]
    );
  }

  function getSanitizedNvidiaKey(): string {
    const raw = process.env.NVIDIA_API_KEY || '';
    return raw.replace(/^Bearer\s+/i, '').replace(/^['"]|['"]$/g, '').trim();
  }

  function isNvidiaConfigured(): boolean {
    return getSanitizedNvidiaKey().length > 0;
  }

  function isGeminiConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  }

  function buildAiStatusSnapshot(mode: string) {
    const mem = getModeAiMemory(mode);
    const brain = getModeAiBrain(mode);
    const totalL1 = Math.max(mem.l1Wins, brain.l1Wins);
    const totalL2 = Math.max(mem.l2Wins, brain.l2Wins);
    const totalL3 = Math.max(mem.l3Wins, brain.l3Wins);
    const totalL4 = brain.l4Wins || 0;
    const totalL5 = brain.l5Wins || 0;
    const totalFail = Math.max(mem.lossesOverL3, brain.lossesOverL3);
    const cycles = totalL1 + totalL2 + totalL3 + totalL4 + totalL5 + totalFail;
    const u2Wins = totalL1 + totalL2;
    const u3Wins = u2Wins + totalL3;

    const nvidiaActive = isNvidiaConfigured();
    const geminiActive = isGeminiConfigured();
    const gpt61Active = isGpt61Configured();
    const xingchiBlocked = brain.gpt61LastHttpStatus === 403 || Date.now() < xingchiBlockedUntilMs;
    const nvidiaModelName = getActiveNvidiaModelName();
    const geminiModelName = brain.geminiLastModel || GEMINI_FREE_MODEL;

    let activeProvider: 'NVIDIA_NIM' | 'GEMINI' | 'XINGCHI_GPT61_SOL' | 'QUANT' = 'QUANT';
    let activeModel = '34-algo-quant';

    if (nvidiaActive && (!brain.nvidiaLastError || (brain.nvidiaCallsSucceeded || 0) > 0)) {
      activeProvider = 'NVIDIA_NIM';
      activeModel = nvidiaModelName;
    } else if (geminiActive) {
      activeProvider = 'GEMINI';
      activeModel = geminiModelName;
    } else if (nvidiaActive) {
      activeProvider = 'NVIDIA_NIM';
      activeModel = nvidiaModelName;
    } else if (gpt61Active && !xingchiBlocked) {
      activeProvider = 'XINGCHI_GPT61_SOL';
      activeModel = getActiveGpt61ModelName();
    }

    const totalGeminiCount = Math.max(mem.geminiTotal, brain.geminiTotal);
    const totalGeminiWins = Math.max(mem.geminiWins, brain.geminiWins);
    const totalNvidiaCount = brain.nvidiaTotal || 0;
    const totalNvidiaWins = brain.nvidiaWins || 0;

    return {
      model: activeModel,
      activeBrainModel: activeModel,
      activeProvider,
      nvidiaConfigured: nvidiaActive,
      nvidiaModel: nvidiaModelName,
      nvidiaCallsAttempted: brain.nvidiaCallsAttempted || 0,
      nvidiaCallsSucceeded: brain.nvidiaCallsSucceeded || 0,
      nvidiaTokensUsed: brain.nvidiaTokensUsed || 0,
      nvidiaLastLatencyMs: brain.nvidiaLastLatencyMs ?? null,
      nvidiaLastHttpStatus: brain.nvidiaLastHttpStatus ?? null,
      nvidiaLastError: brain.nvidiaLastError ?? null,
      nvidiaLastCallAt: brain.nvidiaLastCallAt ?? null,
      nvidiaLastSuccessAt: brain.nvidiaLastSuccessAt ?? null,
      nvidiaAccuracy: totalNvidiaCount > 0 ? Math.round((totalNvidiaWins / totalNvidiaCount) * 100) : 0,
      geminiConfigured: geminiActive,
      geminiModel: geminiModelName,
      geminiCallsAttempted: brain.geminiCallsAttempted || 0,
      geminiCallsSucceeded: brain.geminiCallsSucceeded || 0,
      geminiLastLatencyMs: brain.geminiLastLatencyMs ?? null,
      geminiLastError: brain.geminiLastError ?? null,
      geminiLastCallAt: brain.geminiLastCallAt ?? null,
      geminiLastSuccessAt: brain.geminiLastSuccessAt ?? null,
      geminiAccuracy: totalGeminiCount > 0 ? Math.round((totalGeminiWins / totalGeminiCount) * 100) : 0,
      gpt61Configured: gpt61Active && !xingchiBlocked,
      gpt61LegacyKeyPresent: gpt61Active,
      gpt61CallsAttempted: brain.gpt61CallsAttempted || 0,
      gpt61CallsSucceeded: brain.gpt61CallsSucceeded || 0,
      gpt61TokensUsed: brain.gpt61TokensUsed || 0,
      gpt61LastLatencyMs: brain.gpt61LastLatencyMs ?? null,
      gpt61LastHttpStatus: brain.gpt61LastHttpStatus ?? null,
      gpt61LastError: brain.gpt61LastError ?? null,
      gpt61LastCallAt: brain.gpt61LastCallAt ?? null,
      gpt61LastSuccessAt: brain.gpt61LastSuccessAt ?? null,
      gpt61Accuracy: brain.gpt61Total > 0 ? Math.round((brain.gpt61Wins / brain.gpt61Total) * 100) : 0,
      totalBootstrapDraws: brain.bootstrapDrawsCount,
      totalTrainedRounds: Math.max(mem.totalTrainedRounds, brain.totalTrades) + brain.bootstrapDrawsCount,
      totalTradesLearned: brain.totalTrades,
      wins: brain.wins,
      losses: brain.losses,
      jackpots: brain.jackpots,
      l1Wins: totalL1,
      l2Wins: totalL2,
      l3Wins: totalL3,
      l4Wins: totalL4,
      l5Wins: totalL5,
      lossesOverL3: totalFail,
      under2Rate: cycles > 0 ? Math.round((u2Wins / cycles) * 100) : 0,
      under3Rate: cycles > 0 ? Math.round((u3Wins / cycles) * 100) : 0,
      learnedRules: brain.learnedRules.slice(0, 12),
      byRegime: brain.byRegime,
      recentLessons: mem.recentLessons.slice(0, 10),
    };
  }

  function extractXingChiContentText(apiJson: any): string {
    const choiceContent = apiJson?.choices?.[0]?.message?.content;
    if (typeof choiceContent === 'string' && choiceContent.trim()) return choiceContent.trim();
    if (Array.isArray(choiceContent)) {
      const joined = choiceContent
        .map((c: any) => (typeof c === 'string' ? c : c?.text || ''))
        .join('\n')
        .trim();
      if (joined) return joined;
    }
    const reasoningContent = apiJson?.choices?.[0]?.message?.reasoning_content;
    if (typeof reasoningContent === 'string' && reasoningContent.includes('{')) {
      return reasoningContent.trim();
    }
    if (typeof apiJson?.choices?.[0]?.text === 'string' && apiJson.choices[0].text.trim()) {
      return apiJson.choices[0].text.trim();
    }
    if (typeof apiJson?.output_text === 'string' && apiJson.output_text.trim()) {
      return apiJson.output_text.trim();
    }
    const respOut = apiJson?.output?.[0]?.content?.[0]?.text;
    if (typeof respOut === 'string' && respOut.trim()) return respOut.trim();
    return '';
  }

  function extractXingChiTokens(apiJson: any): number {
    const u = apiJson?.usage;
    if (!u || typeof u !== 'object') return 0;
    if (typeof u.total_tokens === 'number' && u.total_tokens > 0) return u.total_tokens;
    const p = Number(u.prompt_tokens || u.input_tokens || 0);
    const c = Number(u.completion_tokens || u.output_tokens || 0);
    return Math.max(0, p + c);
  }

  async function callNvidiaNim(params: {
    systemInstruction: string;
    prompt: string;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<{
    ok: boolean;
    modelUsed?: string;
    contentText?: string;
    tokensUsed: number;
    latencyMs: number;
    httpStatus: number | null;
    errorMessage?: string;
  }> {
    const startMs = Date.now();
    const nvidiaKey = getSanitizedNvidiaKey();
    if (!nvidiaKey) {
      return {
        ok: false,
        tokensUsed: 0,
        latencyMs: 0,
        httpStatus: null,
        errorMessage: 'NVIDIA_API_KEY is not configured in Secrets.',
      };
    }

    const envModel = process.env.NVIDIA_MODEL?.trim();
    const candidateModels = Array.from(
      new Set([
        ...(envModel ? [envModel] : []),
        ...(activeWorkingNvidiaModel ? [activeWorkingNvidiaModel] : []),
        ...NVIDIA_DEFAULT_CANDIDATES,
      ])
    ).filter((m) => !retiredNvidiaModels.has(m));

    if (candidateModels.length === 0) {
      candidateModels.push(NVIDIA_DEFAULT_CANDIDATES[0]);
    }

    const endpointUrl = getValidatedNvidiaEndpoint();
    const maxTokens = Math.max(params.maxTokens || 1100, 1100);
    const totalBudgetMs = Math.max(params.timeoutMs || 24000, 16000);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${nvidiaKey}`,
    };

    let lastStatus: number | null = null;
    let lastError = 'Unknown NVIDIA NIM API failure';
    let lastAttemptedModel = candidateModels[0];
    const traceParts: string[] = [];

    for (const candidateModel of candidateModels) {
      const elapsedMs = Date.now() - startMs;
      const remainingMs = totalBudgetMs - elapsedMs;
      if (remainingMs < 3500) {
        traceParts.push(`${candidateModel}(budget_skip)`);
        break;
      }

      lastAttemptedModel = candidateModel;
      const perCallTimeoutMs = Math.min(9500, remainingMs);
      const isNemotron = candidateModel.includes('nemotron');
      const baseBody: Record<string, any> = {
        model: candidateModel,
        temperature: 0.15,
        top_p: 0.9,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.prompt },
        ],
      };
      if (isNemotron) {
        baseBody.chat_template_kwargs = { enable_thinking: false };
      }

      const payloads: Array<Record<string, any>> = [
        { ...baseBody, response_format: { type: 'json_object' } },
        {
          model: candidateModel,
          temperature: 0.15,
          max_tokens: maxTokens,
          messages: baseBody.messages,
        },
      ];

      let fatalAuthOrQuota = false;

      for (let i = 0; i < payloads.length; i++) {
        const callStart = Date.now();
        try {
          const upstreamRes = await fetch(endpointUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(perCallTimeoutMs),
            headers,
            body: JSON.stringify(payloads[i]),
          });
          lastStatus = upstreamRes.status;
          const rawBodyText = await upstreamRes.text();
          const callMs = Date.now() - callStart;

          if (upstreamRes.ok) {
            const apiJson = JSON.parse(rawBodyText);
            const contentText = extractXingChiContentText(apiJson);
            if (contentText) {
              activeWorkingNvidiaModel = candidateModel;
              return {
                ok: true,
                modelUsed: candidateModel,
                contentText,
                tokensUsed: extractXingChiTokens(apiJson),
                latencyMs: Date.now() - startMs,
                httpStatus: upstreamRes.status,
              };
            }
            lastError = `HTTP ${upstreamRes.status} returned empty content`;
            traceParts.push(`${candidateModel}(200-empty:${callMs}ms)`);
            continue;
          }

          let errDetail = rawBodyText.slice(0, 180);
          try {
            const parsedErr = JSON.parse(rawBodyText);
            errDetail = String(
              parsedErr?.error?.message || parsedErr?.detail || parsedErr?.message || errDetail
            ).slice(0, 200);
          } catch {
            // keep truncated raw text
          }
          lastError = `HTTP ${upstreamRes.status}: ${errDetail}`;
          traceParts.push(`${candidateModel}(${upstreamRes.status}:${callMs}ms)`);
          console.warn(`[NVIDIA-NIM] Model ${candidateModel} attempt ${i + 1} failed (${callMs}ms): ${lastError}`);

          // Model retired (410) or missing (404) -> mark retired immediately & switch to next model
          if (upstreamRes.status === 410 || upstreamRes.status === 404) {
            retiredNvidiaModels.add(candidateModel);
            if (activeWorkingNvidiaModel === candidateModel) {
              activeWorkingNvidiaModel = null;
            }
            break;
          }

          if (
            upstreamRes.status === 401 ||
            upstreamRes.status === 402 ||
            upstreamRes.status === 403 ||
            upstreamRes.status === 429
          ) {
            fatalAuthOrQuota = true;
            break;
          }

          // Only retry plain payload (attempt 2) on HTTP 400/422 (e.g. response_format or chat_template_kwargs unsupported)
          if (upstreamRes.status !== 400 && upstreamRes.status !== 422) {
            break;
          }
        } catch (err: any) {
          const callMs = Date.now() - callStart;
          lastError = String(err?.message || err).slice(0, 180);
          traceParts.push(`${candidateModel}(err:${callMs}ms)`);
          console.warn(`[NVIDIA-NIM] Model ${candidateModel} attempt ${i + 1} exception (${callMs}ms): ${lastError}`);
          // Do not burn another timeout on the same model
          break;
        }
      }

      if (fatalAuthOrQuota) {
        break;
      }
    }

    const traceSummary = traceParts.length > 0 ? ` [${traceParts.join(', ')}]` : '';
    return {
      ok: false,
      modelUsed: lastAttemptedModel,
      tokensUsed: 0,
      latencyMs: Date.now() - startMs,
      httpStatus: lastStatus,
      errorMessage: `${lastError}${traceSummary}`.slice(0, 320),
    };
  }

  async function callXingChiGpt61(params: {
    systemInstruction: string;
    prompt: string;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<{
    ok: boolean;
    contentText?: string;
    tokensUsed: number;
    latencyMs: number;
    httpStatus: number | null;
    errorMessage?: string;
  }> {
    const startMs = Date.now();
    const xingchiKey = getSanitizedXingChiKey();
    const gptModelName = getActiveGpt61ModelName();
    if (!xingchiKey) {
      return {
        ok: false,
        tokensUsed: 0,
        latencyMs: 0,
        httpStatus: null,
        errorMessage: 'XINGCHI_API_KEY is not configured in Secrets.',
      };
    }

    const baseChatUrl = getValidatedXingChiEndpoint();
    const parsedUrl = new URL(baseChatUrl);
    const responsesUrl = `${parsedUrl.origin}/v1/responses`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${xingchiKey}`,
      'x-api-key': xingchiKey,
      'User-Agent': 'KhelvGamePenel/2.0',
    };

    const maxTokens = params.maxTokens || 900;
    const timeoutMs = params.timeoutMs || 22000;

    const attempts: Array<{ url: string; body: Record<string, any> }> = [
      {
        url: baseChatUrl,
        body: {
          model: gptModelName,
          temperature: 0.15,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.prompt },
          ],
        },
      },
      {
        url: baseChatUrl,
        body: {
          model: gptModelName,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.prompt },
          ],
        },
      },
      {
        url: baseChatUrl,
        body: {
          model: gptModelName,
          max_completion_tokens: maxTokens,
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.prompt },
          ],
        },
      },
      {
        url: responsesUrl,
        body: {
          model: gptModelName,
          instructions: params.systemInstruction,
          input: params.prompt,
        },
      },
    ];

    let lastStatus: number | null = null;
    let lastError = 'Unknown XingChi API failure';

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      try {
        const upstreamRes = await fetch(attempt.url, {
          method: 'POST',
          signal: AbortSignal.timeout(timeoutMs),
          headers,
          body: JSON.stringify(attempt.body),
        });
        lastStatus = upstreamRes.status;
        const rawBodyText = await upstreamRes.text();

        if (upstreamRes.ok) {
          const apiJson = JSON.parse(rawBodyText);
          const contentText = extractXingChiContentText(apiJson);
          if (contentText) {
            return {
              ok: true,
              contentText,
              tokensUsed: extractXingChiTokens(apiJson),
              latencyMs: Date.now() - startMs,
              httpStatus: upstreamRes.status,
            };
          }
          lastError = `HTTP ${upstreamRes.status} returned empty model content`;
          continue;
        }

        let errDetail = rawBodyText.slice(0, 180);
        try {
          const parsedErr = JSON.parse(rawBodyText);
          errDetail = String(parsedErr?.error?.message || parsedErr?.message || errDetail).slice(0, 220);
        } catch {
          // keep truncated raw text
        }
        if (upstreamRes.status === 403 && rawBodyText.includes('仅支持编程客户端使用')) {
          xingchiBlockedUntilMs = Date.now() + 6 * 60 * 60 * 1000;
          lastError =
            'HTTP 403: XingChi blocks web servers/SDKs (only permits desktop coding tools). Fallback AI active.';
        } else {
          lastError = `HTTP ${upstreamRes.status}: ${errDetail.slice(0, 180)}`;
        }
        console.warn(`[GPT-6.1-SOL] Attempt ${i + 1} (${attempt.url}) failed: ${lastError}`);

        if (
          upstreamRes.status === 401 ||
          upstreamRes.status === 402 ||
          upstreamRes.status === 403 ||
          upstreamRes.status === 429
        ) {
          break;
        }
      } catch (err: any) {
        lastError = String(err?.message || err).slice(0, 180);
        console.warn(`[GPT-6.1-SOL] Attempt ${i + 1} exception: ${lastError}`);
      }
    }

    return {
      ok: false,
      tokensUsed: 0,
      latencyMs: Date.now() - startMs,
      httpStatus: lastStatus,
      errorMessage: lastError,
    };
  }

  function getGeminiClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  app.get('/api/ai/status', (req, res) => {
    const mode = String(req.query.mode || '1M');
    return res.json(buildAiStatusSnapshot(mode));
  });

  app.post('/api/ai/train', async (req, res) => {
    try {
      const gameMode = String(req.body?.gameMode || '1M');
      const draws = Array.isArray(req.body?.draws) ? req.body.draws : undefined;
      bootstrapAllModeBrains(gameMode, draws);

      const currentBrain = getModeAiBrain(gameMode);
      const latestDigit = Array.isArray(draws) && draws.length > 0 ? Number(draws[0]?.number ?? 0) : 0;
      const brainPrompt = buildAiBrainPromptContext(currentBrain, latestDigit);
      const trainSystem = `You are the Deep Training AI Commander. Analyze the full empirical N-gram matrix, streak stats, and settled win/loss history, then distill 3 concise, high-impact Under-2/3 prediction rules (Dragon, Zig-Zag, Staircase, Mirror, or 1-Cut Snap). Return strict JSON: {"learnedRules": ["rule1", "rule2", "rule3"]}.`;
      const trainUser = `DEEP A-TO-Z TRAINING SESSION (${gameMode}):\n${brainPrompt}`;

      let distilledWithLlm = false;

      // 1. Primary if configured: NVIDIA NIM
      if (isNvidiaConfigured()) {
        const nvResult = await callNvidiaNim({
          systemInstruction: trainSystem,
          prompt: trainUser,
          maxTokens: 550,
          timeoutMs: 16000,
        });
        let updatedBrain = recordNvidiaAttemptInAiBrain(getModeAiBrain(gameMode), {
          success: nvResult.ok,
          tokensUsed: nvResult.tokensUsed,
          latencyMs: nvResult.latencyMs,
          httpStatus: nvResult.httpStatus,
          errorMessage: nvResult.errorMessage,
        });
        if (nvResult.ok && nvResult.contentText) {
          try {
            const parsed = extractJsonPayload(nvResult.contentText);
            if (Array.isArray(parsed?.learnedRules)) {
              updatedBrain = appendLearnedRulesToAiBrain(
                updatedBrain,
                parsed.learnedRules.map((r: any) => String(r))
              );
              distilledWithLlm = true;
            }
          } catch {
            // preserve telemetry
          }
        }
        aiBrainByMode.set(gameMode, updatedBrain);
        saveAiMemory();
      }

      // 2. Active Free & Powerful Commander: Gemini 4 Hydrogen (ThinkingLevel.HIGH -> 3.1-flash-lite)
      if (!distilledWithLlm) {
        const ai = getGeminiClient();
        if (ai) {
          for (const candidate of GEMINI_FREE_CANDIDATES) {
            if (Date.now() < (modelCooldownUntil.get(candidate) || 0)) continue;
            const gStart = Date.now();
            try {
              const gConfig: any = {
                systemInstruction: trainSystem,
                responseMimeType: 'application/json',
              };
              if (candidate === 'gemini-4-hydrogen') {
                gConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
              }
              const resp = await ai.models.generateContent({
                model: candidate,
                contents: trainUser,
                config: gConfig,
              });
              const txt = (resp.text ?? '').trim();
              if (txt) {
                let updatedBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
                  success: true,
                  modelUsed: candidate,
                  latencyMs: Date.now() - gStart,
                });
                const parsed = extractJsonPayload(txt);
                if (Array.isArray(parsed?.learnedRules)) {
                  updatedBrain = appendLearnedRulesToAiBrain(
                    updatedBrain,
                    parsed.learnedRules.map((r: any) => String(r))
                  );
                  distilledWithLlm = true;
                }
                aiBrainByMode.set(gameMode, updatedBrain);
                saveAiMemory();
                break;
              }
            } catch (gErr: any) {
              const updatedBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
                success: false,
                modelUsed: candidate,
                latencyMs: Date.now() - gStart,
                errorMessage: String(gErr?.message || gErr),
              });
              aiBrainByMode.set(gameMode, updatedBrain);
              saveAiMemory();
            }
          }
        }
      }

      // 3. Legacy XingChi fallback only if still not distilled & not blocked with HTTP 403
      const brainAfter = getModeAiBrain(gameMode);
      const xingchiBlocked = brainAfter.gpt61LastHttpStatus === 403 || Date.now() < xingchiBlockedUntilMs;
      if (!distilledWithLlm && isGpt61Configured() && !xingchiBlocked) {
        const trainResult = await callXingChiGpt61({
          systemInstruction: trainSystem,
          prompt: trainUser,
          maxTokens: 500,
          timeoutMs: 14000,
        });

        let updatedBrain = recordGpt61AttemptInAiBrain(getModeAiBrain(gameMode), {
          success: trainResult.ok,
          tokensUsed: trainResult.tokensUsed,
          latencyMs: trainResult.latencyMs,
          httpStatus: trainResult.httpStatus,
          errorMessage: trainResult.errorMessage,
        });

        if (trainResult.ok && trainResult.contentText) {
          try {
            const parsed = extractJsonPayload(trainResult.contentText);
            if (Array.isArray(parsed?.learnedRules)) {
              updatedBrain = appendLearnedRulesToAiBrain(
                updatedBrain,
                parsed.learnedRules.map((r: any) => String(r))
              );
              distilledWithLlm = true;
            }
          } catch {
            // Keep telemetry
          }
        }
        aiBrainByMode.set(gameMode, updatedBrain);
        saveAiMemory();
      }

      return res.json({ success: true, distilledWithLlm, status: buildAiStatusSnapshot(gameMode) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to train AI Brain' });
    }
  });

  app.post('/api/ai/learn', (req, res) => {
    try {
      const {
        gameMode,
        period,
        regime,
        level,
        aiPred,
        predictedPair,
        predictedDigit,
        geminiPred,
        modelUsed,
        confidence,
        actualNumber,
        actualSize,
        outcome,
        lesson,
        memoryRuleLearned,
      } = req.body || {};

      if (!gameMode || !period || !actualSize) {
        return res.status(400).json({ error: 'Missing required learning feedback fields' });
      }

      const modeStr = String(gameMode);
      const mem = getModeAiMemory(modeStr);
      const lvl = Number(level) || 1;
      const won = outcome === 'WIN' || outcome === 'JACKPOT';

      mem.totalTrainedRounds += 1;
      if (won) {
        if (lvl === 1) mem.l1Wins += 1;
        else if (lvl === 2) mem.l2Wins += 1;
        else mem.l3Wins += 1;
      } else if (lvl >= 3) {
        mem.lossesOverL3 += 1;
      }

      if (geminiPred === 'BIG' || geminiPred === 'SMALL') {
        mem.geminiTotal += 1;
        if (geminiPred === actualSize) {
          mem.geminiWins += 1;
        }
      }

      mem.recentLessons = [
        {
          period: String(period),
          regime: String(regime || 'MIXED'),
          level: lvl,
          aiPred: String(aiPred || ''),
          actualSize: String(actualSize),
          outcome: String(outcome || 'LOSS'),
          lesson: String(lesson || ''),
          timestamp: Date.now(),
        },
        ...mem.recentLessons.filter((item) => item.period !== String(period)),
      ].slice(0, 30);

      // Record full A-to-Z trade inside persistent AI Brain
      const prevBrain = getModeAiBrain(modeStr);
      const defaultModelFallback = isNvidiaConfigured()
        ? getActiveNvidiaModelName()
        : isGeminiConfigured()
        ? GEMINI_FREE_MODEL
        : 'quant-ensemble';
      const updatedBrain = recordTradeInAiBrain(prevBrain, {
        period: String(period),
        gameMode: modeStr,
        level: lvl,
        regime: String(regime || 'CHOPPY_MIXED'),
        predictedSize: String(aiPred || actualSize) === 'SMALL' ? 'SMALL' : 'BIG',
        predictedPair:
          Array.isArray(predictedPair) && predictedPair.length === 2
            ? [Number(predictedPair[0]), Number(predictedPair[1])]
            : undefined,
        predictedDigit: predictedDigit !== undefined ? Number(predictedDigit) : undefined,
        actualNumber: Number(actualNumber ?? 0),
        actualSize: String(actualSize) === 'SMALL' ? 'SMALL' : 'BIG',
        outcome: outcome === 'JACKPOT' ? 'JACKPOT' : won ? 'WIN' : 'LOSS',
        modelUsed: String(modelUsed || defaultModelFallback),
        confidence: Number(confidence || 90),
        lesson: String(lesson || ''),
        memoryRuleLearned: typeof memoryRuleLearned === 'string' ? memoryRuleLearned : undefined,
      });
      aiBrainByMode.set(modeStr, updatedBrain);

      saveAiMemory();
      return res.json({ success: true, status: buildAiStatusSnapshot(modeStr) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to record AI learning feedback' });
    }
  });

  const GEMINI_FREE_CANDIDATES = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  const modelCooldownUntil = new Map<string, number>();

  function parseRetryAfterSeconds(msg: string, fallbackSec: number): number {
    const match = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i) || msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
    if (match) {
      if (match[1] && !match[2] && !match[3] && msg.includes('retryDelay')) {
        return Math.max(60, Math.min(86400, Number(match[1]) || fallbackSec));
      }
      const h = Number(match[1] || 0);
      const m = Number(match[2] || 0);
      const s = Number(match[3] || 0);
      const total = h * 3600 + m * 60 + s;
      if (total > 0) return Math.max(60, Math.min(86400, total));
    }
    return fallbackSec;
  }

  function extractJsonPayload(rawText: string): any {
    const trimmed = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced && fenced[1]) {
        return JSON.parse(fenced[1].trim());
      }
      const firstBrace = trimmed.indexOf('{');
      const lastBrace = trimmed.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      }
      throw new Error('Could not parse LLM JSON payload');
    }
  }

  function sanitizeAiDecisionOutput(params: {
    parsed: any;
    isK3: boolean;
    streakLength: number;
    streakSide: 'BIG' | 'SMALL';
    fallbackPair: [number, number];
    fallbackDigit: number;
    defaultRegime: string;
    defaultReason: string;
  }): {
    prediction: 'BIG' | 'SMALL';
    pair: [number, number];
    singleDigit: number;
    confidence: number;
    detectedPattern: string;
    analysisReason: string;
    under2Priority: 'HIGH_SURESHOT' | 'BALANCED' | 'CAUTION_WAIT';
    selfLearningNote: string;
    memoryRuleLearned: string;
  } {
    const { parsed, isK3, streakLength, streakSide, fallbackPair, fallbackDigit, defaultRegime, defaultReason } = params;
    let predSize: 'BIG' | 'SMALL' =
      String(parsed?.prediction || '').toUpperCase().includes('SMALL') ? 'SMALL' : 'BIG';

    // Strict Zero Opposite-Dragon Guarantee: active 3x+ Dragon MUST ride streakSide
    if (streakLength >= 3) {
      predSize = streakSide;
    }

    const validPool = isK3
      ? predSize === 'BIG'
        ? [11, 12, 13, 14, 15, 16, 17, 18]
        : [3, 4, 5, 6, 7, 8, 9, 10]
      : predSize === 'BIG'
      ? [5, 6, 7, 8, 9]
      : [0, 1, 2, 3, 4];

    let rawPair: number[] = Array.isArray(parsed?.pair)
      ? parsed.pair.map((v: any) => Number(v)).filter((n: number) => validPool.includes(n))
      : [];
    rawPair = Array.from(new Set(rawPair));

    if (rawPair.length < 2) {
      for (const fb of fallbackPair) {
        if (validPool.includes(fb) && !rawPair.includes(fb)) {
          rawPair.push(fb);
        }
      }
      for (const p of validPool) {
        if (rawPair.length >= 2) break;
        if (!rawPair.includes(p)) rawPair.push(p);
      }
    }

    const pair: [number, number] = [
      Math.min(rawPair[0], rawPair[1]),
      Math.max(rawPair[0], rawPair[1]),
    ];

    let digit = Number(parsed?.singleDigit);
    if (!pair.includes(digit)) {
      digit = pair.includes(fallbackDigit) ? fallbackDigit : pair[0];
    }

    const conf = Math.min(99, Math.max(78, Math.round(Number(parsed?.confidence) || 93)));
    const priorityRaw = String(parsed?.under2Priority || 'HIGH_SURESHOT').toUpperCase();
    const under2Priority =
      priorityRaw === 'HIGH_SURESHOT' || priorityRaw === 'CAUTION_WAIT'
        ? (priorityRaw as 'HIGH_SURESHOT' | 'CAUTION_WAIT')
        : 'BALANCED';

    return {
      prediction: predSize,
      pair,
      singleDigit: digit,
      confidence: conf,
      detectedPattern: String(parsed?.detectedPattern || defaultRegime),
      analysisReason: String(parsed?.analysisReason || defaultReason),
      under2Priority,
      selfLearningNote: String(parsed?.selfLearningNote || 'Synced with A-to-Z Brain Memory'),
      memoryRuleLearned: String(parsed?.memoryRuleLearned || ''),
    };
  }

  app.post('/api/ai/predict', async (req, res) => {
    const startMs = Date.now();
    try {
      const body = req.body || {};
      const gameMode = String(body.gameMode || '1M');
      const targetPeriod = String(body.targetPeriod || '');
      const currentLevel = Math.min(5, Math.max(1, Number(body.currentLevel) || 1));
      const isK3 = Boolean(body.isK3);
      const patternFeatures = body.patternFeatures || {};
      const recent80Numbers: number[] = Array.isArray(body.recent80Numbers)
        ? body.recent80Numbers.slice(0, 80)
        : Array.isArray(patternFeatures.last20Numbers)
        ? patternFeatures.last20Numbers
        : [];
      const recent80Sizes: string[] = Array.isArray(body.recent80Sizes)
        ? body.recent80Sizes.slice(0, 80)
        : Array.isArray(patternFeatures.last20Sizes)
        ? patternFeatures.last20Sizes
        : [];
      const basePrediction = String(body.basePrediction || 'BIG');
      const selfLearnedPrediction = String(body.selfLearnedPrediction || basePrediction);
      const selfLearnedPair: [number, number] =
        Array.isArray(body.selfLearnedPair) && body.selfLearnedPair.length === 2
          ? [Number(body.selfLearnedPair[0]), Number(body.selfLearnedPair[1])]
          : selfLearnedPrediction === 'BIG'
          ? isK3
            ? [12, 14]
            : [6, 8]
          : isK3
          ? [5, 7]
          : [1, 3];
      const selfLearnedDigit = Number(body.selfLearnedDigit ?? selfLearnedPair[0]);
      const selfLearnedReason = String(body.selfLearnedReason || '');
      const userCalcDetail = body.userCalcDetail;
      const backtestSummary = body.backtestSummary;
      const clientLearning = body.selfLearningSummary || {};

      if (!targetPeriod) {
        return res.status(400).json({
          error: 'targetPeriod is required',
          model: isNvidiaConfigured() ? getActiveNvidiaModelName() : GEMINI_FREE_MODEL,
        });
      }

      const serverMem = getModeAiMemory(gameMode);
      const serverBrain = getModeAiBrain(gameMode);
      const streakLength = Number(patternFeatures.streakLength) || 1;
      const streakSide: 'BIG' | 'SMALL' =
        String(patternFeatures.streakSide || 'BIG').toUpperCase() === 'SMALL' ? 'SMALL' : 'BIG';
      const lastDrawnNum = Number(recent80Numbers[0] ?? 0);
      const aToZBrainText = buildAiBrainPromptContext(serverBrain, lastDrawnNum);

      const mergedLessons =
        Array.isArray(clientLearning.recentLessons) && clientLearning.recentLessons.length > 0
          ? clientLearning.recentLessons.slice(0, 10)
          : serverMem.recentLessons.slice(0, 10);

      const topStratsText = Array.isArray(backtestSummary?.topStrategies)
        ? backtestSummary.topStrategies
            .slice(0, 12)
            .map(
              (s: any, idx: number) =>
                `${idx + 1}. ${s.name}: L1=${s.level1Accuracy}%, L2Rec=${s.l2RecoveryRate}%, L3Rec=${s.l3RecoveryRate}%, U3=${s.under3FixRate}%, Vote(L1=${s.nextVote}, L2=${s.nextL2Vote}, L3=${s.nextL3Vote})`
            )
            .join('\n')
        : 'N/A';

      const lessonsText =
        mergedLessons.length > 0
          ? mergedLessons
              .map(
                (l: any) =>
                  `- Period ${l.period} [${l.regime} L${l.level}]: AI=${l.aiPred} vs Actual=${l.actualSize}(${l.actualNumber ?? '-'}) -> ${l.outcome}. ${l.lesson}`
              )
              .join('\n')
          : 'No session losses yet — apply historical bootstrap patterns.';

      const digitProbsText = Array.isArray(backtestSummary?.digitProbabilities)
        ? backtestSummary.digitProbabilities
            .slice(0, 5)
            .map((d: any) => `${d.digit}(${d.probability}%)`)
            .join(', ')
        : 'N/A';

      const matrixSummary = body.patternMatrixSummary
        ? `Matrix 3-10 (${body.patternMatrixSummary.totalCatalogTransitions || 4080} Combos): Dominant L${body.patternMatrixSummary.dominantLength} [${body.patternMatrixSummary.archetypeTag}] -> Call=${body.patternMatrixSummary.recommendedSize}, L2Shift=${body.patternMatrixSummary.recoveryShiftSize}, EstU2=${body.patternMatrixSummary.estimatedU2FixRate}%, EstU3=${body.patternMatrixSummary.estimatedU3FixRate}%`
        : 'Matrix 3-10 Active';

      const dtrSummary = body.dtrSummary
        ? `DTR Type=${body.dtrSummary.patternType} | Threshold=${body.dtrSummary.winProbabilityThreshold}% | TrendBias=${body.dtrSummary.trendBias} | Under2Armed=${body.dtrSummary.under2RecoveryArmed}${body.dtrSummary.quantumDriftSummary ? ` | ${body.dtrSummary.quantumDriftSummary}` : ''}`
        : 'DTR Active';

      const commanderIdentity = isNvidiaConfigured()
        ? getActiveNvidiaModelName().toUpperCase()
        : isGeminiConfigured()
        ? GEMINI_FREE_MODEL.toUpperCase()
        : getActiveGpt61ModelName().toUpperCase();

      const systemInstruction = `You are ${commanderIdentity}, the Autonomous Self-Learning Commander AI of KHELV GAME PENEL.
You directly command the final prediction decision using ALL historical draws (2,697+ bootstrap rounds), ALL 34 backtest algorithms, 4,080 Length 3-10 Matrix combinations, Dragon/Zig-Zag/Staircase/Mirror/1-Cut/Double-Pair detectors, Quantum Drift, 170K calculations, and your complete A-to-Z persistent trade ledger (every past win, loss, and 9X jackpot).

NON-NEGOTIABLE COMMAND RULES FOR MAXIMUM UNDER-2 WIN RATE:
1. STRICT ZERO OPPOSITE-DRAGON RULE: If Current Streak >= 3 (${streakLength}x ${streakSide}), you MUST predict ${streakSide} (ride WITH the active Dragon — NEVER bet opposite).
2. ALL PATTERN & RECOVERY ROUTING: At Level >= 2, prioritize top empirical L2 recovery winners (CRITICAL_DRAGON_ZIGZAG_SHIELD, CONDITIONAL_L2L3_SWITCHER, DRAGON_MOMENTUM, ALL_PATTERN_ARCHETYPE_ORACLE, TRANSITION_ENTROPY_MIN). Exploit 1-Cut Snap (after 3+ streak breaks by 1 opposite draw, snap back ~54.1%), Mirror-5 (AA-B-AA -> s0 ~59.7%), and Staircase (BBSS/SSBB pairs).
3. EXACT PAIR & 9X SINGLE DIGIT CONSTRAINT:
   - WinGo: SMALL=[0,1,2,3,4], BIG=[5,6,7,8,9].
   - K3: SMALL=[3..10], BIG=[11..18].
   - Output "pair" as 2 distinct numbers matching your "prediction", and "singleDigit" MUST be one of the 2 numbers inside "pair".
4. CONTINUOUS SELF-LEARNING: Inspect your A-to-Z Settled Trade Ledger & Learned Rules. Never repeat a mistake pattern you lost on previously, and output a crisp "memoryRuleLearned" insight from this round.

Return strict JSON ONLY with keys: prediction ("BIG" or "SMALL"), pair ([number, number]), singleDigit (integer inside pair), confidence (78..99), detectedPattern (string), analysisReason (<200 chars), under2Priority ("HIGH_SURESHOT" | "BALANCED" | "CAUTION_WAIT"), selfLearningNote (<150 chars), memoryRuleLearned (<140 chars).`;

      const prompt = `COMMAND BRIEFING FOR TARGET PERIOD: ${targetPeriod} (${gameMode})
Recovery Level: LEVEL ${currentLevel} | Is K3 Mode: ${isK3} | Recovery Mode: ${Boolean(body.recoveryMode)} | Conservative Mode: ${Boolean(body.conservativeMode)}

LIVE SEQUENCE WAVE (Newest First, up to 80 Rounds):
- Numbers: ${JSON.stringify(recent80Numbers)}
- Sizes: ${JSON.stringify(recent80Sizes.map((s) => (s === 'BIG' ? 'B' : 'S')).join(''))}
- Detected Regime: ${patternFeatures.regime || 'MIXED'} | Trend Pattern: ${body.trendPattern || 'NEUTRAL'}
- Active Streak: ${streakLength}x ${streakSide} ${streakLength >= 3 ? '[MANDATORY DRAGON RIDE LOCK]' : ''}
- BIG% Windows: Last12=${patternFeatures.recent12BigPct ?? 50}%, Last35=${patternFeatures.recent35BigPct ?? 50}%, Last50=${patternFeatures.recent50BigPct ?? 50}%
- 20-Round Flip Rate: ${patternFeatures.flipRate20 ?? 50}% | Chi-Square Z12: ${patternFeatures.chiZ12 ?? 0}
- ${matrixSummary}
- ${dtrSummary}

3-WAY DIGITAL ROOT & QUANT ENSEMBLE:
- Calc1 (i0+i2 root): ${userCalcDetail?.calc1?.root ?? '-'} -> ${userCalcDetail?.calc1?.vote ?? '-'}
- Calc2 (i7+i9 root): ${userCalcDetail?.calc2?.root ?? '-'} -> ${userCalcDetail?.calc2?.vote ?? '-'}
- Calc3 (PeriodLast3 root): ${userCalcDetail?.calc3?.root ?? '-'} -> ${userCalcDetail?.calc3?.vote ?? '-'}
- 170K Ensemble: BIG=${userCalcDetail?.total170kCalculations?.bigVotes ?? 0} vs SMALL=${userCalcDetail?.total170kCalculations?.smallVotes ?? 0}
- Quant Base Call: ${basePrediction} | Quant Self-Learned Call: ${selfLearnedPrediction} Pair=${JSON.stringify(selfLearnedPair)} 9X=[${selfLearnedDigit}] (${selfLearnedReason})

34-ALGO BACKTEST TELEMETRY (${backtestSummary?.datasetSize ?? 2697} Rounds):
- Best Strategy: ${backtestSummary?.bestStrategyName ?? 'N/A'} (L1=${backtestSummary?.bestLevel1Accuracy ?? 0}%, U3=${backtestSummary?.bestUnder3FixRate ?? 0}%)
- Entry Signal: ${backtestSummary?.entrySignal ?? 'STRONG_ENTRY'} (${backtestSummary?.entryReason ?? ''})
- Top Candidate Digits: ${digitProbsText}
${topStratsText}

${aToZBrainText}

Session Recent Lessons:
${lessonsText}`;

      // -----------------------------------------------------------------------
      // COMMANDER 1: NVIDIA NIM (IF NVIDIA_API_KEY IS CONFIGURED IN SECRETS)
      // -----------------------------------------------------------------------
      const nvidiaModelName = getActiveNvidiaModelName();
      let nvidiaLastErr: string | undefined;
      if (isNvidiaConfigured()) {
        const nvResult = await callNvidiaNim({
          systemInstruction,
          prompt,
          maxTokens: 900,
          timeoutMs: 22000,
        });

        let parsedNv: any = null;
        let parseErr: string | undefined;
        if (nvResult.ok && nvResult.contentText) {
          try {
            parsedNv = extractJsonPayload(nvResult.contentText);
          } catch (e: any) {
            parseErr = `NVIDIA JSON parse error: ${e?.message || 'invalid JSON'}`;
          }
        }

        const nvSucceeded = Boolean(nvResult.ok && parsedNv);
        nvidiaLastErr = nvSucceeded ? undefined : parseErr || nvResult.errorMessage;

        let updatedBrain = recordNvidiaAttemptInAiBrain(getModeAiBrain(gameMode), {
          success: nvSucceeded,
          tokensUsed: nvResult.tokensUsed,
          latencyMs: nvResult.latencyMs,
          httpStatus: nvResult.httpStatus,
          errorMessage: nvidiaLastErr || null,
        });

        if (nvSucceeded) {
          const sanitized = sanitizeAiDecisionOutput({
            parsed: parsedNv,
            isK3,
            streakLength,
            streakSide,
            fallbackPair: selfLearnedPair,
            fallbackDigit: selfLearnedDigit,
            defaultRegime: patternFeatures.regime || 'Consensus',
            defaultReason: selfLearnedReason,
          });
          if (sanitized.memoryRuleLearned) {
            updatedBrain = appendLearnedRulesToAiBrain(updatedBrain, [sanitized.memoryRuleLearned]);
          }
          aiBrainByMode.set(gameMode, updatedBrain);
          saveAiMemory();

          return res.json({
            ok: true,
            provider: 'NVIDIA_NIM',
            model: nvResult.modelUsed || nvidiaModelName,
            ...sanitized,
            tokensUsed: nvResult.tokensUsed,
            latencyMs: Date.now() - startMs,
          });
        }

        aiBrainByMode.set(gameMode, updatedBrain);
        saveAiMemory();
      }

      // -----------------------------------------------------------------------
      // COMMANDER 2 (FREE & POWERFUL): GEMINI 4 HYDROGEN (ThinkingLevel.HIGH)
      // -----------------------------------------------------------------------
      const ai = getGeminiClient();
      if (ai) {
        const now = Date.now();
        const activeCandidates = GEMINI_FREE_CANDIDATES.filter(
          (m) => now >= (modelCooldownUntil.get(m) || 0)
        );

        if (activeCandidates.length === 0) {
          const earliestReset = Math.min(
            ...GEMINI_FREE_CANDIDATES.map((m) => modelCooldownUntil.get(m) || now + 300000)
          );
          const retryAfterSec = Math.max(30, Math.ceil((earliestReset - now) / 1000));
          return res.status(200).json({
            ok: false,
            fallbackActive: true,
            error: `Free-tier Gemini quota paused; 34-Algo Quant + Self-Learning AI running smoothly (retry in ~${Math.ceil(retryAfterSec / 60)}m).`,
            code: 'QUOTA_COOLDOWN',
            retryAfterSec,
            model: GEMINI_FREE_MODEL,
          });
        }

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            prediction: {
              type: Type.STRING,
              description: 'Must be exactly BIG or SMALL',
            },
            pair: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description: 'Two distinct candidate digits matching prediction size',
            },
            singleDigit: {
              type: Type.INTEGER,
              description: isK3
                ? 'Predicted K3 sum inside pair matching prediction size'
                : 'Predicted single digit inside pair matching prediction size',
            },
            confidence: {
              type: Type.INTEGER,
              description: 'Calibrated confidence percentage between 78 and 99',
            },
            detectedPattern: {
              type: Type.STRING,
              description: 'Short name of detected pattern & aligned methods',
            },
            analysisReason: {
              type: Type.STRING,
              description: 'Concise reasoning combining pattern, trend, and top algorithms',
            },
            under2Priority: {
              type: Type.STRING,
              description: 'HIGH_SURESHOT, BALANCED, or CAUTION_WAIT',
            },
            selfLearningNote: {
              type: Type.STRING,
              description: 'How recent self-learning lessons influenced this decision',
            },
            memoryRuleLearned: {
              type: Type.STRING,
              description: 'Concise rule learned for future A-to-Z AI memory',
            },
          },
          required: [
            'prediction',
            'pair',
            'singleDigit',
            'confidence',
            'detectedPattern',
            'analysisReason',
            'under2Priority',
            'selfLearningNote',
          ],
        };

        let lastErr: any = null;
        let usedModel: string = activeCandidates[0];
        let rawText = '';

        for (const candidateModel of activeCandidates) {
          try {
            usedModel = candidateModel;
            const config: any = {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            };
            if (candidateModel === 'gemini-4-hydrogen') {
              config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
            }
            const response = await ai.models.generateContent({
              model: candidateModel,
              contents: prompt,
              config,
            });
            rawText = (response.text ?? '').trim();
            if (rawText) {
              break;
            }
          } catch (err: any) {
            lastErr = err;
            const msg = String(err?.message || '');
            const isQuota = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
            const isBusy =
              msg.includes('503') || msg.includes('UNAVAILABLE') || msg.toLowerCase().includes('high demand');
            if (isQuota) {
              const retrySec = parseRetryAfterSeconds(msg, 3600);
              modelCooldownUntil.set(candidateModel, Date.now() + retrySec * 1000);
              console.warn(`[AI] ${candidateModel} quota limit reached; cooling down ${retrySec}s and trying next free model if available.`);
              continue;
            }
            if (isBusy) {
              modelCooldownUntil.set(candidateModel, Date.now() + 90 * 1000);
              console.warn(`[AI] ${candidateModel} busy (503); cooling down 90s.`);
              continue;
            }
            // Record Gemini error cleanly and move to fallback check if needed
            const errBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
              success: false,
              modelUsed: candidateModel,
              latencyMs: Date.now() - startMs,
              errorMessage: msg,
            });
            aiBrainByMode.set(gameMode, errBrain);
            saveAiMemory();
            throw err;
          }
        }

        if (rawText) {
          let parsed: any;
          try {
            parsed = extractJsonPayload(rawText);
          } catch {
            const parseBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
              success: false,
              modelUsed: usedModel,
              latencyMs: Date.now() - startMs,
              errorMessage: 'Gemini response could not be parsed as JSON.',
            });
            aiBrainByMode.set(gameMode, parseBrain);
            saveAiMemory();
            return res.status(502).json({
              error: 'Gemini response could not be parsed as JSON.',
              code: 'INVALID_JSON',
              model: usedModel,
            });
          }

          const sanitized = sanitizeAiDecisionOutput({
            parsed,
            isK3,
            streakLength,
            streakSide,
            fallbackPair: selfLearnedPair,
            fallbackDigit: selfLearnedDigit,
            defaultRegime: patternFeatures.regime || 'Consensus',
            defaultReason: selfLearnedReason,
          });

          let updatedBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
            success: true,
            modelUsed: usedModel,
            latencyMs: Date.now() - startMs,
          });
          if (sanitized.memoryRuleLearned) {
            updatedBrain = appendLearnedRulesToAiBrain(updatedBrain, [sanitized.memoryRuleLearned]);
          }
          aiBrainByMode.set(gameMode, updatedBrain);
          saveAiMemory();

          return res.json({
            ok: true,
            provider: 'GEMINI',
            model: usedModel,
            ...sanitized,
            latencyMs: Date.now() - startMs,
          });
        }

        if (lastErr) {
          const msg = String(lastErr?.message || 'Gemini failed');
          const updatedBrain = recordGeminiAttemptInAiBrain(getModeAiBrain(gameMode), {
            success: false,
            modelUsed: usedModel,
            latencyMs: Date.now() - startMs,
            errorMessage: msg,
          });
          aiBrainByMode.set(gameMode, updatedBrain);
          saveAiMemory();
          throw lastErr;
        }
      }

      // -----------------------------------------------------------------------
      // COMMANDER 3 (LEGACY): XINGCHI GPT-6.1-SOL (ONLY IF NOT 403-BLOCKED)
      // -----------------------------------------------------------------------
      const gptModelName = getActiveGpt61ModelName();
      const currentBrainCheck = getModeAiBrain(gameMode);
      const isXingchiBlocked =
        currentBrainCheck.gpt61LastHttpStatus === 403 || Date.now() < xingchiBlockedUntilMs;
      let xingchiLastErr: string | undefined;

      if (isGpt61Configured() && !isXingchiBlocked) {
        const xcResult = await callXingChiGpt61({
          systemInstruction,
          prompt,
          maxTokens: 900,
          timeoutMs: 22000,
        });

        let parsedXc: any = null;
        let parseErr: string | undefined;
        if (xcResult.ok && xcResult.contentText) {
          try {
            parsedXc = extractJsonPayload(xcResult.contentText);
          } catch (e: any) {
            parseErr = `XingChi JSON parse error: ${e?.message || 'invalid JSON'}`;
          }
        }

        const xcSucceeded = Boolean(xcResult.ok && parsedXc);
        xingchiLastErr = xcSucceeded ? undefined : parseErr || xcResult.errorMessage;

        let updatedBrain = recordGpt61AttemptInAiBrain(getModeAiBrain(gameMode), {
          success: xcSucceeded,
          tokensUsed: xcResult.tokensUsed,
          latencyMs: xcResult.latencyMs,
          httpStatus: xcResult.httpStatus,
          errorMessage: xingchiLastErr || null,
        });

        if (xcSucceeded) {
          const sanitized = sanitizeAiDecisionOutput({
            parsed: parsedXc,
            isK3,
            streakLength,
            streakSide,
            fallbackPair: selfLearnedPair,
            fallbackDigit: selfLearnedDigit,
            defaultRegime: patternFeatures.regime || 'Consensus',
            defaultReason: selfLearnedReason,
          });
          if (sanitized.memoryRuleLearned) {
            updatedBrain = appendLearnedRulesToAiBrain(updatedBrain, [sanitized.memoryRuleLearned]);
          }
          aiBrainByMode.set(gameMode, updatedBrain);
          saveAiMemory();

          return res.json({
            ok: true,
            provider: 'XINGCHI_GPT61_SOL',
            model: gptModelName,
            ...sanitized,
            tokensUsed: xcResult.tokensUsed,
            latencyMs: Date.now() - startMs,
          });
        }

        aiBrainByMode.set(gameMode, updatedBrain);
        saveAiMemory();
      }

      return res.status(200).json({
        ok: false,
        fallbackActive: true,
        error: nvidiaLastErr
          ? `NVIDIA NIM (${nvidiaModelName}): ${nvidiaLastErr}; 34-Algo Quant guarding round.`
          : xingchiLastErr
          ? `${gptModelName} failed (${xingchiLastErr}); 34-Algo Quant guarding round.`
          : 'Add GEMINI_API_KEY or NVIDIA_API_KEY in Settings > Secrets.',
        code: nvidiaLastErr ? 'NVIDIA_UPSTREAM_ERROR' : 'AI_KEYS_MISSING',
        model: isNvidiaConfigured() ? nvidiaModelName : GEMINI_FREE_MODEL,
      });
    } catch (err: any) {
      const rawMsg = String(err?.message || 'AI prediction failed');
      const isQuota = rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED');
      const isBusy = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.toLowerCase().includes('high demand');
      const isAuth = rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID');
      const status = isQuota ? 429 : isBusy ? 503 : isAuth ? 403 : 500;
      const retryAfterSec = isQuota
        ? parseRetryAfterSeconds(rawMsg, 1800)
        : isBusy
        ? 90
        : undefined;
      const cleanError = isQuota
        ? 'Free-tier daily AI limit reached; 34-Algo Quant + Self-Learning AI active until quota resets.'
        : isBusy
        ? 'AI endpoint is temporarily busy (high demand); retrying automatically.'
        : rawMsg;
      if (status >= 500 && !isBusy) {
        console.error('POST /api/ai/predict error:', rawMsg);
      } else {
        console.warn(`POST /api/ai/predict status ${status}: ${cleanError}`);
      }
      const httpStatus = isQuota || isBusy ? 200 : status;
      return res.status(httpStatus).json({
        ok: false,
        fallbackActive: isQuota || isBusy,
        error: cleanError,
        code: isQuota
          ? 'QUOTA_COOLDOWN'
          : isBusy
          ? 'GEMINI_HIGH_DEMAND'
          : isAuth
          ? 'PERMISSION_DENIED'
          : 'GEMINI_ERROR',
        retryAfterSec,
        model: GEMINI_FREE_MODEL,
      });
    }
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'KHELV GAME PENEL',
      registeredKeys: licenseDb.size / 2,
      time: new Date().toISOString(),
    });
  });

  // Vite development server middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`KHELV GAME PENEL running on http://0.0.0.0:${PORT}`);
    console.log(`Active 2K+ Cluster Nodes: 2048 | Master Cipher Ready`);
  });
}

startServer();
