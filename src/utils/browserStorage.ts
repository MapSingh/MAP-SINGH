const CURRENT_PREFIX = 'mapsingh_';
const LEGACY_PREFIX = 'atlasquiz_';

export function mapsinghStorageKey(suffix: string): string {
  return `${CURRENT_PREFIX}${suffix}`;
}

function legacyStorageKey(suffix: string): string {
  return `${LEGACY_PREFIX}${suffix}`;
}

export function readMigratedStorageItem(suffix: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const currentKey = mapsinghStorageKey(suffix);
    const current = window.localStorage.getItem(currentKey);
    if (current != null) return current;

    const legacyKey = legacyStorageKey(suffix);
    const legacy = window.localStorage.getItem(legacyKey);
    if (legacy == null) return null;

    window.localStorage.setItem(currentKey, legacy);
    window.localStorage.removeItem(legacyKey);
    return legacy;
  } catch {
    return null;
  }
}

export function writeMigratedStorageItem(suffix: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(mapsinghStorageKey(suffix), value);
    window.localStorage.removeItem(legacyStorageKey(suffix));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeMigratedStorageItem(suffix: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(mapsinghStorageKey(suffix));
    window.localStorage.removeItem(legacyStorageKey(suffix));
  } catch {
    // Ignore storage errors
  }
}
