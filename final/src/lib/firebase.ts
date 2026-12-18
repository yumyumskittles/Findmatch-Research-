import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeFirestore, type Firestore } from 'firebase/firestore';

// Values come from your .env file (see .env.example).
// Without a .env file the app runs in Local Mode and keeps every record in
// the browser's IndexedDB, so the prototype works with zero setup.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// True when .env has real Firebase keys. Otherwise the app runs in Local Mode.
export const isFirebaseConfigured =
  Boolean(firebaseConfig.projectId) &&
  Boolean(firebaseConfig.apiKey) &&
  firebaseConfig.projectId !== 'your_project_id' &&
  firebaseConfig.apiKey !== 'your_api_key';

let appInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;

// Starts the connection to the Firebase project (once).
export function getFirebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured. The app is running in Local Mode.');
  }
  if (!appInstance) appInstance = initializeApp(firebaseConfig);
  return appInstance;
}

let secondaryApp: FirebaseApp | null = null;

/** A second Firebase app, so an admin can create accounts without being signed out. */
export function getSecondaryFirebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured. The app is running in Local Mode.');
  }
  if (!secondaryApp) secondaryApp = initializeApp(firebaseConfig, 'account-admin');
  return secondaryApp;
}

// The Firestore database.
export function getFirestoreDb(): Firestore {
  if (!firestoreInstance) {
    firestoreInstance = initializeFirestore(getFirebaseApp(), { ignoreUndefinedProperties: true });
  }
  return firestoreInstance;
}

// The storage name shown in messages.
export const storageModeLabel = isFirebaseConfigured
  ? 'Firebase Firestore'
  : 'Local Mode (browser IndexedDB)';
