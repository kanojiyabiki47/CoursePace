import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSecurityCodeRecord,
  decryptText,
  encryptText,
  generateDeviceKey,
  validateSecurityCodeFormat,
  verifySecurityCode,
} from './e2ee';

test('device AES-256-GCM encryption round-trips plaintext cleanly', async () => {
  const { key } = await generateDeviceKey();
  const note = 'Review distributed consensus chapter & Raft timestamps.';
  const cipher = await encryptText(note, key, 'unit-test');
  assert.ok(cipher.startsWith('E2EE:v1:'));
  assert.notEqual(cipher, note);
  const plain = await decryptText(cipher, key);
  assert.equal(plain, note);
});

test('validateSecurityCodeFormat enforces 4-12 char non-whitespace format', () => {
  assert.equal(validateSecurityCodeFormat('123').valid, false);
  assert.equal(validateSecurityCodeFormat('12 34').valid, false);
  assert.equal(validateSecurityCodeFormat(' 4829 ').valid, true);
  assert.equal(validateSecurityCodeFormat(' 4829 ').normalized, '4829');
  assert.equal(validateSecurityCodeFormat('Alpha99!').valid, true);
});

test('createSecurityCodeRecord hashes code without plaintext and verifies accurately', async () => {
  const rec = await createSecurityCodeRecord('7391', true);
  assert.equal(rec.version, 1);
  assert.equal(rec.codeLength, 4);
  assert.equal(rec.lockOnOpen, true);
  assert.equal(JSON.stringify(rec).includes('7391'), false);

  assert.equal(await verifySecurityCode('7391', rec), true);
  assert.equal(await verifySecurityCode(' 7391 ', rec), true);
  assert.equal(await verifySecurityCode('0000', rec), false);
  assert.equal(await verifySecurityCode('', rec), false);
});
