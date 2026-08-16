/**
 * Flat key/value storage of sketch documents — native.
 *
 * One JSON file per sketch under the app's document directory, using the SDK
 * 57 expo-file-system API (File / Directory / Paths; the older one moved to
 * `expo-file-system/legacy`).
 *
 * Everything here is synchronous on purpose. The most important caller is the
 * AppState background flush, which has to finish before iOS suspends the
 * process — an async write that never resolves loses exactly the save that
 * matters most.
 *
 * The web build resolves fileStore.web.ts instead, which is backed by
 * localStorage: expo-file-system's web implementation has no synchronous
 * read/write, so the same code would silently save nothing.
 */

import { Directory, File, Paths } from 'expo-file-system';

export interface StoredDoc {
  id: string;
  text: string;
}

const dir = (): Directory => new Directory(Paths.document, 'freakbike', 'sketches');

function ensure(): Directory {
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

const fileFor = (id: string): File => new File(ensure(), `${id}.json`);

export function writeDoc(id: string, text: string): void {
  const f = fileFor(id);
  if (!f.exists) f.create();
  f.write(text);
}

export function readDoc(id: string): string | null {
  const f = fileFor(id);
  return f.exists ? f.textSync() : null;
}

export function removeDoc(id: string): void {
  const f = fileFor(id);
  if (f.exists) f.delete();
}

export function readAllDocs(): StoredDoc[] {
  const d = dir();
  if (!d.exists) return [];
  const out: StoredDoc[] = [];
  for (const entry of d.list()) {
    if (!(entry instanceof File)) continue;
    if (!entry.name.endsWith('.json') || entry.name.startsWith('.')) continue;
    try {
      out.push({ id: entry.name.replace(/\.json$/, ''), text: entry.textSync() });
    } catch {
      // Skip an unreadable file rather than failing the whole listing.
    }
  }
  return out;
}
