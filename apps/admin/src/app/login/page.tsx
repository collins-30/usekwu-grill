'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ErrorBox, Field, Input } from '@/components/ui';
import { signInErrorMessage, useAuth } from '@/lib/auth';

export default function LoginPage() {
  const { status, profile, signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Once signed in, the dashboard layout decides what to show (their pages, or "staff only")
  useEffect(() => {
    // Managers start on the dashboard; kitchen and dispatch on Orders.
    if (status !== 'signedOut' && status !== 'loading') {
      router.replace(status === 'ready' && profile?.role === 'MANAGER' ? '/dashboard' : '/orders');
    }
  }, [status, profile, router]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(signInErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="glass-card glass-card--strong w-full max-w-sm space-y-5 p-8"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <Image
            src="/logo.png"
            alt=""
            width={88}
            height={88}
            priority
            unoptimized
            className="rounded-full shadow-md"
          />
          <div>
            <h1 className="text-xl font-bold">Usekwu Grill Staff</h1>
            <p className="text-sm text-ink-muted">Staff only. Sign in with your staff email.</p>
          </div>
        </div>
        <Field label="Email">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <ErrorBox message={error} />
        <Button type="submit" className="w-full py-2.5" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </main>
  );
}
