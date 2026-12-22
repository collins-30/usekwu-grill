import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { fakeVerifyToken, prisma, testConfig } from './helpers.js';

async function clientIp(hops: number, forwardedFor?: string) {
  const app = await buildApp({
    config: { ...testConfig, TRUST_PROXY_HOPS: hops },
    prisma,
    verifyToken: fakeVerifyToken,
  });
  app.get('/__ip', async (request) => ({ ip: request.ip }));
  const res = await app.inject({
    method: 'GET',
    url: '/__ip',
    remoteAddress: '10.0.0.9', // the proxy (e.g. Railway's edge)
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
  });
  await app.close();
  return res.json().ip as string;
}

describe('TRUST_PROXY_HOPS (real client IP for the webhook IP allow-list)', () => {
  it('ignores X-Forwarded-For when there is no proxy (default)', async () => {
    expect(await clientIp(0, '35.242.133.146')).toBe('10.0.0.9');
  });

  it('with one proxy, uses the address that proxy saw', async () => {
    expect(await clientIp(1, '35.242.133.146')).toBe('35.242.133.146');
  });

  it("can't be spoofed by a client sending its own X-Forwarded-For", async () => {
    // The attacker claims to be Monnify; the proxy appends the attacker's real address.
    expect(await clientIp(1, '35.242.133.146, 203.0.113.7')).toBe('203.0.113.7');
  });
});
