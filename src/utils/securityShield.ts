/**
 * KHELV GAME PENEL - RUNTIME SECURITY & ANTI-INSPECTION SHIELD
 * Protects application runtime against casual source inspection, context-menu cloning,
 * and keyboard DevTools shortcuts while preserving form inputs and normal navigation.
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

  const handleContextMenu = (e: MouseEvent) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // Block F12 DevTools
    if (e.key === 'F12') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block Ctrl+Shift+I / J / C / K (DevTools / Inspector / Console)
    if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block macOS Cmd+Option+I / J / C / U
    if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) {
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

  window.addEventListener('contextmenu', handleContextMenu);
  window.addEventListener('keydown', handleKeyDown, { capture: true });

  return () => {
    window.removeEventListener('contextmenu', handleContextMenu);
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    shieldInitialized = false;
  };
}
