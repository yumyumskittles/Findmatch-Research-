import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { MAX_HIDDEN_DETAIL } from './fieldLimits';
import type {
  Claim,
  EvaluationQuery,
  FoundItem,
  ItemSecret,
  LostReport,
  SearchLogEntry,
  VerificationEvent,
} from '../types';
import { getFirestoreDb, isFirebaseConfigured } from './firebase';
import { logEvent } from './itemStatus';

// ---------------------------------------------------------------------------
// Storage
//   Firebase mode : Firestore collections foundItems, searchLogs, verifications, meta
//   Local mode    : the same records kept in the browser's IndexedDB
// ---------------------------------------------------------------------------
const ITEMS = 'foundItems';
const LOGS = 'searchLogs';
const VERIFICATIONS = 'verifications';
const EVAL_QUERIES = 'evalQueries';
const CLAIMS = 'claims';
const SECRETS = 'itemSecrets';
const REPORTS = 'lostReports';

const LOCAL_DB = 'findmatch_local';
const ACCOUNTS = 'accounts';
const LOCAL_STORES = [ITEMS, LOGS, VERIFICATIONS, EVAL_QUERIES, ACCOUNTS, 'meta', CLAIMS, SECRETS, REPORTS];

// Local Mode: opens the browser database (IndexedDB).
function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LOCAL_DB, 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of LOCAL_STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local database'));
  });
}

// Local Mode: runs one read or write on the browser database.
async function localRequest<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    req.onerror = () => reject(req.error ?? new Error('Local database error'));
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Local database error'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Local database write was aborted'));
    };
  });
}

// Who is signed in right now. Only admins may add, change or delete found items,
// test queries and stored records; users and guests can only read them.
export type DbWriter = 'admin' | 'user' | 'guest' | null;
let currentWriter: DbWriter = null;
let currentEmail = '';

// Remembers who is logged in (admin, user or guest) so writes can be checked.
export function setDbWriter(writer: DbWriter, email = ''): void {
  currentWriter = writer;
  currentEmail = email.trim().toLowerCase();
}

// Stops the action unless a real account (not a guest) is logged in.
function requireAccount(): void {
  if (currentWriter !== 'admin' && currentWriter !== 'user') {
    throw new Error('Log in with an account to do this.');
  }
}

// Reads every record in a collection where one field equals a value.
async function readWhere<T>(name: string, field: string, value: string): Promise<T[]> {
  if (isFirebaseConfigured) {
    const snap = await getDocs(query(collection(getFirestoreDb(), name), where(field, '==', value)));
    return snap.docs.map((d) => d.data() as T);
  }
  const all = await localRequest<T[]>(name, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  return all.filter((r) => (r as Record<string, unknown>)[field] === value);
}

// Reads one record by its ID.
async function readOne<T>(name: string, id: string): Promise<T | null> {
  if (isFirebaseConfigured) {
    const snap = await getDoc(doc(getFirestoreDb(), name, id));
    return snap.exists() ? (snap.data() as T) : null;
  }
  const rec = await localRequest<T | undefined>(name, 'readonly', (s) => s.get(id) as IDBRequest<T | undefined>);
  return rec ?? null;
}

export const ADMIN_ONLY_MESSAGE = 'Only admins can change the database.';

// Local Mode only: lets the app itself load the included dataset on first run,
// before anyone has logged in. Firebase mode ignores this (its rules still apply).
let systemWrites = false;

// Runs an automatic task (like loading the dataset) with admin write rights.
export async function asSystem<T>(fn: () => Promise<T>): Promise<T> {
  if (isFirebaseConfigured) return fn();
  systemWrites = true;
  try {
    return await fn();
  } finally {
    systemWrites = false;
  }
}

// Stops the action unless an admin is logged in.
function requireAdmin(): void {
  if (currentWriter !== 'admin' && !systemWrites) throw new Error(ADMIN_ONLY_MESSAGE);
}

// Reads an app setting (for example, whether the dataset was loaded).
export async function getMeta<T>(id: string): Promise<T | null> {
  return readOne<T>('meta', id);
}

// Saves an app setting.
export async function setMeta(id: string, value: Record<string, unknown>): Promise<void> {
  requireAdmin();
  await writeOne('meta', { ...value, id });
}

// Reads every record in a collection (Firestore or the browser database).
async function readAll<T>(name: string): Promise<T[]> {
  if (isFirebaseConfigured) {
    const snap = await getDocs(collection(getFirestoreDb(), name));
    return snap.docs.map((d) => d.data() as T);
  }
  return localRequest<T[]>(name, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

// Saves one record (creates or replaces it).
async function writeOne<T extends { id: string }>(name: string, value: T): Promise<void> {
  if (isFirebaseConfigured) {
    await setDoc(doc(getFirestoreDb(), name, value.id), value);
    return;
  }
  await localRequest(name, 'readwrite', (s) => s.put(value));
}

// Deletes one record.
async function deleteOne(name: string, id: string): Promise<void> {
  if (isFirebaseConfigured) {
    await deleteDoc(doc(getFirestoreDb(), name, id));
    return;
  }
  await localRequest(name, 'readwrite', (s) => s.delete(id));
}

// Deletes every record in a collection.
async function clearAll(name: string): Promise<void> {
  if (isFirebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await getDocs(collection(db, name));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return;
  }
  await localRequest(name, 'readwrite', (s) => s.clear());
}

// All found items, sorted by item ID (used by Browse and Search).
export async function getAllFoundItems(): Promise<FoundItem[]> {
  const items = await readAll<FoundItem>(ITEMS);
  return items.sort((a, b) => a.id.localeCompare(b.id));
}

// Admin only: saves a found item.
export async function saveFoundItem(item: FoundItem): Promise<void> {
  requireAdmin();
  await writeOne(ITEMS, item);
}

// The one change a signed-in user may make to an item: flag it as claimed.
// Nothing else about the item is touched.
// It also adds a 'request sent' line to the item's public log.
async function flagItemClaimed(item: FoundItem, requestedAt: string): Promise<void> {
  const history = [...(item.history || []), logEvent('requested', requestedAt)];
  if (isFirebaseConfigured) {
    await updateDoc(doc(getFirestoreDb(), ITEMS, item.id), {
      verificationStatus: 'pending_verification',
      verificationRequestedAt: item.verificationRequestedAt || requestedAt,
      history,
    });
    return;
  }
  const fresh = await readOne<FoundItem>(ITEMS, item.id);
  if (!fresh) throw new Error('This item is no longer in the database.');
  await writeOne(ITEMS, {
    ...fresh,
    verificationStatus: 'pending_verification',
    verificationRequestedAt: fresh.verificationRequestedAt || requestedAt,
    history: [...(fresh.history || []), logEvent('requested', requestedAt)],
  });
}

// Student: 'This is mine' - files a claim and marks the item Pending Verification.
const claimsInFlight = new Set<string>();

export async function submitClaim(itemId: string, answer: string): Promise<Claim> {
  requireAccount();
  const key = `${currentEmail}::${itemId}`;
  if (claimsInFlight.has(key)) throw new Error('Your request is already being sent.');
  claimsInFlight.add(key);
  try {
    return await submitClaimOnce(itemId, answer);
  } finally {
    claimsInFlight.delete(key);
  }
}

async function submitClaimOnce(itemId: string, answer: string): Promise<Claim> {
  const cleanAnswer = answer.trim();
  if (cleanAnswer.length < 3) {
    throw new Error('Describe something about the item that is not shown in the photo.');
  }
  const item = await readOne<FoundItem>(ITEMS, itemId);
  if (!item) throw new Error('This item is no longer in the database.');
  if (item.verificationStatus === 'returned') {
    throw new Error('This item has already been returned to its owner.');
  }
  if (item.verificationStatus === 'approved') {
    throw new Error('Staff already verified this item\'s owner.');
  }
  const mine = await readWhere<Claim>(CLAIMS, 'claimantEmail', currentEmail);
  if (mine.some((c) => c.itemId === itemId && c.status === 'pending')) {
    throw new Error('You already sent a request for this item. Staff will review it.');
  }
  const now = new Date().toISOString();
  const claim: Claim = {
    id: `CL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId,
    claimantEmail: currentEmail,
    answer: cleanAnswer.slice(0, 500),
    createdAt: now,
    status: 'pending',
  };
  await writeOne(CLAIMS, claim);
  await flagItemClaimed(item, now);
  return claim;
}

// The logged-in student's own claims.
export async function getMyClaims(): Promise<Claim[]> {
  if (!currentEmail || (currentWriter !== 'admin' && currentWriter !== 'user')) return [];
  const mine = await readWhere<Claim>(CLAIMS, 'claimantEmail', currentEmail);
  return mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Admin: every claim, for the Claims section.
export async function getAllClaims(): Promise<Claim[]> {
  requireAdmin();
  const all = await readAll<Claim>(CLAIMS);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Approve: the item goes back to its owner and every other open claim on it is
// rejected. Reject: the item becomes available again unless others still wait.
export async function decideClaim(claimId: string, approve: boolean): Promise<void> {
  requireAdmin();
  const claim = await readOne<Claim>(CLAIMS, claimId);
  if (!claim) throw new Error('This claim no longer exists.');
  if (claim.status !== 'pending') throw new Error('This claim was already decided.');
  const now = new Date().toISOString();
  const decided = { decidedBy: currentEmail, decidedAt: now };
  const others = (await readWhere<Claim>(CLAIMS, 'itemId', claim.itemId)).filter(
    (c) => c.id !== claim.id && c.status === 'pending',
  );
  const item = await readOne<FoundItem>(ITEMS, claim.itemId);
  await writeOne(CLAIMS, { ...claim, status: approve ? 'approved' : 'rejected', ...decided });
  if (approve) {
    for (const o of others) await writeOne(CLAIMS, { ...o, status: 'rejected', ...decided });
    if (item) {
      await writeOne(ITEMS, {
        ...item,
        verificationStatus: 'approved',
        approvedAt: now,
        updatedAt: now,
        history: [...(item.history || []), logEvent('approved', now)],
      });
    }
  } else if (item) {
    const history = [...(item.history || []), logEvent('rejected', now)];
    const stillWaiting = others.length > 0 || item.verificationStatus !== 'pending_verification';
    await writeOne(ITEMS, {
      ...item,
      ...(stillWaiting ? {} : { verificationStatus: 'available' as const, verificationRequestedAt: undefined }),
      updatedAt: now,
      history,
    });
  }
}

// Admin: makes an item available again. Requests still open or approved on it
// are marked not approved, so no student is told to collect an item that is
// open to others again.
export async function reopenItem(itemId: string): Promise<void> {
  requireAdmin();
  const item = await readOne<FoundItem>(ITEMS, itemId);
  if (!item) throw new Error('This item is no longer in the database.');
  const now = new Date().toISOString();
  const claims = await readWhere<Claim>(CLAIMS, 'itemId', itemId);
  for (const c of claims) {
    if (c.status === 'pending' || c.status === 'approved') {
      await writeOne(CLAIMS, { ...c, status: 'rejected', decidedBy: currentEmail, decidedAt: now });
    }
  }
  await writeOne(ITEMS, {
    ...item,
    verificationStatus: 'available',
    verificationRequestedAt: undefined,
    approvedAt: undefined,
    returnedAt: undefined,
    updatedAt: now,
    history: [...(item.history || []), logEvent('reopened', now)],
  });
}

// Admin: the verified owner collected the item at the SSC Office.
export async function markItemReturned(itemId: string): Promise<void> {
  requireAdmin();
  const item = await readOne<FoundItem>(ITEMS, itemId);
  if (!item) throw new Error('This item is no longer in the database.');
  if (item.verificationStatus !== 'approved') throw new Error('Only approved items can be marked as returned.');
  const now = new Date().toISOString();
  await writeOne(ITEMS, {
    ...item,
    verificationStatus: 'returned',
    returnedAt: now,
    updatedAt: now,
    history: [...(item.history || []), logEvent('returned', now)],
  });
}

// Admin: deletes every claim.
export async function clearAllClaims(): Promise<void> {
  requireAdmin();
  await clearAll(CLAIMS);
  // With the claims gone, items waiting on a claim are available again.
  const items = await readAll<FoundItem>(ITEMS);
  for (const item of items.filter((i) => i.verificationStatus === 'pending_verification')) {
    await writeOne(ITEMS, { ...item, verificationStatus: 'available', verificationRequestedAt: undefined });
  }
}

// Admin: the hidden detail and private photo of one item.
export async function getItemSecret(id: string): Promise<ItemSecret | null> {
  requireAdmin();
  return readOne<ItemSecret>(SECRETS, id);
}

// Admin: every item's hidden detail and private photo.
export async function getAllItemSecrets(): Promise<ItemSecret[]> {
  requireAdmin();
  return readAll<ItemSecret>(SECRETS);
}

// Admin: saves an item's hidden detail and private photo (admins only can read them).
export async function saveItemSecret(secret: ItemSecret): Promise<void> {
  requireAdmin();
  const clean: ItemSecret = { id: secret.id };
  if (secret.hiddenDetail?.trim()) clean.hiddenDetail = secret.hiddenDetail.trim().slice(0, MAX_HIDDEN_DETAIL);
  if (secret.privatePhoto) clean.privatePhoto = secret.privatePhoto;
  if (!clean.hiddenDetail && !clean.privatePhoto) {
    await deleteOne(SECRETS, secret.id);
    return;
  }
  await writeOne(SECRETS, clean);
}

// Saves a student's missing-item report.
export async function saveLostReport(report: LostReport): Promise<void> {
  requireAccount();
  if (currentWriter !== 'admin' && report.ownerEmail !== currentEmail) {
    throw new Error('You can only change your own lost reports.');
  }
  await writeOne(REPORTS, report);
}

// Admin flags an item as a possible match for a report and asks the owner to
// come to the SSC Office by a deadline. The owner sees it as a pop-up.
export async function sendPickupNotice(reportId: string, itemId: string, deadline: string): Promise<LostReport> {
  requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new Error('Choose a deadline date.');
  if (deadline < new Date().toISOString().slice(0, 10)) throw new Error('The deadline cannot be in the past.');
  const report = await readOne<LostReport>(REPORTS, reportId);
  if (!report) throw new Error('This lost report no longer exists.');
  const item = await readOne<FoundItem>(ITEMS, itemId);
  if (!item) throw new Error(`Found item ${itemId} is not in the database.`);
  if (item.verificationStatus === 'returned') throw new Error(`${itemId} has already been returned to its owner.`);
  if (item.verificationStatus === 'approved') throw new Error(`${itemId} is already approved for its owner.`);
  const updated: LostReport = {
    ...report,
    pickupNotice: { itemId, deadline, sentAt: new Date().toISOString(), sentBy: currentEmail || 'admin' },
  };
  delete updated.pickupNoticeSeenAt;
  await writeOne(REPORTS, updated);
  return updated;
}

// Student: records that they closed the SSC Office pop-up.
export async function markPickupNoticeSeen(report: LostReport): Promise<void> {
  requireAccount();
  if (report.ownerEmail !== currentEmail) return;
  await writeOne(REPORTS, { ...report, pickupNoticeSeenAt: new Date().toISOString() });
}

// The logged-in student's own missing-item reports.
export async function getMyLostReports(): Promise<LostReport[]> {
  if (!currentEmail || (currentWriter !== 'admin' && currentWriter !== 'user')) return [];
  const mine = await readWhere<LostReport>(REPORTS, 'ownerEmail', currentEmail);
  return mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Admin: reports that are still open (checked when new items are added).
export async function getOpenLostReports(): Promise<LostReport[]> {
  requireAdmin();
  return readWhere<LostReport>(REPORTS, 'status', 'open');
}

// Admin: every missing-item report.
export async function getAllLostReports(): Promise<LostReport[]> {
  requireAdmin();
  return readAll<LostReport>(REPORTS);
}

// Deletes a missing-item report (its owner or an admin).
export async function deleteLostReport(report: LostReport): Promise<void> {
  requireAccount();
  if (currentWriter !== 'admin' && report.ownerEmail !== currentEmail) {
    throw new Error('You can only delete your own lost reports.');
  }
  await deleteOne(REPORTS, report.id);
}

// Admin: deletes every missing-item report.
export async function clearAllLostReports(): Promise<void> {
  requireAdmin();
  await clearAll(REPORTS);
}

// Deleting an item also removes claims still waiting on it (there is nothing
// left to review). Approved and rejected claims stay as the student's history.
export async function deleteFoundItem(id: string): Promise<void> {
  requireAdmin();
  await deleteOne(ITEMS, id);
  await deleteOne(SECRETS, id);
  const claims = await readWhere<Claim>(CLAIMS, 'itemId', id);
  for (const c of claims) {
    if (c.status === 'pending') await deleteOne(CLAIMS, c.id);
  }
}

// Admin: gives the next item ID (FI-001, FI-002, ...) using a counter.
export async function getNextItemId(): Promise<string> {
  requireAdmin();
  let next: number;
  if (isFirebaseConfigured) {
    const db = getFirestoreDb();
    const counterRef = doc(db, 'meta', 'itemCounter');
    next = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const current = snap.exists() ? Number(snap.data().next) || 1 : 1;
      tx.set(counterRef, { next: current + 1 });
      return current;
    });
  } else {
    const db = await openLocalDb();
    next = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(['meta', ITEMS], 'readwrite');
      const meta = tx.objectStore('meta');
      const itemsStore = tx.objectStore(ITEMS);
      let value = 1;
      const getReq = meta.get('itemCounter');
      getReq.onsuccess = () => {
        const stored = getReq.result as { id: string; next: number } | undefined;
        value = stored ? Number(stored.next) || 1 : 1;
        const keysReq = itemsStore.getAllKeys();
        keysReq.onsuccess = () => {
          const used = new Set((keysReq.result as string[]).map(String));
          while (used.has(`FI-${String(value).padStart(3, '0')}`)) value++;
          meta.put({ id: 'itemCounter', next: value + 1 });
        };
      };
      tx.oncomplete = () => {
        db.close();
        resolve(value);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not create a new item ID'));
      };
    });
  }
  return `FI-${String(next).padStart(3, '0')}`;
}

// Admin: every saved search (for the Evaluation page).
export async function getAllSearchLogs(): Promise<SearchLogEntry[]> {
  const logs = await readAll<SearchLogEntry>(LOGS);
  return logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

// Saves a record of one search and its ranked results.
export async function saveSearchLog(entry: SearchLogEntry): Promise<void> {
  await writeOne(LOGS, entry);
}

// Admin: deletes every search record.
export async function clearAllSearchLogs(): Promise<void> {
  requireAdmin();
  await clearAll(LOGS);
}

// Saves what a user did with a result (for example, 'not mine').
export async function saveVerificationEvent(event: VerificationEvent): Promise<void> {
  await writeOne(VERIFICATIONS, event);
}

// Admin: every saved result decision.
export async function getAllVerificationEvents(): Promise<VerificationEvent[]> {
  const events = await readAll<VerificationEvent>(VERIFICATIONS);
  return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export interface AccountRecord {
  id: string;
  email: string;
  role?: 'user' | 'admin';
  salt?: string;
  passwordHash?: string;
  createdAt: string;
  createdBy?: string;
  removed?: boolean;
}

// Reads one account record by email.
export async function getAccount(email: string): Promise<AccountRecord | null> {
  if (isFirebaseConfigured) {
    const snap = await getDoc(doc(getFirestoreDb(), ACCOUNTS, email));
    return snap.exists() ? (snap.data() as AccountRecord) : null;
  }
  const rec = await localRequest<AccountRecord | undefined>(ACCOUNTS, 'readonly', (s) =>
    s.get(email) as IDBRequest<AccountRecord | undefined>,
  );
  return rec ?? null;
}

// Saves an account record (admin needed to make admins or remove accounts).
export async function saveAccount(rec: AccountRecord): Promise<void> {
  if (rec.role === 'admin' || rec.removed) requireAdmin();
  await writeOne(ACCOUNTS, rec);
}

// Every account record, sorted by email.
export async function getAllAccounts(): Promise<AccountRecord[]> {
  const all = await readAll<AccountRecord>(ACCOUNTS);
  return all.sort((a, b) => a.email.localeCompare(b.email));
}

// Admin: deletes an account record.
export async function deleteAccount(email: string): Promise<void> {
  requireAdmin();
  await deleteOne(ACCOUNTS, email);
}

// Admin: deletes every found item.
export async function clearAllFoundItems(): Promise<void> {
  // The ID counter is kept, so new items never reuse an old FI- number that
  // a saved test query may still point to.
  requireAdmin();
  await clearAll(ITEMS);
  await clearAll(SECRETS);
}

// Admin: deletes every saved result decision.
export async function clearAllVerificationEvents(): Promise<void> {
  requireAdmin();
  await clearAll(VERIFICATIONS);
}

// Admin: every test search for the Evaluation page.
export async function getAllEvaluationQueries(): Promise<EvaluationQuery[]> {
  const queries = await readAll<EvaluationQuery>(EVAL_QUERIES);
  return queries.sort((a, b) => a.id.localeCompare(b.id));
}

// Admin: saves one test search.
export async function saveEvaluationQuery(query: EvaluationQuery): Promise<void> {
  requireAdmin();
  await writeOne(EVAL_QUERIES, query);
}

// Admin: deletes one test search.
export async function deleteEvaluationQuery(id: string): Promise<void> {
  requireAdmin();
  await deleteOne(EVAL_QUERIES, id);
}

// Admin: deletes every test search.
export async function clearEvaluationQueries(): Promise<void> {
  requireAdmin();
  await clearAll(EVAL_QUERIES);
}

// ---------------------------------------------------------------------------
// Score cache (always in the browser's IndexedDB). It only stores computed
// embeddings/scores so repeat searches are instant and identical.
// ---------------------------------------------------------------------------
const CACHE_DB = 'findmatch_cache';
const CACHE_STORE = 'cache';

// Opens the browser cache that stores AI results so repeat searches are fast.
function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CACHE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local cache'));
  });
}

// Runs one read or write on the AI result cache.
async function withCache<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, mode);
    const req = fn(tx.objectStore(CACHE_STORE));
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    req.onerror = () => reject(req.error ?? new Error('Local cache error'));
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Local cache error'));
    };
  });
}

// Reads a saved AI result.
export async function getCacheValue<T>(key: string): Promise<T | null> {
  try {
    const rec = await withCache<{ key: string; value: T } | undefined>('readonly', (s) =>
      s.get(key),
    );
    return rec ? rec.value : null;
  } catch {
    return null;
  }
}

// Saves an AI result.
export async function setCacheValue<T>(key: string, value: T): Promise<void> {
  try {
    await withCache('readwrite', (s) => s.put({ key, value }));
  } catch {
    // A full or blocked cache must never break a search.
  }
}

// Deletes every saved AI result.
export async function clearScoreCache(): Promise<void> {
  try {
    await withCache('readwrite', (s) => s.clear());
  } catch {
    // ignore
  }
}
