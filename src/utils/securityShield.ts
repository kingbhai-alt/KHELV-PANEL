/**
 * KHELV GAME PENEL - RUNTIME SECURITY & ANTI-TAMPER / ANTI-INSPECTION SHIELD
 * Protects application runtime against unauthorized source inspection, context-menu cloning,
 * keyboard DevTools shortcuts, DOM tampering, console scraping, and debugger attaches.
 */

let shieldInitialized = false;

export function initRuntimeSecurityShield(): () => void {
  if (typeof window === 'undefined' || shieldInitialized) {
    return () => {};
  }
  shieldInitialized = true;

  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || target.isContentEditable;
  };

  // 1. Disable Right-Click Context Menu (except input elements)
  const handleContextMenu = (e: MouseEvent) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // 2. Block DevTools, Inspect, View Source, and Save Page Shortcuts
  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // Block F12 (Standard DevTools)
    if (e.key === 'F12') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block Ctrl+Shift+I / J / C / K / E (DevTools / Console / Inspector / Network)
    if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K' || key === 'E')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block macOS Cmd+Option+I / J / C / U / K
    if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U' || key === 'K')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block View Source (Ctrl+U / Cmd+U) and Save Page (Ctrl+S / Cmd+S)
    if (ctrlOrMeta && (key === 'U' || key === 'S')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  };

  // 3. Prevent Dragging Images and Links to Desktop (anti-cloning)
  const handleDragStart = (e: DragEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName.toLowerCase() === 'img' || target.tagName.toLowerCase() === 'a')) {
      e.preventDefault();
    }
  };

  // 4. Console Telemetry & Data Scraping Neutralizer
  // Neutralizes console logging of internal prediction models & server responses in production
  try {
    const noop = () => {};
    const originalConsole = {
      log: console.log,
      warn: console.warn,
      error: console.error,
    };

    if (process.env.NODE_ENV === 'production' || !window.location.search.includes('debug=1')) {
      console.log = noop;
      console.info = noop;
      console.debug = noop;
      console.table = noop;
      console.dir = noop;
      // Allow minimal error logging without revealing proprietary weights
      console.warn = (...args: any[]) => {
        if (typeof args[0] === 'string' && args[0].includes('KHELV_SHIELD')) return;
        noop();
      };
    }
  } catch {
    // Ignore console override restriction
  }

  // 5. Anti-Debugger Interceptor Loop
  // If an attacker attaches an unauthorized browser debugger, this loop creates
  // execution halts to deter reverse engineering of proprietary algorithms.
  let debuggerInterval: any = null;
  if (typeof window !== 'undefined' && !window.location.search.includes('debug=1')) {
    debuggerInterval = setInterval(() => {
      const start = performance.now();
      // eslint-disable-next-line no-eval
      try {
        const check = new Function('debugger');
        check();
      } catch {}
      const elapsed = performance.now() - start;
      if (elapsed > 100) {
        // DevTools breakpoint pause detected
        try {
          sessionStorage.setItem('khelv_tamper_flag', '1');
        } catch {}
      }
    }, 2500);
  }

  window.addEventListener('contextmenu', handleContextMenu, { capture: true });
  window.addEventListener('keydown', handleKeyDown, { capture: true });
  window.addEventListener('dragstart', handleDragStart, { capture: true });

  return () => {
    window.removeEventListener('contextmenu', handleContextMenu);
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('dragstart', handleDragStart, { capture: true });
    if (debuggerInterval) clearInterval(debuggerInterval);
    shieldInitialized = false;
  };
}

export function isSecurityShieldActive(): boolean {
  return shieldInitialized;
}
