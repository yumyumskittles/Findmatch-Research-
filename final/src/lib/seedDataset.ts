import type { EvaluationQuery, FoundItem } from '../types';
import {
  asSystem,
  getAllEvaluationQueries,
  getAllFoundItems,
  getMeta,
  getNextItemId,
  saveEvaluationQuery,
  saveFoundItem,
  setMeta,
} from './db';
import { isFirebaseConfigured } from './firebase';

// The included CORe50 set, already processed (photos, AI fingerprints, text
// embeddings and test queries), so loading it takes seconds instead of minutes.
const SEED_URL = `${import.meta.env.BASE_URL}datasets/core50/seed.json`;
const SEEDED_FLAG = 'datasetSeeded';

interface SeedFile {
  version: number;
  name: string;
  items: FoundItem[];
  queries: EvaluationQuery[];
}

export interface SeedReport {
  itemsAdded: number;
  queriesAdded: number;
  skipped: number;
}

// Adds every dataset item that is not in the database yet (matched by its
// dataset key). Items get fresh IDs, and test queries are pointed at them.
export async function importIncludedDataset(onProgress?: (msg: string) => void): Promise<SeedReport> {
  onProgress?.('Loading the included dataset...');
  const res = await fetch(SEED_URL);
  if (!res.ok) throw new Error(`Could not load the included dataset (${res.status}).`);
  const seed = (await res.json()) as SeedFile;

  const existing = await getAllFoundItems();
  const byKey = new Map(existing.filter((i) => i.datasetKey).map((i) => [i.datasetKey as string, i.id]));
  const idMap = new Map<string, string>();
  const now = new Date().toISOString();
  let itemsAdded = 0;
  let skipped = 0;

  for (let i = 0; i < seed.items.length; i++) {
    const item = seed.items[i];
    const already = item.datasetKey ? byKey.get(item.datasetKey) : undefined;
    if (already) {
      idMap.set(item.id, already);
      skipped++;
      continue;
    }
    onProgress?.(`Adding found items (${i + 1}/${seed.items.length})...`);
    const id = await getNextItemId();
    await saveFoundItem({ ...item, id, createdAt: now, updatedAt: now, verificationStatus: 'available' });
    idMap.set(item.id, id);
    itemsAdded++;
  }

  const itemIds = new Set([...existing.map((i) => i.id), ...idMap.values()]);
  const queries = await getAllEvaluationQueries();
  const linked = new Set(queries.filter((q) => itemIds.has(q.expectedItemId)).map((q) => q.id));
  let queriesAdded = 0;
  for (const q of seed.queries) {
    const target = idMap.get(q.expectedItemId);
    if (!target) continue;
    if (linked.has(q.id)) {
      skipped++;
      continue;
    }
    await saveEvaluationQuery({ ...q, expectedItemId: target });
    queriesAdded++;
  }
  return { itemsAdded, queriesAdded, skipped };
}

// First run only: if the database has never been filled, load the included
// dataset. After that (even if an admin deletes everything) it is not reloaded.
// In Firebase mode this runs when an admin opens the app, since only admins write.
export async function autoLoadIncludedDataset(isAdmin: boolean): Promise<boolean> {
  if (isFirebaseConfigured && !isAdmin) return false;
  return asSystem(async () => {
    if (await getMeta(SEEDED_FLAG)) return false;
    // Not finished yet (first run, or an earlier load was cut off): add the
    // items that are still missing. Items already there are skipped.
    const report = await importIncludedDataset();
    await setMeta(SEEDED_FLAG, { at: new Date().toISOString() });
    return report.itemsAdded > 0 || report.queriesAdded > 0;
  });
}
