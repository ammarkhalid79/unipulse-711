import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { getFirebaseConfig, isFirebaseConfigured } from './config';

const firebaseConfig = getFirebaseConfig();
export const firebaseConfigured = isFirebaseConfigured(firebaseConfig);

if (!firebaseConfigured) {
  console.warn(
    'Firebase VITE_FIREBASE_* environment variables are missing. Set them in .env.local or your deployment environment.'
  );
}

export const app: FirebaseApp | null = firebaseConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const auth: Auth = (app ? getAuth(app) : null) as Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db: Firestore = (app
  ? firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app)
  : null) as Firestore;

export const storage: FirebaseStorage = (app ? getStorage(app) : null) as FirebaseStorage;

/**
 * Validates live Firestore connectivity on initial startup.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (!firebaseConfigured || !app) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
    return false;
  }
}

if (firebaseConfigured) {
  void testFirestoreConnection();
}
