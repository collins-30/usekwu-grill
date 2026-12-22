/**
 * Shows only the last 4 characters of a secret, e.g. for error messages and logs:
 * "MK_TEST_ABCD1234" -> "************1234". Short values are fully hidden.
 */
export function maskSecret(value: string | undefined | null): string {
  if (!value) return '(not set)';
  if (value.length <= 8) return '*'.repeat(value.length);
  return '*'.repeat(value.length - 4) + value.slice(-4);
}

/** Replaces every occurrence of the given secrets in a text (e.g. a provider error body). */
export function redactSecrets(text: string, secrets: (string | undefined | null)[]): string {
  let result = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) result = result.split(secret).join(maskSecret(secret));
  }
  return result;
}
