import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  mapsinghStorageKey,
  readMigratedStorageItem,
  removeMigratedStorageItem,
  writeMigratedStorageItem,
} from './browserStorage';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const ORIGINAL_WINDOW = globalThis.window;

afterEach(() => {
  if (ORIGINAL_WINDOW === undefined) {
    // @ts-expect-error test cleanup
    delete globalThis.window;
  } else {
    globalThis.window = ORIGINAL_WINDOW;
  }
});

function installStorage(): MemoryStorage {
  const localStorage = new MemoryStorage();
  globalThis.window = { localStorage } as unknown as Window & typeof globalThis;
  return localStorage;
}

describe('browserStorage migration', () => {
  it('reads a MapSingh key when it already exists', () => {
    const storage = installStorage();
    storage.setItem(mapsinghStorageKey('lang'), 'hi');
    storage.setItem('atlasquiz_lang', 'en');
    assert.equal(readMigratedStorageItem('lang'), 'hi');
  });

  it('moves a leftover legacy key onto the MapSingh key', () => {
    const storage = installStorage();
    storage.setItem('atlasquiz_lang', 'hi');
    assert.equal(readMigratedStorageItem('lang'), 'hi');
    assert.equal(storage.getItem('mapsingh_lang'), 'hi');
    assert.equal(storage.getItem('atlasquiz_lang'), null);
  });

  it('writes only the MapSingh key and clears the old key', () => {
    const storage = installStorage();
    storage.setItem('atlasquiz_coach_messages_v1', '[]');
    writeMigratedStorageItem('coach_messages_v1', '[{"id":"1"}]');
    assert.equal(storage.getItem('mapsingh_coach_messages_v1'), '[{"id":"1"}]');
    assert.equal(storage.getItem('atlasquiz_coach_messages_v1'), null);
  });

  it('removes both current and leftover keys', () => {
    const storage = installStorage();
    storage.setItem('mapsingh_guest_profile_v1', '{}');
    storage.setItem('atlasquiz_guest_profile_v1', '{}');
    removeMigratedStorageItem('guest_profile_v1');
    assert.equal(storage.getItem('mapsingh_guest_profile_v1'), null);
    assert.equal(storage.getItem('atlasquiz_guest_profile_v1'), null);
  });
});
