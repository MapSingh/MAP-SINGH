import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EmailOtpStore,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  buildOtpEmailContent,
  classifyBrevoApiFailure,
  generateOtpCode,
  getBrevoConfig,
  isValidOtpCode,
  normalizeEmail,
  sendBrevoOtpEmail,
  stripEnvQuotes,
  toPublicEmailOtpConfig,
} from './emailOtp';

const SECRET = 'test-otp-signing-secret-with-at-least-32-chars';

test('normalizeEmail trims, lowercases, and rejects invalid addresses', () => {
  assert.equal(normalizeEmail('  Student@MapSingh.COM '), 'student@mapsingh.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail('a@b'), null);
  assert.equal(normalizeEmail('foo..bar@example.com'), null);
  assert.equal(normalizeEmail(`${'a'.repeat(160)}@example.com`), null);
  assert.equal(normalizeEmail(123), null);
});

test('generateOtpCode returns 6-digit numeric strings', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generateOtpCode();
    assert.equal(isValidOtpCode(code), true);
    assert.match(code, /^\d{6}$/);
  }
  assert.equal(isValidOtpCode('12345'), false);
  assert.equal(isValidOtpCode('12345a'), false);
  assert.equal(isValidOtpCode('1234567'), false);
});

test('EmailOtpStore enforces cooldown, expiry, 5-attempt lockout, and single-use replay protection', async () => {
  const store = new EmailOtpStore();
  const email = 'student@example.com';
  const t0 = 1_700_000_000_000;

  const firstCheck = await store.checkCanSend(email, t0);
  assert.equal(firstCheck.allowed, true);
  if (!firstCheck.allowed) return;
  await store.saveChallenge(email, '123456', SECRET, firstCheck.recentSends, t0);

  // Cooldown blocks immediate resend
  const immediateResend = await store.checkCanSend(email, t0 + 10_000);
  assert.equal(immediateResend.allowed, false);
  if (!immediateResend.allowed) {
    assert.equal(immediateResend.reason, 'cooldown');
    assert.ok(immediateResend.retryAfterSeconds >= 49);
  }

  // Wrong code decrements remaining attempts
  const bad1 = await store.verifyChallenge(email, '000000', SECRET, t0 + 15_000);
  assert.deepEqual(bad1, { status: 'invalid', attemptsRemaining: OTP_MAX_ATTEMPTS - 1 });

  // Correct code succeeds once
  const ok = await store.verifyChallenge(email, '123456', SECRET, t0 + 20_000);
  assert.deepEqual(ok, { status: 'ok' });

  // Replay of the same code fails immediately
  const replay = await store.verifyChallenge(email, '123456', SECRET, t0 + 21_000);
  assert.deepEqual(replay, { status: 'expired' });

  // After cooldown, a new OTP locks after 5 wrong guesses
  const t1 = t0 + OTP_RESEND_COOLDOWN_MS + 1000;
  const secondCheck = await store.checkCanSend(email, t1);
  assert.equal(secondCheck.allowed, true);
  if (!secondCheck.allowed) return;
  await store.saveChallenge(email, '654321', SECRET, secondCheck.recentSends, t1);

  for (let i = 1; i < OTP_MAX_ATTEMPTS; i += 1) {
    const res = await store.verifyChallenge(email, '111111', SECRET, t1 + i * 1000);
    assert.deepEqual(res, { status: 'invalid', attemptsRemaining: OTP_MAX_ATTEMPTS - i });
  }
  const locked = await store.verifyChallenge(email, '111111', SECRET, t1 + 10_000);
  assert.deepEqual(locked, { status: 'locked' });
  const afterLock = await store.verifyChallenge(email, '654321', SECRET, t1 + 11_000);
  assert.deepEqual(afterLock, { status: 'expired' });

  // Expiry after 10 minutes
  const t2 = t1 + OTP_RESEND_COOLDOWN_MS + 1000;
  const thirdCheck = await store.checkCanSend(email, t2);
  assert.equal(thirdCheck.allowed, true);
  if (!thirdCheck.allowed) return;
  await store.saveChallenge(email, '777888', SECRET, thirdCheck.recentSends, t2);
  const expired = await store.verifyChallenge(email, '777888', SECRET, t2 + OTP_TTL_MS + 1);
  assert.deepEqual(expired, { status: 'expired' });
});

test('EmailOtpStore enforces hourly per-email send cap', async () => {
  const store = new EmailOtpStore();
  const email = 'cap@example.com';
  let now = 1_700_000_000_000;

  for (let i = 0; i < OTP_MAX_SENDS_PER_HOUR; i += 1) {
    const check = await store.checkCanSend(email, now);
    assert.equal(check.allowed, true);
    if (!check.allowed) return;
    await store.saveChallenge(email, '123456', SECRET, check.recentSends, now);
    now += OTP_RESEND_COOLDOWN_MS + 5_000;
  }

  const capped = await store.checkCanSend(email, now);
  assert.equal(capped.allowed, false);
  if (!capped.allowed) {
    assert.equal(capped.reason, 'hourly_limit');
    assert.ok(capped.retryAfterSeconds > 0);
  }
});

test('getBrevoConfig validates keys and toPublicEmailOtpConfig never leaks secrets', () => {
  const disabled = getBrevoConfig({});
  assert.equal(disabled.enabled, false);
  assert.equal(toPublicEmailOtpConfig(disabled, true).enabled, false);

  const enabled = getBrevoConfig({
    BREVO_API_KEY: 'xkeysib-secret-value',
    BREVO_SENDER_EMAIL: 'NoReply@MapSingh.com',
    BREVO_SENDER_NAME: 'MapSingh Team',
  });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.senderEmail, 'noreply@mapsingh.com');
  assert.equal(enabled.senderName, 'MapSingh Team');
  assert.equal(toPublicEmailOtpConfig(enabled, false).enabled, false);
  assert.equal(toPublicEmailOtpConfig(enabled, true).enabled, true);

  const pub = toPublicEmailOtpConfig(enabled, true) as unknown as Record<string, unknown>;
  assert.equal('apiKey' in pub, false);
  assert.equal('senderEmail' in pub, false);
});

test('buildOtpEmailContent renders bilingual MapSingh templates', () => {
  const en = buildOtpEmailContent('482910', 'en');
  assert.match(en.subject, /482910/);
  assert.match(en.htmlContent, /MapSingh/);
  assert.match(en.textContent, /10 minutes/);

  const hi = buildOtpEmailContent('482910', 'hi');
  assert.match(hi.subject, /482910/);
  assert.match(hi.htmlContent, /MapSingh/);
  assert.match(hi.textContent, /10 मिनट/);
});

test('getBrevoConfig strips accidental surrounding quotes from env vars', () => {
  assert.equal(stripEnvQuotes(' "noreply@mapsingh.com" '), 'noreply@mapsingh.com');
  assert.equal(stripEnvQuotes("'xkeysib-123'"), 'xkeysib-123');
  const cfg = getBrevoConfig({
    BREVO_API_KEY: '"xkeysib-abc123"',
    BREVO_SENDER_EMAIL: '"verify@mapsingh.com"',
    BREVO_SENDER_NAME: '"MapSingh"',
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.apiKey, 'xkeysib-abc123');
  assert.equal(cfg.senderEmail, 'verify@mapsingh.com');
});

test('sendBrevoOtpEmail rejects SMTP keys and classifyBrevoApiFailure maps Brevo errors cleanly', async () => {
  await assert.rejects(
    () =>
      sendBrevoOtpEmail({
        email: 'student@example.com',
        code: '123456',
        config: {
          enabled: true,
          apiKey: 'xsmtpsib-wrong-key-type',
          senderEmail: 'noreply@mapsingh.com',
          senderName: 'MapSingh',
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.equal((err as { code?: string }).code, 'BREVO_SMTP_KEY_USED');
      return true;
    },
  );

  assert.equal(
    classifyBrevoApiFailure(401, JSON.stringify({ code: 'unauthorized', message: 'Key not found' })).code,
    'BREVO_KEY_INVALID',
  );
  assert.equal(
    classifyBrevoApiFailure(401, JSON.stringify({ message: 'Unrecognised IP address' })).code,
    'BREVO_IP_BLOCKED',
  );
  assert.equal(
    classifyBrevoApiFailure(400, JSON.stringify({ message: 'Sender is not valid or not verified' })).code,
    'BREVO_SENDER_UNVERIFIED',
  );
  assert.equal(
    classifyBrevoApiFailure(429, JSON.stringify({ message: 'Too many requests' })).code,
    'BREVO_RATE_LIMIT',
  );
});
