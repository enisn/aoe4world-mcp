import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { DatasetSnapshot } from '../domain/types.js';

export async function loadSnapshot(cacheFile: string): Promise<DatasetSnapshot | null> {
  try {
    const raw = await readFile(cacheFile, 'utf8');
    return JSON.parse(raw) as DatasetSnapshot;
  } catch {
    return null;
  }
}

export async function saveSnapshot(cacheFile: string, snapshot: DatasetSnapshot): Promise<void> {
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeFile(cacheFile, JSON.stringify(snapshot, null, 2), 'utf8');
}
