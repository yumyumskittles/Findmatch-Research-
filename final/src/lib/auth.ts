import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import { getFirebaseApp, isFirebaseConfigured } from './firebase';
import { getLocalAccount, saveLocalAccount } from './db';

export type Role = 'user' | 'admin';

export interface SessionUser {
  uid: string;
  email: string;
  role: Role;
  isGuest?: boolean;
}

export const GUEST_LABEL = 'Guest';
const GUEST_KEY = 'findmatch_guest';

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

export function roleForEmail(email: string): Role {
  return ADMIN_EMAILS.includes(email.trim().toLowerCase()) ? 'admin' : 'user';
}

export function validateCredentials(email: string, password: string): string | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Please enter a valid email address.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

function toSession(uid: string, email: string): SessionUser {
  const clean = email.trim().toLowerCase();
  return { uid, email: clean, role: roleForEmail(clean) };
}

let authInstance: Auth | null = null;
function firebaseAuth(): Auth {
  if (!authInstance) authInstance = getAuth(getFirebaseApp());
  return authInstance;
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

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

export async function signUp(email: string, password: string): Promise<SessionUser> {
  const problem = validateCredentials(email, password);
  if (problem) throw new Error(problem);
  const clean = email.trim().toLowerCase();

  if (isFirebaseConfigured) {
    try {
      const cred = await createUserWithEmailAndPassword(firebaseAuth(), clean, password);
      return toSession(cred.user.uid, cred.user.email || clean);
    } catch (err) {
      throw new Error(firebaseMessage(err));
    }
  }

  if (await getLocalAccount(clean)) {
    throw new Error('An account with this email already exists. Please log in.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await saveLocalAccount({
    id: clean,
    email: clean,
    salt: bytesToBase64(salt),
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  });
  localStorage.setItem(SESSION_KEY, clean);
  return toSession(clean, clean);
}

export async function signIn(email: string, password: string): Promise<SessionUser> {
  const clean = email.trim().toLowerCase();
  if (!clean || !password) throw new Error('Please enter your email and password.');

  if (isFirebaseConfigured) {
    try {
      const cred = await signInWithEmailAndPassword(firebaseAuth(), clean, password);
      return toSession(cred.user.uid, cred.user.email || clean);
    } catch (err) {
      throw new Error(firebaseMessage(err));
    }
  }

  const rec = await getLocalAccount(clean);
  if (!rec) throw new Error('Incorrect email or password.');
  const hash = await hashPassword(password, base64ToBytes(rec.salt));
  if (hash !== rec.passwordHash) throw new Error('Incorrect email or password.');
  localStorage.setItem(SESSION_KEY, clean);
  return toSession(clean, clean);
}

export async function signInAsGuest(): Promise<SessionUser> {
  if (isFirebaseConfigured) {
    try {
      const cred = await signInAnonymously(firebaseAuth());
      return guestSession(cred.user.uid);
    } catch {
      // Anonymous sign-in is not enabled in Firebase; fall back to a browser-only guest.
    }
  }
  localStorage.setItem(GUEST_KEY, '1');
  return guestSession();
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(GUEST_KEY);
  if (isFirebaseConfigured) {
    await firebaseSignOut(firebaseAuth());
    return;
  }
  localStorage.removeItem(SESSION_KEY);
}

/** Calls back with the signed-in user (or null) now and whenever it changes. */
export function watchSession(callback: (user: SessionUser | null) => void): () => void {
  if (localStorage.getItem(GUEST_KEY)) {
    callback(guestSession());
    return () => {};
  }
  if (isFirebaseConfigured) {
    return onAuthStateChanged(firebaseAuth(), (u) => {
      if (!u) callback(null);
      else if (u.isAnonymous) callback(guestSession(u.uid));
      else callback(toSession(u.uid, u.email || ''));
    });
  }
  let active = true;
  const email = localStorage.getItem(SESSION_KEY);
  if (!email) {
    callback(null);
  } else {
    getLocalAccount(email)
      .then((rec) => {
        if (!active) return;
        if (rec) {
          callback(toSession(rec.email, rec.email));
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
