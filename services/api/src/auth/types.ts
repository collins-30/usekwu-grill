import type { Role } from './roles.js';

/** What we trust from a verified Firebase ID token. */
export interface AuthIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

/** Our own user record, resolved from the identity (DB-backed from Step 2). */
export interface AuthUser {
  id: string;
  firebaseUid: string;
  email: string | null;
  role: Role;
}

/** Verifies a raw ID token; must throw if the token is invalid or expired. */
export type TokenVerifier = (idToken: string) => Promise<AuthIdentity>;

/** Maps a verified identity to an app user (creating it on first sight). */
export type UserResolver = (identity: AuthIdentity) => Promise<AuthUser>;
