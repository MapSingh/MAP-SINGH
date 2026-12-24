import type { User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import {
  DEFAULT_BILLING_PUBLIC_CONFIG,
  type AiUsageStatus,
  type BillingStatusResponse,
} from '../utils/billing';

export const DEFAULT_BILLING_STATUS: BillingStatusResponse = {
  ...DEFAULT_BILLING_PUBLIC_CONFIG,
  isPremium: false,
  planExpiresAt: null,
  planSource: null,
  authenticated: false,
  aiUsedToday: 0,
  aiDailyLimit: DEFAULT_BILLING_PUBLIC_CONFIG.freeAiDailyLimit,
  aiRemainingToday: DEFAULT_BILLING_PUBLIC_CONFIG.freeAiDailyLimit,
  dateKey: '',
};

const ENTITLEMENT_STORAGE_PREFIX = 'atlasquiz_entitlement_v1_';

export interface CloudBillingRecord {
  uid: string;
  planName: string;
  priceInr: number;
  orderId: string;
  paymentId: string;
  expiresAt: string;
  entitlementToken: string;
}

export function getStoredEntitlementToken(uid: string | null | undefined): string | null {
  if (!uid) return null;
  try {
    return localStorage.getItem(`${ENTITLEMENT_STORAGE_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

export function saveStoredEntitlementToken(uid: string, token: string): void {
  try {
    localStorage.setItem(`${ENTITLEMENT_STORAGE_PREFIX}${uid}`, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredEntitlementToken(uid: string | null | undefined): void {
  if (!uid) return;
  try {
    localStorage.removeItem(`${ENTITLEMENT_STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Saves the server-signed HMAC entitlement token under /users/{uid}/billing/subscription
 * so paid students keep Pro when switching phones, clearing browser data, or after server restarts.
 */
export async function saveCloudEntitlement(record: CloudBillingRecord): Promise<void> {
  if (!record.uid || !record.entitlementToken || record.entitlementToken.length > 1024) return;
  try {
    await setDoc(doc(db, 'users', record.uid, 'billing', 'subscription'), {
      uid: record.uid,
      planName: record.planName.slice(0, 80) || DEFAULT_BILLING_PUBLIC_CONFIG.planName,
      priceInr: Math.max(1, Math.min(100000, Math.round(record.priceInr || DEFAULT_BILLING_PUBLIC_CONFIG.priceInr))),
      orderId: record.orderId.slice(0, 80),
      paymentId: record.paymentId.slice(0, 80),
      expiresAt: record.expiresAt.slice(0, 40),
      entitlementToken: record.entitlementToken,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if offline or profile doc not created yet; localStorage copy stays intact
  }
}

export async function loadCloudEntitlementToken(uid: string): Promise<string | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'billing', 'subscription'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const token = typeof data?.entitlementToken === 'string' ? data.entitlementToken.trim() : '';
    return token.length >= 20 && token.length <= 1024 ? token : null;
  } catch {
    return null;
  }
}

export async function clearCloudEntitlement(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'billing', 'subscription'));
  } catch {
    // Ignore if missing
  }
}

export async function buildBillingAuthHeaders(
  user: User | null,
  explicitEntitlementToken?: string | null,
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (!user) return headers;
  try {
    const idToken = await user.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Leave unauthenticated header if token retrieval fails
  }
  const ent = explicitEntitlementToken ?? getStoredEntitlementToken(user.uid);
  if (ent) {
    headers['X-Entitlement-Token'] = ent;
  }
  return headers;
}

export async function fetchBillingStatus(user: User | null): Promise<BillingStatusResponse> {
  try {
    let entToken = user ? getStoredEntitlementToken(user.uid) : null;
    if (user && !entToken) {
      // Cross-device / post-clear restore: fetch the server-signed HMAC token from Firestore
      const cloudToken = await loadCloudEntitlementToken(user.uid);
      if (cloudToken) {
        entToken = cloudToken;
        saveStoredEntitlementToken(user.uid, cloudToken);
      }
    }
    const headers = await buildBillingAuthHeaders(user, entToken);
    const resp = await fetch('/api/billing/status', { headers });
    if (!resp.ok) return DEFAULT_BILLING_STATUS;
    const data = (await resp.json()) as Partial<BillingStatusResponse>;
    if (user && typeof data.entitlementToken === 'string' && data.entitlementToken.length >= 20) {
      saveStoredEntitlementToken(user.uid, data.entitlementToken);
    }

    // If localStorage had an expired/rejected token, check Firestore once for a newer renewal
    if (user && !data.isPremium && entToken) {
      const cloudToken = await loadCloudEntitlementToken(user.uid);
      if (cloudToken && cloudToken !== entToken) {
        const retryHeaders = await buildBillingAuthHeaders(user, cloudToken);
        const retryResp = await fetch('/api/billing/status', { headers: retryHeaders });
        if (retryResp.ok) {
          const retryData = (await retryResp.json()) as Partial<BillingStatusResponse>;
          if (retryData.isPremium) {
            saveStoredEntitlementToken(user.uid, cloudToken);
          }
          return {
            ...DEFAULT_BILLING_STATUS,
            ...retryData,
          };
        }
      }
    }

    return {
      ...DEFAULT_BILLING_STATUS,
      ...data,
    };
  } catch {
    return DEFAULT_BILLING_STATUS;
  }
}

interface RazorpayOrderResponse {
  orderId: string;
  amount: number;
  currency: 'INR';
  keyId: string;
  priceInr: number;
  planName: string;
  durationDays: number;
}

interface RazorpayVerifyResponse {
  verified: boolean;
  isPremium: boolean;
  planExpiresAt: string;
  planSource: 'razorpay';
  planName?: string;
  priceInr?: number;
  orderId?: string;
  paymentId?: string;
  entitlementToken: string;
  aiUsedToday: number;
  aiDailyLimit: number;
  aiRemainingToday: number;
  dateKey: string;
}

interface RazorpayHandlerPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      razorpayScriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return razorpayScriptPromise;
}

export async function startRazorpayUpgrade(params: {
  user: User;
  displayName: string;
  onVerified: (usage: AiUsageStatus, planExpiresAt: string) => void;
}): Promise<{ status: 'completed' | 'cancelled' }> {
  const authHeaders = await buildBillingAuthHeaders(params.user);
  const orderResp = await fetch('/api/payments/razorpay/create-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
  });

  const orderData = (await orderResp.json().catch(() => ({}))) as Partial<RazorpayOrderResponse> & {
    error?: string;
  };
  if (!orderResp.ok || !orderData.orderId || !orderData.keyId || !orderData.amount) {
    throw new Error(orderData.error || 'Could not start Razorpay checkout.');
  }

  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load Razorpay Checkout. Please check your internet connection.');
  }

  return new Promise<{ status: 'completed' | 'cancelled' }>((resolve, reject) => {
    const RazorpayClass = window.Razorpay!;
    let settled = false;

    const rzp = new RazorpayClass({
      key: orderData.keyId,
      amount: orderData.amount,
      currency: orderData.currency ?? 'INR',
      name: 'AtlasQuiz',
      description: orderData.planName ?? DEFAULT_BILLING_PUBLIC_CONFIG.planName,
      order_id: orderData.orderId,
      prefill: {
        name: params.displayName || params.user.displayName || '',
        email: params.user.email || '',
      },
      theme: {
        color: '#0369a1',
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            resolve({ status: 'cancelled' });
          }
        },
      },
      handler: async (paymentPayload: RazorpayHandlerPayload) => {
        try {
          const freshHeaders = await buildBillingAuthHeaders(params.user);
          const verifyResp = await fetch('/api/payments/razorpay/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...freshHeaders,
            },
            body: JSON.stringify(paymentPayload),
          });
          const verifyData = (await verifyResp.json().catch(() => ({}))) as Partial<RazorpayVerifyResponse> & {
            error?: string;
          };
          if (!verifyResp.ok || !verifyData.verified || !verifyData.entitlementToken) {
            throw new Error(verifyData.error || 'Payment verification failed.');
          }

          saveStoredEntitlementToken(params.user.uid, verifyData.entitlementToken);
          await saveCloudEntitlement({
            uid: params.user.uid,
            planName: verifyData.planName ?? orderData.planName ?? DEFAULT_BILLING_PUBLIC_CONFIG.planName,
            priceInr: verifyData.priceInr ?? orderData.priceInr ?? DEFAULT_BILLING_PUBLIC_CONFIG.priceInr,
            orderId: verifyData.orderId ?? paymentPayload.razorpay_order_id,
            paymentId: verifyData.paymentId ?? paymentPayload.razorpay_payment_id,
            expiresAt: verifyData.planExpiresAt ?? '',
            entitlementToken: verifyData.entitlementToken,
          });
          params.onVerified(
            {
              dateKey: verifyData.dateKey ?? '',
              aiUsedToday: verifyData.aiUsedToday ?? 0,
              aiDailyLimit: verifyData.aiDailyLimit ?? DEFAULT_BILLING_PUBLIC_CONFIG.premiumAiDailyLimit,
              aiRemainingToday: verifyData.aiRemainingToday ?? DEFAULT_BILLING_PUBLIC_CONFIG.premiumAiDailyLimit,
              isPremium: true,
            },
            verifyData.planExpiresAt ?? '',
          );

          if (!settled) {
            settled = true;
            resolve({ status: 'completed' });
          }
        } catch (err) {
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      },
    });

    rzp.on('payment.failed', (failure) => {
      if (!settled) {
        settled = true;
        reject(new Error(failure?.error?.description || 'Payment failed. Please try again.'));
      }
    });

    rzp.open();
  });
}
