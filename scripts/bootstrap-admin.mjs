/**
 * Bootstrap First Admin Script (Server / CLI only — never import in frontend)
 *
 * Prerequisites:
 *   1. Install firebase-admin globally or in a temporary directory:
 *      npm install --no-save firebase-admin
 *   2. Download a Service Account JSON key from Firebase Console -> Project Settings -> Service Accounts
 *   3. Run:
 *      GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/bootstrap-admin.mjs admin@university.edu.pk
 */

import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const target = process.argv[2];
const databaseId = process.env.VITE_FIREBASE_DATABASE_ID || '(default)';

if (!target) {
  console.error('Usage: node scripts/bootstrap-admin.mjs <email-or-uid>');
  process.exit(1);
}

initializeApp({ credential: applicationDefault() });

const auth = getAuth();
const db = databaseId === '(default)' ? getFirestore() : getFirestore(databaseId);

async function main() {
  const userRecord = target.includes('@')
    ? await auth.getUserByEmail(target.trim())
    : await auth.getUser(target.trim());

  const userRef = db.collection('users').doc(userRecord.uid);
  const snap = await userRef.get();

  if (!snap.exists) {
    await userRef.set({
      uid: userRecord.uid,
      name: userRecord.displayName || 'System Administrator',
      email: userRecord.email || '',
      role: 'admin',
      department: 'Student Affairs / Administration',
      semester: 0,
      societyIds: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log(`Created admin profile for ${userRecord.email} (${userRecord.uid}).`);
  } else {
    await userRef.update({
      role: 'admin',
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log(`Promoted existing user ${userRecord.email} (${userRecord.uid}) to admin.`);
  }

  await db.collection('auditLogs').add({
    actorUid: 'BOOTSTRAP_CLI',
    action: 'BOOTSTRAP_ADMIN',
    target: `users/${userRecord.uid}`,
    timestamp: FieldValue.serverTimestamp(),
  });
}

main().catch((err) => {
  console.error('Failed to bootstrap admin:', err);
  process.exit(1);
});
