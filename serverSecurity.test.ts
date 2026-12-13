import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  createSlidingRateLimiter,
  isSafeYouTubeFetchUrl,
  verifyFirebaseBearerToken,
} from './serverSecurity';

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

test('isSafeYouTubeFetchUrl blocks non-HTTPS, credentials, custom ports, and internal SSRF hosts', () => {
  assert.equal(isSafeYouTubeFetchUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isSafeYouTubeFetchUrl('https://youtu.be/dQw4w9WgXcQ'), true);

  assert.equal(isSafeYouTubeFetchUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);
  assert.equal(isSafeYouTubeFetchUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeYouTubeFetchUrl('https://127.0.0.1/watch?v=abc'), false);
  assert.equal(isSafeYouTubeFetchUrl('https://youtube.com.evil.example/watch?v=abc'), false);
  assert.equal(isSafeYouTubeFetchUrl('https://user:pass@www.youtube.com/watch?v=abc'), false);
});

test('sliding rate limiter blocks requests exceeding threshold within window and resets after', () => {
  const check = createSlidingRateLimiter(60_000, 3);
  const t0 = 1_700_000_000_000;

  assert.equal(check('ip_1', t0).allowed, true);
  assert.equal(check('ip_1', t0 + 100).allowed, true);
  assert.equal(check('ip_1', t0 + 200).allowed, true);
  assert.equal(check('ip_1', t0 + 300).allowed, false);
  assert.equal(check('ip_2', t0 + 300).allowed, true);
  assert.equal(check('ip_1', t0 + 61_000).allowed, true);
});

test('verifyFirebaseBearerToken verifies genuine RS256 signatures and rejects forged or expired tokens', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const projectId = 'coursepace-test-proj';
  const nowSec = 1_800_000_000;
  const certs = { kid_test_1: publicKey };

  function signJwt(headerObj: object, payloadObj: object): string {
    const h = toBase64Url(JSON.stringify(headerObj));
    const p = toBase64Url(JSON.stringify(payloadObj));
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${h}.${p}`);
    signer.end();
    const sig = toBase64Url(signer.sign(privateKey));
    return `${h}.${p}.${sig}`;
  }

  // Guest request (no header) passes as unauthenticated guest
  const guest = await verifyFirebaseBearerToken(undefined, projectId, certs, nowSec);
  assert.equal(guest.authenticated, false);

  // Valid signed token succeeds
  const validJwt = signJwt(
    { alg: 'RS256', kid: 'kid_test_1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user_abc_123',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email_verified: true,
    }
  );
  const okRes = await verifyFirebaseBearerToken(`Bearer ${validJwt}`, projectId, certs, nowSec);
  assert.equal(okRes.authenticated, true);
  assert.equal(okRes.uid, 'user_abc_123');

  // alg=none / wrong alg rejected
  const noneJwt = `${toBase64Url(JSON.stringify({ alg: 'none', kid: 'kid_test_1' }))}.${toBase64Url(
    JSON.stringify({
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'attacker',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email_verified: true,
    })
  )}.sig`;
  await assert.rejects(() => verifyFirebaseBearerToken(`Bearer ${noneJwt}`, projectId, certs, nowSec));

  // Expired token rejected
  const expiredJwt = signJwt(
    { alg: 'RS256', kid: 'kid_test_1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user_abc_123',
      iat: nowSec - 4000,
      exp: nowSec - 10,
      email_verified: true,
    }
  );
  await assert.rejects(() => verifyFirebaseBearerToken(`Bearer ${expiredJwt}`, projectId, certs, nowSec));

  // Tampered payload fails signature verification
  const tamperedParts = validJwt.split('.');
  const evilPayload = toBase64Url(
    JSON.stringify({
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'victim_uid',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email_verified: true,
    })
  );
  await assert.rejects(() =>
    verifyFirebaseBearerToken(
      `Bearer ${tamperedParts[0]}.${evilPayload}.${tamperedParts[2]}`,
      projectId,
      certs,
      nowSec
    )
  );
});
