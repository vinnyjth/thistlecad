/**
 * Flat key/value storage of sketch documents — web.
 *
 * localStorage rather than expo-file-system: the web implementation of that
 * module has no synchronous read or write, so the native code path would
 * quietly persist nothing at all. The web build is the development preview,
 * and a preview where your work vanishes on reload is not much of one.
 */

import type { StoredDoc } from './fileStore';

const PREFIX = 'freakbike:sketch:';

const store = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Private browsing and blocked-storage modes throw on access.
    return null;
  }
};

export function writeDoc(id: string, text: string): void {
  store()?.setItem(PREFIX + id, text);
}

export function readDoc(id: string): string | null {
  return store()?.getItem(PREFIX + id) ?? null;
}

export function removeDoc(id: string): void {
  store()?.removeItem(PREFIX + id);
}

export function readAllDocs(): StoredDoc[] {
  const s = store();
  if (!s) return [];
  const out: StoredDoc[] = [];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const text = s.getItem(key);
    if (text !== null) out.push({ id: key.slice(PREFIX.length), text });
  }
  return out;
}

export type { StoredDoc };
