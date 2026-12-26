import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_FREE_AI_DAILY_LIMIT,
  DEFAULT_FREE_MAP_LIMIT,
  DEFAULT_PLAN_DURATION_DAYS,
  DEFAULT_PREMIUM_AI_DAILY_LIMIT,
  DEFAULT_PREMIUM_PRICE_INR,
  canAccessRegion,
  computeDecrementedProfileTotals,
  computeDetailedAnalytics,
  getIstDateKey,
  getRemainingAiQuota,
  mergePracticedMapIds,
  registerFreeMapUnlock,
} from './billing';
import {
  BillingStore,
  getServerBillingConfig,
  isEligibleStudent,
  signEntitlementToken,
  toPublicBillingConfig,
  verifyEntitlementToken,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from './serverBilling';

test('free users can access up to 5 distinct maps and re-practice unlocked maps', () => {
  let unlocked: string[] = [];
  const firstFive = ['india', 'rajasthan', 'maharashtra', 'kerala', 'europe'];

  for (const id of firstFive) {
    assert.equal(canAccessRegion(id, unlocked, false, DEFAULT_FREE_MAP_LIMIT), true);
    const res = registerFreeMapUnlock(id, unlocked, false, DEFAULT_FREE_MAP_LIMIT);
    assert.equal(res.blocked, false);
    assert.equal(res.added, true);
    unlocked = res.ids;
  }

  // Re-practicing an already unlocked map stays free
  assert.equal(canAccessRegion('rajasthan', unlocked, false, DEFAULT_FREE_MAP_LIMIT), true);
  assert.equal(registerFreeMapUnlock('rajasthan', unlocked, false).blocked, false);

  // 6th distinct map is blocked for free users
  assert.equal(canAccessRegion('world', unlocked, false, DEFAULT_FREE_MAP_LIMIT), false);
  assert.equal(registerFreeMapUnlock('world', unlocked, false).blocked, true);

  // Premium unlocks 6th and any other map
  assert.equal(canAccessRegion('world', unlocked, true, DEFAULT_FREE_MAP_LIMIT), true);
  assert.equal(registerFreeMapUnlock('world', unlocked, true).blocked, false);
});

test('mergePracticedMapIds deduplicates and validates slugs', () => {
  const merged = mergePracticedMapIds(
    ['india', 'INVALID SLUG!', 'india', 'rajasthan'],
    [{ regionId: 'kerala' }, { regionId: 'india' }],
  );
  assert.deepEqual(merged, ['india', 'rajasthan', 'kerala']);
});

test('AI quota remaining clamps cleanly and IST date key rolls at midnight IST', () => {
  assert.equal(getRemainingAiQuota(0, 5), 5);
  assert.equal(getRemainingAiQuota(3, 5), 2);
  assert.equal(getRemainingAiQuota(7, 5), 0);
  // 2026-01-01T18:29:00Z is 2026-01-01 23:59 IST
  assert.equal(getIstDateKey(new Date('2026-01-01T18:29:00Z')), '2026-01-01');
  // 2026-01-01T18:31:00Z is 2026-01-02 00:01 IST
  assert.equal(getIstDateKey(new Date('2026-01-01T18:31:00Z')), '2026-01-02');
});

test('Razorpay HMAC-SHA256 payment and webhook signature checks are strict', () => {
  const secret = 'rzp_test_secret_12345';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(verifyRazorpaySignature(orderId, paymentId, validSig, secret), true);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, `${validSig.slice(0, -1)}0`, secret), false);
  assert.equal(verifyRazorpaySignature(orderId, 'pay_TAMPERED', validSig, secret), false);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, 'short', secret), false);

  const rawBody = JSON.stringify({ event: 'payment.captured' });
  const whSig = crypto.createHmac('sha256', 'wh_secret').update(rawBody).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature(rawBody, whSig, 'wh_secret'), true);
  assert.equal(verifyRazorpayWebhookSignature(`${rawBody} `, whSig, 'wh_secret'), false);
});

test('Entitlement tokens validate signature, uid binding, and expiration', () => {
  const secret = 'ent_secret_key';
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 10_000).toISOString();

  const token = signEntitlementToken(
    { uid: 'user_1', expiresAt: future, orderId: 'order_1', iat: Date.now() },
    secret,
  );
  assert.equal(verifyEntitlementToken(token, secret, 'user_1')?.uid, 'user_1');
  assert.equal(verifyEntitlementToken(token, secret, 'user_other'), null);
  assert.equal(verifyEntitlementToken(`${token}x`, secret, 'user_1'), null);
  assert.equal(verifyEntitlementToken(token, 'wrong_secret', 'user_1'), null);

  const expiredToken = signEntitlementToken(
    { uid: 'user_1', expiresAt: past, orderId: 'order_1', iat: Date.now() },
    secret,
  );
  assert.equal(verifyEntitlementToken(expiredToken, secret, 'user_1'), null);
});

test('toPublicBillingConfig never exposes Razorpay secrets', () => {
  const cfg = getServerBillingConfig({
    RAZORPAY_KEY_ID: 'rzp_live_public',
    RAZORPAY_KEY_SECRET: 'super_secret_value',
    RAZORPAY_WEBHOOK_SECRET: 'webhook_secret_value',
    PREMIUM_PRICE_INR: '399',
    FREE_MAP_LIMIT: '5',
    FREE_AI_DAILY_LIMIT: '4',
    PREMIUM_AI_DAILY_LIMIT: '50',
  });
  assert.equal(cfg.razorpayEnabled, true);
  assert.equal(cfg.priceInr, 399);
  assert.equal(cfg.freeAiDailyLimit, 4);
  assert.equal(cfg.premiumAiDailyLimit, 50);

  const pub = toPublicBillingConfig(cfg) as unknown as Record<string, unknown>;
  assert.equal('razorpayKeySecret' in pub, false);
  assert.equal('razorpayWebhookSecret' in pub, false);
  assert.equal('entitlementSecret' in pub, false);
});

test('BillingStore enforces daily AI limits and activates verified subscriptions', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapsingh-billing-'));
  try {
    const store = new BillingStore(tmpDir);
    const day1 = new Date('2026-06-10T10:00:00Z');
    const day2 = new Date('2026-06-11T10:00:00Z');

    assert.equal((await store.consumeAiQuota('uid:u1', 2, day1)).allowed, true);
    assert.equal((await store.consumeAiQuota('uid:u1', 2, day1)).allowed, true);
    const blocked = await store.consumeAiQuota('uid:u1', 2, day1);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remainingToday, 0);

    // Refunding restores one slot for that same IST day
    await store.refundAiQuota('uid:u1', blocked.dateKey);
    assert.equal((await store.getAiUsageToday('uid:u1', day1)).count, 1);
    assert.equal((await store.consumeAiQuota('uid:u1', 2, day1)).allowed, true);

    // Next day resets cleanly
    assert.equal((await store.consumeAiQuota('uid:u1', 2, day2)).allowed, true);

    await store.saveOrder({
      orderId: 'order_123',
      uid: 'u1',
      email: 'student@example.com',
      amountPaise: 4900,
      priceInr: 49,
      currency: 'INR',
      createdAt: day1.toISOString(),
      status: 'created',
    });
    const sub = await store.markOrderPaidAndActivateSubscription({
      orderId: 'order_123',
      paymentId: 'pay_456',
      uid: 'u1',
      email: 'student@example.com',
      planName: 'MapSingh Pro (Monthly)',
      priceInr: 49,
      durationDays: 30,
      now: day1,
    });
    assert.equal(sub.source, 'razorpay');
    assert.ok((await store.getActiveSubscription('u1', day1.getTime())) !== null);

    const replay = await store.markOrderPaidAndActivateSubscription({
      orderId: 'order_123',
      paymentId: 'pay_456',
      uid: 'u1',
      email: 'student@example.com',
      planName: 'MapSingh Pro (Monthly)',
      priceInr: 49,
      durationDays: 30,
      now: day1,
    });
    assert.equal(replay.expiresAt, sub.expiresAt);

    const restarted = new BillingStore(tmpDir);
    const restored = await restarted.getActiveSubscription('u1', day1.getTime());
    assert.ok(restored);
    assert.equal(restored?.expiresAt, sub.expiresAt);
    await restarted.assertWritable();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('production billing config rejects a short entitlement secret and accepts a dedicated one', () => {
  assert.throws(() => getServerBillingConfig({ NODE_ENV: 'production', ENTITLEMENT_SECRET: 'too-short' }));
  const missing = getServerBillingConfig({ NODE_ENV: 'production' });
  assert.ok(missing.entitlementSecret.length >= 32);
  const cfg = getServerBillingConfig({
    NODE_ENV: 'production',
    ENTITLEMENT_SECRET: 'a-sufficiently-long-entitlement-secret',
    RAZORPAY_KEY_ID: 'rzp_live_public',
    RAZORPAY_KEY_SECRET: 'super_secret_value',
  });
  assert.equal(cfg.entitlementSecret, 'a-sufficiently-long-entitlement-secret');
  assert.notEqual(cfg.entitlementSecret, 'super_secret_value');
});

test('computeDetailedAnalytics produces trend, mode split, and weakest/strongest regions', () => {
  const attempts = [
    {
      id: '1',
      userId: 'u',
      mode: 'map' as const,
      regionId: 'india',
      regionName: 'India',
      subject: 'Geography',
      topic: 'Rivers',
      classLevel: 10,
      score: 400,
      maxScore: 500,
      correctCount: 4,
      firstTryCount: 3,
      totalQuestions: 5,
      accuracy: 80,
      timeSeconds: 50,
      completedAtIso: '2026-06-01T10:00:00Z',
    },
    {
      id: '2',
      userId: 'u',
      mode: 'mcq' as const,
      regionId: 'rajasthan',
      regionName: 'Rajasthan',
      subject: 'History',
      topic: 'Forts',
      classLevel: 9,
      score: 200,
      maxScore: 500,
      correctCount: 2,
      firstTryCount: 1,
      totalQuestions: 5,
      accuracy: 40,
      timeSeconds: 70,
      completedAtIso: '2026-06-02T10:00:00Z',
    },
  ];
  const report = computeDetailedAnalytics(attempts, 45);
  assert.equal(report.totalQuizzes, 2);
  assert.equal(report.overallAccuracy, 60);
  assert.equal(report.weakestRegions[0].regionId, 'rajasthan');
  assert.equal(report.strongestRegions[0].regionId, 'india');
  assert.equal(report.mapStats.accuracy, 80);
  assert.equal(report.mcqStats.accuracy, 40);
  assert.equal(report.subjects[0].subject, 'History');
  assert.ok(report.readinessScore > 0 && report.readinessScore <= 100);
});

test('default billing constants enforce ₹49/month with profitable AI limits', () => {
  assert.equal(DEFAULT_PREMIUM_PRICE_INR, 49);
  assert.equal(DEFAULT_PLAN_DURATION_DAYS, 30);
  assert.equal(DEFAULT_FREE_MAP_LIMIT, 5);
  assert.equal(DEFAULT_FREE_AI_DAILY_LIMIT, 2);
  assert.equal(DEFAULT_PREMIUM_AI_DAILY_LIMIT, 12);
  assert.ok(DEFAULT_PREMIUM_AI_DAILY_LIMIT > DEFAULT_FREE_AI_DAILY_LIMIT);
});

test('computeDecrementedProfileTotals maintains Firestore invariants and resets cleanly to zero', () => {
  const afterFirst = computeDecrementedProfileTotals(
    {
      totalQuizzes: 2,
      totalScore: 600,
      totalMaxScore: 1000,
      totalCorrect: 6,
      totalQuestions: 10,
      totalTimeSeconds: 120,
    },
    {
      score: 200,
      maxScore: 500,
      correctCount: 2,
      totalQuestions: 5,
      timeSeconds: 50,
    },
  );
  assert.deepEqual(afterFirst, {
    totalQuizzes: 1,
    totalScore: 400,
    totalMaxScore: 500,
    totalCorrect: 4,
    totalQuestions: 5,
    totalTimeSeconds: 70,
  });

  // Deleting the final attempt resets every KPI cleanly to 0
  const afterLast = computeDecrementedProfileTotals(afterFirst, {
    score: 400,
    maxScore: 500,
    correctCount: 4,
    totalQuestions: 5,
    timeSeconds: 70,
  });
  assert.deepEqual(afterLast, {
    totalQuizzes: 0,
    totalScore: 0,
    totalMaxScore: 0,
    totalCorrect: 0,
    totalQuestions: 0,
    totalTimeSeconds: 0,
  });

  // Clamps mismatched totals so score <= maxScore and correct <= questions
  const clamped = computeDecrementedProfileTotals(
    {
      totalQuizzes: 2,
      totalScore: 450,
      totalMaxScore: 500,
      totalCorrect: 5,
      totalQuestions: 5,
      totalTimeSeconds: 20,
    },
    {
      score: 0,
      maxScore: 200,
      correctCount: 0,
      totalQuestions: 2,
      timeSeconds: 40,
    },
  );
  assert.equal(clamped.totalQuizzes, 1);
  assert.equal(clamped.totalMaxScore, 300);
  assert.equal(clamped.totalScore, 300);
  assert.equal(clamped.totalQuestions, 3);
  assert.equal(clamped.totalCorrect, 3);
  assert.equal(clamped.totalTimeSeconds, 0);
});

test('ADMIN_EMAILS trims, lowercases, and ignores invalid entries for admin Pro access', () => {
  const cfg = getServerBillingConfig({
    ADMIN_EMAILS: ' Owner@Example.com , invalid-entry , ,second.admin@example.org ',
  });
  assert.deepEqual(cfg.adminEmails, ['owner@example.com', 'second.admin@example.org']);
});

test('isEligibleStudent accepts verified Google and Email OTP custom-token users only', () => {
  assert.equal(
    isEligibleStudent({ uid: 'u1', email: 'a@example.com', emailVerified: true, signInProvider: 'google.com' }),
    true,
  );
  assert.equal(
    isEligibleStudent({ uid: 'u2', email: 'b@example.com', emailVerified: true, signInProvider: 'custom' }),
    true,
  );
  assert.equal(
    isEligibleStudent({ uid: 'u3', email: 'c@example.com', emailVerified: false, signInProvider: 'custom' }),
    false,
  );
  assert.equal(
    isEligibleStudent({ uid: 'u4', email: '', emailVerified: true, signInProvider: 'custom' }),
    false,
  );
  assert.equal(
    isEligibleStudent({ uid: 'u5', email: 'd@example.com', emailVerified: true, signInProvider: 'anonymous' }),
    false,
  );
});
