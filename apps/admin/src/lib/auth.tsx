'use client';

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch, describeError } from './api';
import { auth } from './firebase';
import { STAFF_ROLES, type Profile } from './types';

/**
 * loading   - checking the session / loading the profile
 * signedOut - nobody signed in
 * forbidden - signed in, but not dashboard staff (see STAFF_ROLES)
 * ready     - signed-in manager, kitchen or dispatcher
 * error     - signed in, but the profile could not be loaded (e.g. API down)
 */
export type AuthStatus = 'loading' | 'signedOut' | 'forbidden' | 'ready' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  profile: Profile | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setProfile(null);
      setError(null);
      if (!firebaseUser) {
        setStatus('signedOut');
        return;
      }
      setStatus('loading');
      try {
        // The API is the source of truth for roles
        const { user: me } = await apiFetch<{ user: Profile }>('/me');
        setProfile(me);
        setStatus(STAFF_ROLES.includes(me.role) ? 'ready' : 'forbidden');
      } catch (err) {
        setError(describeError(err));
        setStatus('error');
      }
    });
    // `attempt` re-subscribes, which re-runs the profile load (used by retry)
  }, [attempt]);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signOut = useCallback(() => firebaseSignOut(auth), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo(
    () => ({ status, user, profile, error, signIn, signOut, retry }),
    [status, user, profile, error, signIn, signOut, retry],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Friendly text for Firebase sign-in error codes. */
export function signInErrorMessage(err: unknown): string {
  const code = (err as { code?: string }).code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/invalid-email':
      return 'That email address is not valid.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    default:
      return describeError(err);
  }
}
