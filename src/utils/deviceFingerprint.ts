/**
 * KHELV GAME PENEL - HARDWARE DEVICE FINGERPRINTING & ANTI-CLONE ATTESTATION
 * Generates a deterministic hardware/browser fingerprint + hardware signature
 * to strictly enforce 1-Key = 1-Hardware-Device locking.
 */

async function sha256Hex(str: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const msgUint8 = new TextEncoder().encode(str);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgUint8);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below
    }
  }

  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

function getCanvasHardwareHash(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'NO_CANVAS_2D';
    ctx.textBaseline = 'top';
    ctx.font = '14px "Outfit", Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 240, 60);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('KHELV-HW-LOCK-2026', 6, 8);
    ctx.fillStyle = 'rgba(16,185,129,0.75)';
    ctx.beginPath();
    ctx.arc(190, 30, 18, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'CANVAS_ERR';
  }
}

async function readIdbAnchor(): Promise<string | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return null;
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open('khelv_hw_vault_v1', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('anchors')) {
          db.createObjectStore('anchors');
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('anchors', 'readonly');
          const store = tx.objectStore('anchors');
          const getReq = store.get('hw_uuid');
          getReq.onsuccess = () => {
            db.close();
            resolve(typeof getReq.result === 'string' ? getReq.result : null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbAnchor(val: string): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open('khelv_hw_vault_v1', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('anchors')) {
          db.createObjectStore('anchors');
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('anchors', 'readwrite');
          tx.objectStore('anchors').put(val, 'hw_uuid');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getPersistentHardwareAnchor(pureHwDigest: string): Promise<string> {
  if (typeof window === 'undefined') return 'SERVER-DEVICE-NODE';
  const STORAGE_KEY = 'jujutsu_hw_persistent_uuid';
  let stored = '';
  try {
    stored = localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    stored = '';
  }

  if (!stored) {
    const fromIdb = await readIdbAnchor();
    if (fromIdb) {
      stored = fromIdb;
      try {
        localStorage.setItem(STORAGE_KEY, stored);
      } catch {}
    }
  }

  if (!stored) {
    // Deterministic hardware-derived anchor so clearing storage on the same physical device yields the exact same ID!
    stored = `KLP-HW-${pureHwDigest.slice(0, 12).toUpperCase()}`;
    try {
      localStorage.setItem(STORAGE_KEY, stored);
    } catch {}
    await writeIdbAnchor(stored);
  } else {
    // Sync to IndexedDB vault for resilience
    writeIdbAnchor(stored).catch(() => {});
  }

  return stored;
}

/**
 * Collects hardware signals:
 * Canvas 2D rasterization, WebGL vendor/renderer, Screen, Color Depth, Pixel Ratio,
 * CPU Concurrency, Device Memory, Touch Points, Platform, Language, Timezone.
 */
export async function getDeviceFingerprint(): Promise<{
  deviceId: string;
  shortId: string;
  hardwareSig: string;
  deviceLabel: string;
  platform: string;
  browser: string;
}> {
  if (typeof window === 'undefined') {
    return {
      deviceId: 'DEV-NODE-SERVER-HOST',
      shortId: 'DEV-SRV',
      hardwareSig: 'HWSIG-SERVER-HOST',
      deviceLabel: 'Host Server',
      platform: 'Linux',
      browser: 'Node.js',
    };
  }

  const nav = window.navigator;
  const scr = window.screen;

  let glRenderer = 'STANDARD_GPU';
  let glVendor = 'STANDARD_VENDOR';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = (gl as any).getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        glRenderer = (gl as any).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || 'WEBGL';
        glVendor = (gl as any).getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || 'VENDOR';
      }
    }
  } catch {
    // Ignore canvas errors
  }

  const canvasHash = getCanvasHardwareHash();

  // Pure hardware signature (cannot be cloned just by copying localStorage to another device)
  const pureHwRaw = [
    nav.platform || '',
    nav.language || '',
    `${scr.width}x${scr.height}x${scr.colorDepth}x${window.devicePixelRatio || 1}`,
    nav.hardwareConcurrency || 4,
    (nav as any).deviceMemory || 8,
    nav.maxTouchPoints || 0,
    glVendor,
    glRenderer,
    canvasHash,
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  ].join('||');

  const pureHwHash = await sha256Hex(pureHwRaw);
  const hardwareSig = `HWSIG-${pureHwHash.slice(0, 24).toUpperCase()}`;

  const persistentId = await getPersistentHardwareAnchor(pureHwHash);

  const hardwareRaw = [
    persistentId,
    nav.userAgent || '',
    nav.platform || '',
    nav.language || '',
    scr.width + 'x' + scr.height + 'x' + scr.colorDepth,
    nav.hardwareConcurrency || 4,
    (nav as any).deviceMemory || 8,
    glRenderer,
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  ].join('||');

  const fullHash = await sha256Hex(hardwareRaw);
  const part1 = fullHash.substring(0, 4).toUpperCase();
  const part2 = fullHash.substring(4, 8).toUpperCase();
  const part3 = fullHash.substring(8, 12).toUpperCase();
  const part4 = fullHash.substring(12, 16).toUpperCase();

  const deviceId = `DEV-${part1}-${part2}-${part3}-${part4}`;
  const shortId = `DEV-${part1}-${part2}`;

  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  const platform = /iPhone|iPad/i.test(nav.userAgent)
    ? 'Apple iOS'
    : /Android/i.test(nav.userAgent)
    ? 'Android Mobile'
    : /Windows/i.test(nav.userAgent)
    ? 'Windows PC'
    : /Macintosh/i.test(nav.userAgent)
    ? 'macOS'
    : 'Linux Workstation';

  const browser = /Edg/i.test(nav.userAgent)
    ? 'Edge'
    : /Chrome/i.test(nav.userAgent)
    ? 'Chrome'
    : /Firefox/i.test(nav.userAgent)
    ? 'Firefox'
    : /Safari/i.test(nav.userAgent)
    ? 'Safari'
    : 'Browser';

  const deviceLabel = `${platform} (${isMobile ? 'Mobile' : 'Desktop'}) - ${browser}`;

  return {
    deviceId,
    shortId,
    hardwareSig,
    deviceLabel,
    platform,
    browser,
  };
}
