import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Config } from '../config.js';
import type { TokenVerifier } from './types.js';

export function initFirebase(config: Config): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const credential =
    config.FIREBASE_CLIENT_EMAIL && config.FIREBASE_PRIVATE_KEY
      ? cert({
          projectId: config.FIREBASE_PROJECT_ID,
          clientEmail: config.FIREBASE_CLIENT_EMAIL,
          // Hosting platforms usually store the key with literal "\n" sequences
          privateKey: config.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        })
      : // config validation guarantees this is set when inline creds are absent
        cert(config.GOOGLE_APPLICATION_CREDENTIALS!);

  return initializeApp({ credential, projectId: config.FIREBASE_PROJECT_ID });
}

export function firebaseTokenVerifier(app: App): TokenVerifier {
  const auth = getAuth(app);
  return async (idToken) => {
    // checkRevoked=false keeps this a local signature check (no per-request network call).
    // Roles are read from our DB on every request, so demoting a user takes effect immediately.
    const decoded = await auth.verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: decoded.email_verified ?? false,
    };
  };
}
