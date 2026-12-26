import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sql, usesDatabase, withDatabaseTransaction } from '../lib/db';
import {
  DEFAULT_FREE_AI_DAILY_LIMIT,
  DEFAULT_FREE_MAP_LIMIT,
  DEFAULT_PLAN_DURATION_DAYS,
  DEFAULT_PLAN_NAME,
  DEFAULT_PREMIUM_AI_DAILY_LIMIT,
  DEFAULT_PREMIUM_PRICE_INR,
  getIstDateKey,
  getRemainingAiQuota,
  type BillingPublicConfig,
} from './billing';

export interface ServerBillingConfig extends BillingPublicConfig {
  razorpayKeySecret: string | null;
  razorpayWebhookSecret: string | null;
  adminEmails: string[];
  entitlementSecret: string;
}

export interface SubscriptionRecord {
  uid: string;
  email: string;
  planName: string;
  priceInr: number;
  orderId: string;
  paymentId: string;
  startedAt: string;
  expiresAt: string;
  source: 'razorpay' | 'admin';
}

export interface PaymentOrderRecord {
  orderId: string;
  uid: string;
  email: string;
  amountPaise: number;
  priceInr: number;
  currency: 'INR';
  createdAt: string;
  status: 'created' | 'paid';
  paymentId?: string;
}

interface DailyUsageEntry {
  dateKey: string;
  count: number;
}

interface BillingStoreData {
  subscriptions: Record<string, SubscriptionRecord>;
  orders: Record<string, PaymentOrderRecord>;
  aiUsage: Record<string, DailyUsageEntry>;
  processedPayments: Record<string, { orderId: string; uid: string; activatedAt: string }>;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  signInProvider: string;
}

export class FirebaseAuthError extends Error {
  readonly status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'FirebaseAuthError';
    this.status = status;
  }
}

export interface EntitlementTokenPayload {
  uid: string;
  expiresAt: string;
  orderId: string;
  iat: number;
}

const DEV_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_CACHE_TTL_MS = 60_000;
const tokenCache = new Map<string, { user: VerifiedFirebaseUser; expiresAt: number }>();
const tokenLookupWindows = new Map<string, number[]>();

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function getServerBillingConfig(env: NodeJS.ProcessEnv = process.env): ServerBillingConfig {
  const keyId = env.RAZORPAY_KEY_ID?.trim() || null;
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim() || null;
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim() || null;
  const razorpayEnabled = Boolean(keyId && keySecret);
  const adminEmails = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.includes('@'));

  const configuredSecret = env.ENTITLEMENT_SECRET?.trim() || '';
  const isProd = env.NODE_ENV === 'production';
  if (isProd && configuredSecret.length > 0 && configuredSecret.length < 32) {
    throw new Error('ENTITLEMENT_SECRET must be at least 32 characters when it is set.');
  }
  if (isProd && configuredSecret.length < 32) {
    console.warn('[billing] ENTITLEMENT_SECRET is missing; using a process-only fallback until a permanent secret is set.');
  }
  const entitlementSecret = configuredSecret || DEV_FALLBACK_SECRET;

  return {
    razorpayEnabled,
    razorpayKeyId: razorpayEnabled ? keyId : null,
    razorpayKeySecret: razorpayEnabled ? keySecret : null,
    razorpayWebhookSecret: webhookSecret,
    priceInr: parsePositiveInt(env.PREMIUM_PRICE_INR, DEFAULT_PREMIUM_PRICE_INR, 1, 100000),
    planName: env.PREMIUM_PLAN_NAME?.trim() || DEFAULT_PLAN_NAME,
    durationDays: parsePositiveInt(env.PLAN_DURATION_DAYS, DEFAULT_PLAN_DURATION_DAYS, 1, 3650),
    freeMapLimit: parsePositiveInt(env.FREE_MAP_LIMIT, DEFAULT_FREE_MAP_LIMIT, 1, 45),
    freeAiDailyLimit: parsePositiveInt(env.FREE_AI_DAILY_LIMIT, DEFAULT_FREE_AI_DAILY_LIMIT, 0, 500),
    premiumAiDailyLimit: parsePositiveInt(
      env.PREMIUM_AI_DAILY_LIMIT,
      DEFAULT_PREMIUM_AI_DAILY_LIMIT,
      1,
      2000,
    ),
    adminEmails,
    entitlementSecret,
  };
}

export function toPublicBillingConfig(cfg: ServerBillingConfig): BillingPublicConfig {
  return {
    razorpayEnabled: cfg.razorpayEnabled,
    razorpayKeyId: cfg.razorpayKeyId,
    priceInr: cfg.priceInr,
    planName: cfg.planName,
    durationDays: cfg.durationDays,
    freeMapLimit: cfg.freeMapLimit,
    freeAiDailyLimit: cfg.freeAiDailyLimit,
    premiumAiDailyLimit: cfg.premiumAiDailyLimit,
  };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string,
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexEqual(expected, signature.trim().toLowerCase());
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string,
  webhookSecret: string,
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');
  return timingSafeHexEqual(expected, signatureHeader.trim().toLowerCase());
}

export function signEntitlementToken(payload: EntitlementTokenPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyEntitlementToken(
  token: string | null | undefined,
  secret: string,
  expectedUid?: string,
  nowMs: number = Date.now(),
): EntitlementTokenPayload | null {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!timingSafeHexEqual(expectedSig, sig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<EntitlementTokenPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.expiresAt !== 'string' ||
      typeof parsed.orderId !== 'string' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    if (expectedUid && parsed.uid !== expectedUid) return null;
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) return null;
    return {
      uid: parsed.uid,
      expiresAt: parsed.expiresAt,
      orderId: parsed.orderId,
      iat: parsed.iat,
    };
  } catch {
    return null;
  }
}

function tokenCacheKey(idToken: string): string {
  return crypto.createHash('sha256').update(idToken).digest('hex');
}

function allowTokenLookup(ipKey: string, maxPerMinute = 60, nowMs = Date.now()): boolean {
  const cutoff = nowMs - 60_000;
  if (tokenLookupWindows.size > 5000) {
    for (const [key, stamps] of tokenLookupWindows.entries()) {
      if (stamps.every((t) => t <= cutoff)) tokenLookupWindows.delete(key);
    }
  }
  const prev = (tokenLookupWindows.get(ipKey) ?? []).filter((t) => t > cutoff);
  if (prev.length === 0) tokenLookupWindows.delete(ipKey);
  if (prev.length >= maxPerMinute) {
    tokenLookupWindows.set(ipKey, prev);
    return false;
  }
  prev.push(nowMs);
  tokenLookupWindows.set(ipKey, prev);
  return true;
}

export async function verifyFirebaseIdToken(
  idToken: string | null | undefined,
  firebaseApiKey: string | null | undefined,
  lookupIp = 'unknown',
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || !firebaseApiKey || idToken.length > 4096) return null;

  const cacheKey = tokenCacheKey(idToken);
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  if (!allowTokenLookup(lookupIp)) {
    throw new FirebaseAuthError('Too many sign-in checks. Please wait a moment and try again.', 429);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      },
    );
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      return null;
    }
    if (!resp.ok) {
      throw new FirebaseAuthError('Unable to verify sign-in right now. Please try again.', 503);
    }
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    const providers = Array.isArray(user.providerUserInfo) ? user.providerUserInfo : [];
    let signInProvider = providers.some((p) => p.providerId === 'google.com')
      ? 'google.com'
      : (providers[0]?.providerId ?? '');
    if (!signInProvider) {
      try {
        const payloadPart = idToken.split('.')[1];
        if (payloadPart) {
          const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as {
            firebase?: { sign_in_provider?: string };
          };
          signInProvider = payload.firebase?.sign_in_provider ?? '';
        }
      } catch {
        signInProvider = '';
      }
    }
    const verified: VerifiedFirebaseUser = {
      uid: user.localId,
      email: (user.email ?? '').toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
      signInProvider,
    };
    tokenCache.set(cacheKey, { user: verified, expiresAt: Date.now() + TOKEN_CACHE_TTL_MS });
    if (tokenCache.size > 5000) {
      const now = Date.now();
      for (const [key, entry] of tokenCache.entries()) {
        if (entry.expiresAt <= now) tokenCache.delete(key);
      }
    }
    return verified;
  } catch (err) {
    if (err instanceof FirebaseAuthError) throw err;
    throw new FirebaseAuthError('Unable to verify sign-in right now. Please try again.', 503);
  } finally {
    clearTimeout(timer);
  }
}

export function isEligibleStudent(user: VerifiedFirebaseUser | null): user is VerifiedFirebaseUser {
  return Boolean(
    user &&
      user.emailVerified &&
      (user.signInProvider === 'google.com' || user.signInProvider === 'custom') &&
      user.email,
  );
}

// Persistent JSON billing/quota store (falls back cleanly to in-memory if FS is read-only)
export class BillingStore {
  private readonly filePath: string;
  private readonly useDatabase: boolean;
  private data: BillingStoreData;
  private burstWindows = new Map<string, number[]>();
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(storeDir?: string) {
    const dir = storeDir ?? process.env.BILLING_STORE_PATH?.trim() ?? path.resolve(process.cwd(), '.data');
    this.filePath = path.join(dir, 'billing-store.json');
    this.useDatabase = !storeDir && usesDatabase();
    this.data = this.emptyData();
    if (!this.useDatabase) {
      this.data = this.loadFile();
    }
  }

  async hydrate(): Promise<void> {
    if (this.useDatabase) {
      this.data = await this.loadDatabase();
    }
  }

  private emptyData(): BillingStoreData {
    return { subscriptions: {}, orders: {}, aiUsage: {}, processedPayments: {} };
  }

  private normalize(parsed: Partial<BillingStoreData> | null | undefined): BillingStoreData {
    return {
      subscriptions: parsed?.subscriptions ?? {},
      orders: parsed?.orders ?? {},
      aiUsage: parsed?.aiUsage ?? {},
      processedPayments: parsed?.processedPayments ?? {},
    };
  }

  private loadFile(): BillingStoreData {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        return this.normalize(JSON.parse(raw) as Partial<BillingStoreData>);
      }
    } catch {
      // Corrupt or unreadable file — start fresh in memory
    }
    return this.emptyData();
  }

  private async loadDatabase(): Promise<BillingStoreData> {
    const rows = await sql<{ payload: BillingStoreData | string }>(
      'select payload from billing_state where id = $1',
      ['default'],
    );
    const payload = rows[0]?.payload;
    if (!payload) return this.emptyData();
    const parsed = typeof payload === 'string' ? (JSON.parse(payload) as Partial<BillingStoreData>) : payload;
    return this.normalize(parsed);
  }

  private runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async mutate<T>(mutator: (data: BillingStoreData) => T): Promise<T> {
    return this.runExclusive(async () => {
      if (this.useDatabase) {
        return withDatabaseTransaction(async (query) => {
          const rows = await query<{ payload: BillingStoreData | string }>(
            'select payload from billing_state where id = $1 for update',
            ['default'],
          );
          const payload = rows[0]?.payload;
          const parsed =
            !payload
              ? undefined
              : typeof payload === 'string'
                ? (JSON.parse(payload) as Partial<BillingStoreData>)
                : payload;
          const data = this.normalize(parsed);
          const result = mutator(data);
          await query(
            `insert into billing_state (id, payload, updated_at)
             values ($1, $2::jsonb, now())
             on conflict (id) do update set payload = excluded.payload, updated_at = now()`,
            ['default', JSON.stringify(data)],
          );
          this.data = data;
          return result;
        });
      }
      this.data = this.loadFile();
      const result = mutator(this.data);
      await this.persist();
      return result;
    });
  }

  private async reload(): Promise<void> {
    this.data = this.useDatabase ? await this.loadDatabase() : this.loadFile();
  }

  private async persist(): Promise<void> {
    if (this.useDatabase) {
      await sql(
        `insert into billing_state (id, payload, updated_at)
         values ($1, $2::jsonb, now())
         on conflict (id) do update set payload = excluded.payload, updated_at = now()`,
        ['default', JSON.stringify(this.data)],
      );
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      const fd = fs.openSync(tmp, 'w');
      try {
        fs.writeFileSync(fd, JSON.stringify(this.data, null, 2), 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[billing] Could not persist billing store to disk:', err instanceof Error ? err.message : err);
    }
  }

  async assertWritable(): Promise<void> {
    if (this.useDatabase) {
      await this.hydrate();
      await sql('select 1');
      return;
    }
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const probe = `${this.filePath}.probe`;
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
  }

  async saveOrder(order: PaymentOrderRecord): Promise<void> {
    await this.mutate((data) => {
      data.orders[order.orderId] = order;
    });
  }

  async getOrder(orderId: string): Promise<PaymentOrderRecord | null> {
    await this.reload();
    return this.data.orders[orderId] ?? null;
  }

  async markOrderPaidAndActivateSubscription(params: {
    orderId: string;
    paymentId: string;
    uid: string;
    email: string;
    planName: string;
    priceInr: number;
    durationDays: number;
    now?: Date;
  }): Promise<SubscriptionRecord> {
    return this.mutate((data) => {
      const now = params.now ?? new Date();
      const existingOrder = data.orders[params.orderId];
      const processed = data.processedPayments[params.paymentId];
      if (
        (existingOrder?.status === 'paid' && existingOrder.paymentId === params.paymentId) ||
        (processed && processed.orderId === params.orderId && processed.uid === params.uid)
      ) {
        const current = data.subscriptions[params.uid];
        if (current) return current;
      }
      if (processed && (processed.orderId !== params.orderId || processed.uid !== params.uid)) {
        const current = data.subscriptions[processed.uid];
        if (current) return current;
      }

      const existingSub = data.subscriptions[params.uid];
      const baseMs =
        existingSub && Date.parse(existingSub.expiresAt) > now.getTime()
          ? Date.parse(existingSub.expiresAt)
          : now.getTime();
      const expiresAt = new Date(baseMs + params.durationDays * 24 * 60 * 60 * 1000).toISOString();

      const sub: SubscriptionRecord = {
        uid: params.uid,
        email: params.email,
        planName: params.planName,
        priceInr: params.priceInr,
        orderId: params.orderId,
        paymentId: params.paymentId,
        startedAt: now.toISOString(),
        expiresAt,
        source: 'razorpay',
      };
      data.subscriptions[params.uid] = sub;

      const order = data.orders[params.orderId];
      if (order) {
        order.status = 'paid';
        order.paymentId = params.paymentId;
      }
      data.processedPayments[params.paymentId] = {
        orderId: params.orderId,
        uid: params.uid,
        activatedAt: now.toISOString(),
      };

      return sub;
    });
  }

  async getActiveSubscription(uid: string, nowMs: number = Date.now()): Promise<SubscriptionRecord | null> {
    await this.reload();
    const sub = this.data.subscriptions[uid];
    if (!sub) return null;
    if (Date.parse(sub.expiresAt) <= nowMs) return null;
    return sub;
  }

  async getAiUsageToday(subjectKey: string, now: Date = new Date()): Promise<{ dateKey: string; count: number }> {
    await this.reload();
    const dateKey = getIstDateKey(now);
    const entry = this.data.aiUsage[subjectKey];
    if (!entry || entry.dateKey !== dateKey) {
      return { dateKey, count: 0 };
    }
    return { dateKey, count: Math.max(0, entry.count) };
  }

  async consumeAiQuota(
    subjectKey: string,
    dailyLimit: number,
    now: Date = new Date(),
  ): Promise<{
    allowed: boolean;
    dateKey: string;
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
  }> {
    return this.mutate((data) => {
      const dateKey = getIstDateKey(now);
      const entry = data.aiUsage[subjectKey];
      const currentCount = entry && entry.dateKey === dateKey ? Math.max(0, entry.count) : 0;
      if (currentCount >= dailyLimit) {
        return {
          allowed: false,
          dateKey,
          usedToday: currentCount,
          dailyLimit,
          remainingToday: 0,
        };
      }
      const nextCount = currentCount + 1;
      data.aiUsage[subjectKey] = { dateKey, count: nextCount };

      // Keep map compact by pruning stale date keys when large
      const keys = Object.keys(data.aiUsage);
      if (keys.length > 5000) {
        for (const k of keys) {
          if (data.aiUsage[k].dateKey !== dateKey) {
            delete data.aiUsage[k];
          }
        }
      }
      return {
        allowed: true,
        dateKey,
        usedToday: nextCount,
        dailyLimit,
        remainingToday: getRemainingAiQuota(nextCount, dailyLimit),
      };
    });
  }

  async refundAiQuota(subjectKey: string, dateKey: string): Promise<void> {
    await this.mutate((data) => {
      const entry = data.aiUsage[subjectKey];
      if (!entry || entry.dateKey !== dateKey || entry.count <= 0) return;
      entry.count -= 1;
      if (entry.count === 0) {
        delete data.aiUsage[subjectKey];
      }
    });
  }

  async getProcessedPayment(paymentId: string): Promise<{ orderId: string; uid: string; activatedAt: string } | null> {
    await this.reload();
    return this.data.processedPayments[paymentId] ?? null;
  }

  checkBurstRateLimit(ipKey: string, maxPerMinute = 20, nowMs: number = Date.now()): boolean {
    const cutoff = nowMs - 60_000;
    const prev = (this.burstWindows.get(ipKey) ?? []).filter((t) => t > cutoff);
    if (prev.length >= maxPerMinute) {
      this.burstWindows.set(ipKey, prev);
      return false;
    }
    prev.push(nowMs);
    this.burstWindows.set(ipKey, prev);
    if (this.burstWindows.size > 5000) {
      for (const [key, list] of this.burstWindows.entries()) {
        if (list.every((t) => t <= cutoff)) this.burstWindows.delete(key);
      }
    }
    return true;
  }
}
