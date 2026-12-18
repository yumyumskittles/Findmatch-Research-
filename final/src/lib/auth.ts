import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirebaseApp, getSecondaryFirebaseApp, isFirebaseConfigured } from './firebase';
import {
  deleteAccount,
  getAccount,
  getAllAccounts,
  saveAccount,
  type AccountRecord,
} from './db';

export type Role = 'user' | 'admin';

export interface SessionUser {
  uid: string;
  email: string;
  role: Role;
  isGuest?: boolean;
}

export const GUEST_LABEL = 'Guest';
const GUEST_KEY = 'findmatch_guest';

// The session object used for a guest (search and browse only).
function guestSession(uid = 'guest'): SessionUser {
  return { uid, email: GUEST_LABEL, role: 'user', isGuest: true };
}

// Developer (admin) accounts: any account whose email is listed here.
// Set VITE_ADMIN_EMAILS in .env as a comma-separated list.
const ADMIN_EMAILS = String(import.meta.env.VITE_ADMIN_EMAILS || 'bccresearchadmin@usjr.edu.ph')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export const MIN_PASSWORD_LENGTH = 6;
const SESSION_KEY = 'findmatch_session';

/** Owner accounts come from VITE_ADMIN_EMAILS: always admin, cannot be removed. */
export function isOwnerEmail(email: string): boolean {
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

// Decides if an account is 'admin' or 'user'. Built-in admin emails must be verified first.
function roleFor(email: string, rec: AccountRecord | null, emailVerified = true): Role {
  // In Firebase mode an owner must prove they own the email first.
  if (isOwnerEmail(email)) return emailVerified ? 'admin' : 'user';
  return rec?.role === 'admin' ? 'admin' : 'user';
}

const REMOVED_MESSAGE = 'This account was removed by an admin.';

// Checks the email format and password length. Returns an error message or null.
export function validateCredentials(email: string, password: string): string | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Please enter a valid email address.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (!password.trim()) return 'Password cannot be only spaces.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  if (e.length > 254) return 'Please enter a valid email address.';
  return null;
}

// Builds the logged-in user object the app uses (uid, email, role).
function toSession(
  uid: string,
  email: string,
  rec: AccountRecord | null,
  emailVerified = true,
): SessionUser {
  const clean = email.trim().toLowerCase();
  return { uid, email: clean, role: roleFor(clean, rec, emailVerified) };
}

// Local Mode only: saves a new account with a salted, hashed password.
async function newLocalAccount(email: string, password: string, role: Role, createdBy?: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const rec: AccountRecord = {
    id: email,
    email,
    role,
    salt: bytesToBase64(salt),
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString(),
    createdBy,
  };
  await saveAccount(rec);
  return rec;
}

// Firebase only reports a newly clicked verification link after the user is
// reloaded, and the database rules only see it in a fresh ID token.
async function refreshVerification(u: User): Promise<boolean> {
  if (u.emailVerified || !isOwnerEmail((u.email || '').toLowerCase())) return u.emailVerified;
  try {
    await u.reload();
    if (u.emailVerified) await u.getIdToken(true);
  } catch {
    // offline: keep the old status
  }
  return u.emailVerified;
}

// Firebase: reads the user's account record, or creates it with role 'user' the first time.
async function ensureFirebaseProfile(email: string): Promise<AccountRecord> {
  const existing = await getAccount(email);
  if (existing) return existing;
  const rec: AccountRecord = { id: email, email, role: 'user', createdAt: new Date().toISOString() };
  await saveAccount(rec);
  return rec;
}

let authInstance: Auth | null = null;
// The Firebase Authentication instance (created once).
function firebaseAuth(): Auth {
  if (!authInstance) authInstance = getAuth(getFirebaseApp());
  return authInstance;
}

// Converts bytes to text so they can be stored.
function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

// Converts stored text back to bytes.
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Local Mode only: hashes a password (PBKDF2) so it is never stored as plain text.
async function hashPassword(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltCopy.buffer, iterations: 150000 },
    key,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

// Turns Firebase error codes into simple messages for the user.
function firebaseMessage(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/weak-password':
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

// Create account: makes a new user in Firebase (or Local Mode) and logs them in.
export async function signUp(email: string, password: string): Promise<SessionUser> {
  const problem = validateCredentials(email, password);
  if (problem) throw new Error(problem);
  const clean = email.trim().toLowerCase();

  if (isFirebaseConfigured) {
    try {
      // The account record can only be read once signed in (Firestore rules),
      // so the "removed by an admin" check happens right after sign-up.
      const cred = await createUserWithEmailAndPassword(firebaseAuth(), clean, password);
      const rec = await ensureFirebaseProfile(clean);
      if (rec.removed) {
        await firebaseSignOut(firebaseAuth());
        throw new Error(REMOVED_MESSAGE);
      }
      if (isOwnerEmail(clean)) await sendEmailVerification(cred.user).catch(() => {});
      return toSession(cred.user.uid, clean, rec, cred.user.emailVerified);
    } catch (err) {
      if (err instanceof Error && err.message === REMOVED_MESSAGE) throw err;
      throw new Error(firebaseMessage(err));
    }
  }

  if (await getAccount(clean)) {
    throw new Error('An account with this email already exists. Please log in.');
  }
  const rec = await newLocalAccount(clean, password, 'user');
  localStorage.setItem(SESSION_KEY, clean);
  return toSession(clean, clean, rec);
}

// Log in with email and password.
export async function signIn(email: string, password: string): Promise<SessionUser> {
  const clean = email.trim().toLowerCase();
  if (!clean || !password) throw new Error('Please enter your email and password.');

  if (isFirebaseConfigured) {
    try {
      const cred = await signInWithEmailAndPassword(firebaseAuth(), clean, password);
      const rec = await ensureFirebaseProfile(clean);
      if (rec.removed) {
        await firebaseSignOut(firebaseAuth());
        throw new Error(REMOVED_MESSAGE);
      }
      return toSession(cred.user.uid, clean, rec, await refreshVerification(cred.user));
    } catch (err) {
      if (err instanceof Error && err.message === REMOVED_MESSAGE) throw err;
      throw new Error(firebaseMessage(err));
    }
  }

  const rec = await getAccount(clean);
  if (!rec || rec.removed || !rec.salt || !rec.passwordHash) {
    throw new Error('Incorrect email or password.');
  }
  const hash = await hashPassword(password, base64ToBytes(rec.salt));
  if (hash !== rec.passwordHash) throw new Error('Incorrect email or password.');
  localStorage.setItem(SESSION_KEY, clean);
  return toSession(clean, clean, rec);
}

// Continue as guest: an anonymous Firebase login that can only search and browse.
export async function signInAsGuest(): Promise<SessionUser> {
  if (isFirebaseConfigured) {
    try {
      const cred = await signInAnonymously(firebaseAuth());
      return guestSession(cred.user.uid);
    } catch {
      // A guest who is not signed in to Firebase cannot read the database.
      throw new Error('Guest access is not available right now. Please log in with an account.');
    }
  }
  localStorage.setItem(GUEST_KEY, '1');
  return guestSession();
}

// Log out.
export async function signOut(): Promise<void> {
  localStorage.removeItem(GUEST_KEY);
  if (isFirebaseConfigured) {
    await firebaseSignOut(firebaseAuth());
    return;
  }
  localStorage.removeItem(SESSION_KEY);
}

/** Calls back with the signed-in user (or null) now and whenever it changes. */
// For an admin email that is not verified yet: send the link again, or check
// whether it has been clicked since (returns true once verified).
export async function resendVerificationEmail(): Promise<void> {
  if (!isFirebaseConfigured) return;
  const u = firebaseAuth().currentUser;
  if (!u) throw new Error('Please log in again.');
  try {
    await sendEmailVerification(u);
  } catch (err) {
    throw new Error(firebaseMessage(err));
  }
}

export async function checkVerificationNow(): Promise<boolean> {
  if (!isFirebaseConfigured) return false;
  const u = firebaseAuth().currentUser;
  if (!u) return false;
  return refreshVerification(u);
}

// Makes sure the database will see the login: true if a Firebase user is signed
// in and has a fresh token, false if the saved login is gone.
export async function ensureFreshLogin(): Promise<boolean> {
  if (!isFirebaseConfigured) return true;
  const auth = firebaseAuth();
  await auth.authStateReady();
  const u = auth.currentUser;
  if (!u) return false;
  try {
    await u.getIdToken(true);
    return true;
  } catch {
    return false;
  }
}

// Tells the app who is logged in when it opens, and again whenever that changes.
export function watchSession(callback: (user: SessionUser | null) => void): () => void {
  // In Firebase mode guests are real (anonymous) Firebase sign-ins. A leftover
  // browser-only guest flag would look logged in but be refused by the database.
  if (isFirebaseConfigured) localStorage.removeItem(GUEST_KEY);
  if (localStorage.getItem(GUEST_KEY)) {
    callback(guestSession());
    return () => {};
  }
  if (isFirebaseConfigured) {
    return onAuthStateChanged(firebaseAuth(), (u) => {
      if (!u) {
        callback(null);
        return;
      }
      if (u.isAnonymous) {
        callback(guestSession(u.uid));
        return;
      }
      const email = (u.email || '').toLowerCase();
      ensureFirebaseProfile(email)
        .then(async (rec) => {
          if (rec.removed) {
            await firebaseSignOut(firebaseAuth());
            callback(null);
          } else {
            callback(toSession(u.uid, email, rec, await refreshVerification(u)));
          }
        })
        .catch(() => callback(toSession(u.uid, email, null, u.emailVerified)));
    });
  }
  let active = true;
  const email = localStorage.getItem(SESSION_KEY);
  if (!email) {
    callback(null);
  } else {
    getAccount(email)
      .then((rec) => {
        if (!active) return;
        if (rec && !rec.removed) {
          callback(toSession(rec.email, rec.email, rec));
        } else {
          localStorage.removeItem(SESSION_KEY);
          callback(null);
        }
      })
      .catch(() => active && callback(null));
  }
  return () => {
    active = false;
  };
}

// ---------------------------------------------------------------------------
// Account management (admin page)
// ---------------------------------------------------------------------------
export interface AccountInfo {
  email: string;
  role: Role;
  owner: boolean;
  createdAt: string;
  createdBy?: string;
}

// Admin: lists every account for the Accounts section.
export async function listAccounts(): Promise<AccountInfo[]> {
  const records = (await getAllAccounts()).filter((r) => !r.removed);
  return records.map((r) => ({
    email: r.email,
    role: roleFor(r.email, r),
    owner: isOwnerEmail(r.email),
    createdAt: r.createdAt,
    createdBy: r.createdBy,
  }));
}

// Admin: creates an account for someone else without logging the admin out.
export async function adminCreateAccount(
  admin: SessionUser,
  email: string,
  password: string,
  role: Role,
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Only admins can add accounts.');
  const problem = validateCredentials(email, password);
  if (problem) throw new Error(problem);
  const clean = email.trim().toLowerCase();
  const prior = await getAccount(clean);
  if (prior && !prior.removed) throw new Error('An account with this email already exists.');

  if (isFirebaseConfigured) {
    const auth2 = getAuth(getSecondaryFirebaseApp());
    if (!prior) {
      try {
        await createUserWithEmailAndPassword(auth2, clean, password);
        await firebaseSignOut(auth2);
      } catch (err) {
        throw new Error(firebaseMessage(err));
      }
    }
    await saveAccount({
      id: clean,
      email: clean,
      role,
      createdAt: new Date().toISOString(),
      createdBy: admin.email,
    });
    return;
  }
  await newLocalAccount(clean, password, role, admin.email);
}

// Admin: makes an account an admin or a normal user.
export async function adminSetRole(admin: SessionUser, email: string, role: Role): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Only admins can change roles.');
  if (isOwnerEmail(email)) throw new Error('Owner accounts are always admin.');
  if (email === admin.email) throw new Error('You cannot change your own role.');
  const rec = await getAccount(email);
  if (!rec || rec.removed) throw new Error('Account not found.');
  await saveAccount({ ...rec, role });
}

// Admin: removes an account so it can no longer log in.
export async function adminRemoveAccount(admin: SessionUser, email: string): Promise<void> {
  if (admin.role !== 'admin') throw new Error('Only admins can remove accounts.');
  if (isOwnerEmail(email)) throw new Error('Owner accounts cannot be removed.');
  if (email === admin.email) throw new Error('You cannot remove your own account.');
  const rec = await getAccount(email);
  if (!rec) throw new Error('Account not found.');
  if (isFirebaseConfigured) {
    // The browser cannot delete another Firebase Auth user; the account is blocked instead.
    await saveAccount({ ...rec, removed: true });
    return;
  }
  await deleteAccount(email);
}
