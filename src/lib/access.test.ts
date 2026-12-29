import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createAccessToken,
  getAccessConfig,
  openRealtimeSecret,
  passwordsMatch,
  readAccessToken,
  sealRealtimeSecret,
} from './access';

describe('getAccessConfig', () => {
  it('fails closed in production when the password or secret is missing', () => {
    const missingPassword = getAccessConfig({ NODE_ENV: 'production', ACCESS_SECRET: 'secret-value-1' });
    assert.equal(missingPassword.ok, false);

    const missingSecret = getAccessConfig({ NODE_ENV: 'production', ACCESS_PASSWORD: 'long-enough' });
    assert.equal(missingSecret.ok, false);
  });

  it('allows a development fallback secret when only the password is set', () => {
    const config = getAccessConfig({ NODE_ENV: 'development', ACCESS_PASSWORD: 'local-pass' });
    assert.equal(config.ok, true);
    if (config.ok) {
      assert.equal(config.password, 'local-pass');
      assert.ok(config.secret.length > 0);
    }
  });
});

describe('passwordsMatch', () => {
  it('accepts the configured password and rejects others', () => {
    assert.equal(passwordsMatch('correct-horse', 'correct-horse'), true);
    assert.equal(passwordsMatch('wrong', 'correct-horse'), false);
  });
});

describe('access tokens', () => {
  it('round-trips a signed cookie and rejects tampering or expiry', () => {
    const now = 1_700_000_000_000;
    const token = createAccessToken('signing-secret', now, 60_000);
    assert.ok(readAccessToken(token, 'signing-secret', now + 1_000));
    assert.equal(readAccessToken(token, 'other-secret', now + 1_000), null);
    assert.equal(readAccessToken(`${token}x`, 'signing-secret', now + 1_000), null);
    assert.equal(readAccessToken(token, 'signing-secret', now + 61_000), null);
  });
});

describe('realtime secret cookie', () => {
  it('encrypts the client secret and rejects expiry', () => {
    const now = 1_700_000_000_000;
    const sealed = sealRealtimeSecret('ek_test_secret', 'signing-secret', now, 5_000);
    assert.equal(openRealtimeSecret(sealed, 'signing-secret', now + 1_000), 'ek_test_secret');
    assert.equal(openRealtimeSecret(sealed, 'other-secret', now + 1_000), null);
    assert.equal(openRealtimeSecret(sealed, 'signing-secret', now + 6_000), null);
  });
});
