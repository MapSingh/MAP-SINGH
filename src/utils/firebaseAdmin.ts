import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cachedDb: Firestore | null | undefined;

function readServiceAccount(): Record<string, unknown> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (raw) {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      console.error('[firebase-admin] FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
      return null;
    }
  }
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath && fs.existsSync(credPath)) {
    try {
      return JSON.parse(fs.readFileSync(credPath, 'utf8')) as Record<string, unknown>;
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

export function getAdminFirestore(): Firestore | null {
  if (cachedDb !== undefined) return cachedDb;
  try {
    let app: App;
    if (getApps().length > 0) {
      app = getApps()[0]!;
    } else {
      const serviceAccount = readServiceAccount();
      if (serviceAccount) {
        app = initializeApp({
          credential: cert(serviceAccount as Parameters<typeof cert>[0]),
          projectId: typeof serviceAccount.project_id === 'string' ? serviceAccount.project_id : undefined,
        });
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        app = initializeApp({ credential: applicationDefault() });
      } else {
        cachedDb = null;
        return null;
      }
    }
    const databaseId = readDatabaseId();
    cachedDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    return cachedDb;
  } catch (err) {
    console.error('[firebase-admin] Failed to initialize:', err instanceof Error ? err.message : err);
    cachedDb = null;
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
