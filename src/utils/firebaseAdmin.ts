import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cachedApp: App | null | undefined;
let cachedDb: Firestore | null | undefined;
let cachedAuth: Auth | null | undefined;

function parseServiceAccountString(input: string): Record<string, unknown> | null {
  let text = input.trim();
  if (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))
  ) {
    text = text.slice(1, -1).trim();
  }
  if (!text) return null;
  if (!text.startsWith('{')) {
    try {
      const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) text = decoded;
    } catch {
      // fall through to JSON.parse error handling
    }
  }
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (typeof parsed.private_key === 'string' && parsed.private_key.includes('\\n')) {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

function readServiceAccount(): Record<string, unknown> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (raw) {
    try {
      return parseServiceAccountString(raw);
    } catch {
      console.error('[firebase-admin] FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
      return null;
    }
  }
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath && fs.existsSync(credPath)) {
    try {
      return parseServiceAccountString(fs.readFileSync(credPath, 'utf8'));
    } catch {
      console.error('[firebase-admin] GOOGLE_APPLICATION_CREDENTIALS could not be read.');
      return null;
    }
  }
  return null;
}

function readDatabaseId(): string | undefined {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return undefined;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { firestoreDatabaseId?: string };
    const databaseId = parsed.firestoreDatabaseId?.trim();
    return databaseId && databaseId !== '(default)' ? databaseId : undefined;
  } catch {
    return undefined;
  }
}

export function getAdminApp(): App | null {
  if (cachedApp !== undefined) return cachedApp;
  try {
    if (getApps().length > 0) {
      cachedApp = getApps()[0]!;
      return cachedApp;
    }
    const serviceAccount = readServiceAccount();
    if (serviceAccount) {
      cachedApp = initializeApp({
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
        projectId: typeof serviceAccount.project_id === 'string' ? serviceAccount.project_id : undefined,
      });
      return cachedApp;
    }
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      cachedApp = initializeApp({ credential: applicationDefault() });
      return cachedApp;
    }
    cachedApp = null;
    return null;
  } catch (err) {
    console.error('[firebase-admin] Failed to initialize:', err instanceof Error ? err.message : err);
    cachedApp = null;
    return null;
  }
}

export function getAdminFirestore(): Firestore | null {
  if (cachedDb !== undefined) return cachedDb;
  const app = getAdminApp();
  if (!app) {
    cachedDb = null;
    return null;
  }
  try {
    const databaseId = readDatabaseId();
    cachedDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    return cachedDb;
  } catch (err) {
    console.error('[firebase-admin] Failed to initialize Firestore:', err instanceof Error ? err.message : err);
    cachedDb = null;
    return null;
  }
}

export function getAdminAuth(): Auth | null {
  if (cachedAuth !== undefined) return cachedAuth;
  const app = getAdminApp();
  if (!app) {
    cachedAuth = null;
    return null;
  }
  try {
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch (err) {
    console.error('[firebase-admin] Failed to initialize Auth:', err instanceof Error ? err.message : err);
    cachedAuth = null;
    return null;
  }
}

export async function writeCloudBillingSubscription(record: {
  uid: string;
  planName: string;
  priceInr: number;
  orderId: string;
  paymentId: string;
  expiresAt: string;
  entitlementToken: string;
}): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  const expiresAtMs = Date.parse(record.expiresAt);
  if (!record.uid || !record.entitlementToken || !Number.isFinite(expiresAtMs)) return false;
  await db.doc(`users/${record.uid}/billing/subscription`).set({
    uid: record.uid,
    planName: record.planName.slice(0, 80),
    priceInr: Math.max(1, Math.min(100000, Math.round(record.priceInr))),
    orderId: record.orderId.slice(0, 80),
    paymentId: record.paymentId.slice(0, 80),
    expiresAt: record.expiresAt.slice(0, 40),
    expiresAtMs,
    entitlementToken: record.entitlementToken,
    updatedAt: new Date(),
  });
  return true;
}
