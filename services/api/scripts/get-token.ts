/**
 * Dev helper: get a Firebase ID token for an email/password user, to call the API with curl.
 *
 *   npm run token -s -w services/api signin you@example.com yourPassword
 *   npm run token -s -w services/api signup you@example.com yourPassword   # creates the user
 *
 * (Plain words, not --flags: Windows PowerShell strips `--`, and npm would swallow the flag.)
 * Needs FIREBASE_WEB_API_KEY in services/api/.env. Prints only the token so you can capture it.
 */
try {
  process.loadEnvFile('.env');
} catch {
  // ignore
}

const [mode, email, password] = process.argv.slice(2);
const apiKey = process.env.FIREBASE_WEB_API_KEY;

if ((mode !== 'signin' && mode !== 'signup') || !email || !password) {
  console.error('Usage: npm run token -s -w services/api <signin|signup> <email> <password>');
  process.exit(1);
}
if (!apiKey) {
  console.error('FIREBASE_WEB_API_KEY is not set in services/api/.env');
  process.exit(1);
}

const action = mode === 'signup' ? 'signUp' : 'signInWithPassword';
const res = await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${apiKey}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  },
);
const body = (await res.json()) as { idToken?: string; error?: { message?: string } };

if (!res.ok || !body.idToken) {
  console.error(`Firebase ${action} failed: ${body.error?.message ?? res.statusText}`);
  process.exit(1);
}
console.log(body.idToken);
