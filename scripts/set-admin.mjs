import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [action, email] = process.argv.slice(2);
if (!['grant', 'revoke'].includes(action) || !email || process.argv.length !== 4) {
  console.error('Usage: node --env-file=.env.local scripts/set-admin.mjs <grant|revoke> <email>');
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY
  ?.trim()
  .replace(/^["']|["']$/g, '')
  .replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error('Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.');
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
  });
}

const auth = getAuth();
const user = await auth.getUserByEmail(email);
const customClaims = { ...user.customClaims };

if (action === 'grant') {
  customClaims.admin = true;
} else {
  delete customClaims.admin;
}

await auth.setCustomUserClaims(user.uid, customClaims);
console.log(`Admin access ${action === 'grant' ? 'granted to' : 'revoked from'} ${user.email ?? email}.`);
