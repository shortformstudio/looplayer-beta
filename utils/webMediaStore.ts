/**
 * OPFS-backed media store (deliberation 11, candidate 2).
 *
 * Blob URLs die on page reload. The Origin Private File System survives:
 * takes are flushed to disk under relative paths, and the session manifest
 * (schema v2) references those paths — the .als precedent: a lightweight
 * manifest plus external media, managed by the storage layer.
 *
 * Native needs none of this — recordings already live in the app's
 * document/cache directories on disk. Every call here is a safe no-op when
 * OPFS is unavailable (degrade to the staging fallback, never to silence).
 */

function isOpfsAvailable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.storage?.getDirectory === "function"
  );
}

let rootPromise: Promise<FileSystemDirectoryHandle> | null = null;

function rootDir(): Promise<FileSystemDirectoryHandle> {
  if (!rootPromise) {
    rootPromise = navigator.storage.getDirectory();
  }
  return rootPromise;
}

/** Persist a blob at a relative path like "takes/loop-123.webm". */
export async function saveMedia(relPath: string, blob: Blob): Promise<boolean> {
  if (!isOpfsAvailable()) return false;
  try {
    const root = await rootDir();
    const parts = relPath.split("/").filter(Boolean);
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/** Read a persisted blob back (fresh Blob — re-materialize a URL from it). */
export async function loadMedia(relPath: string): Promise<Blob | null> {
  if (!isOpfsAvailable()) return null;
  try {
    const root = await rootDir();
    const fileHandle = await root.getFileHandle(relPath);
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

export async function deleteMedia(relPath: string): Promise<void> {
  if (!isOpfsAvailable()) return;
  try {
    const root = await rootDir();
    await root.removeEntry(relPath);
  } catch {
    /* already gone */
  }
}

/** Quota observability — the deliberation 11 falsifying evidence. */
export async function opfsUsage(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    if (est.usage === undefined || est.quota === undefined) return null;
    return { usage: est.usage, quota: est.quota };
  } catch {
    return null;
  }
}
