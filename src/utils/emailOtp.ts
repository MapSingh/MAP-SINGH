import crypto from 'node:crypto';

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_SENDS_PER_HOUR = 6;
const OTP_SEND_WINDOW_MS = 60 * 60 * 1000; // 1 hour

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_CODE_RE = /^\d{6}$/;

export interface OtpChallengeRecord {
  emailHash: string;
  codeHash: string;
  salt: string;
  expiresAtMs: number;
  attempts: number;
  lastSentAtMs: number;
  sendTimestamps: number[];
}

export interface OtpChallengeStorage {
  get(emailHash: string): Promise<OtpChallengeRecord | null>;
  set(emailHash: string, record: OtpChallengeRecord): Promise<void>;
  delete(emailHash: string): Promise<void>;
}

export class MemoryOtpStorage implements OtpChallengeStorage {
  private readonly records = new Map<string, OtpChallengeRecord>();

  async get(emailHash: string): Promise<OtpChallengeRecord | null> {
    const rec = this.records.get(emailHash);
    return rec ? { ...rec, sendTimestamps: [...rec.sendTimestamps] } : null;
  }

  async set(emailHash: string, record: OtpChallengeRecord): Promise<void> {
    this.records.set(emailHash, { ...record, sendTimestamps: [...record.sendTimestamps] });
    if (this.records.size > 5000) {
      const now = Date.now();
      for (const [key, entry] of this.records.entries()) {
        const recentSends = entry.sendTimestamps.some((t) => now - t < OTP_SEND_WINDOW_MS);
        if (entry.expiresAtMs <= now && !recentSends) {
          this.records.delete(key);
        }
      }
    }
  }

  async delete(emailHash: string): Promise<void> {
    this.records.delete(emailHash);
  }
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 160) return null;
  if (!EMAIL_RE.test(trimmed)) return null;
  if (trimmed.includes('..')) return null;
  return trimmed;
}

export function isValidOtpCode(raw: unknown): raw is string {
  return typeof raw === 'string' && OTP_CODE_RE.test(raw.trim());
}

export function hashEmailKey(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtpCode(email: string, code: string, salt: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${email.trim().toLowerCase()}|${salt}|${code.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(
  email: string,
  code: string,
  salt: string,
  expectedHash: string,
  secret: string,
): boolean {
  const actualHex = hashOtpCode(email, code, salt, secret);
  if (actualHex.length !== expectedHash.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(actualHex, 'hex'), Buffer.from(expectedHash, 'hex'));
  } catch {
    return false;
  }
}

export type OtpSendCheckResult =
  | { allowed: true; recentSends: number[] }
  | { allowed: false; reason: 'cooldown' | 'hourly_limit'; retryAfterSeconds: number };

export type OtpVerifyResult =
  | { status: 'ok' }
  | { status: 'expired' }
  | { status: 'invalid'; attemptsRemaining: number }
  | { status: 'locked' };

export class EmailOtpStore {
  private readonly storage: OtpChallengeStorage;

  constructor(storage: OtpChallengeStorage = new MemoryOtpStorage()) {
    this.storage = storage;
  }

  async checkCanSend(email: string, nowMs: number = Date.now()): Promise<OtpSendCheckResult> {
    const emailHash = hashEmailKey(email);
    const existing = await this.storage.get(emailHash);
    if (!existing) {
      return { allowed: true, recentSends: [] };
    }
    const elapsed = nowMs - existing.lastSentAtMs;
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      return {
        allowed: false,
        reason: 'cooldown',
        retryAfterSeconds: Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000)),
      };
    }
    const recentSends = existing.sendTimestamps.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS);
    if (recentSends.length >= OTP_MAX_SENDS_PER_HOUR) {
      const oldest = Math.min(...recentSends);
      return {
        allowed: false,
        reason: 'hourly_limit',
        retryAfterSeconds: Math.max(1, Math.ceil((OTP_SEND_WINDOW_MS - (nowMs - oldest)) / 1000)),
      };
    }
    return { allowed: true, recentSends };
  }

  async saveChallenge(
    email: string,
    code: string,
    secret: string,
    recentSends: number[],
    nowMs: number = Date.now(),
  ): Promise<void> {
    const emailHash = hashEmailKey(email);
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = hashOtpCode(email, code, salt, secret);
    const updatedSends = [...recentSends.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS), nowMs];
    await this.storage.set(emailHash, {
      emailHash,
      codeHash,
      salt,
      expiresAtMs: nowMs + OTP_TTL_MS,
      attempts: 0,
      lastSentAtMs: nowMs,
      sendTimestamps: updatedSends,
    });
  }

  async clearActiveCode(email: string): Promise<void> {
    const emailHash = hashEmailKey(email);
    await this.storage.delete(emailHash);
  }

  async verifyChallenge(
    email: string,
    rawCode: string,
    secret: string,
    nowMs: number = Date.now(),
  ): Promise<OtpVerifyResult> {
    const emailHash = hashEmailKey(email);
    const existing = await this.storage.get(emailHash);
    if (!existing || existing.expiresAtMs <= nowMs) {
      if (existing && existing.expiresAtMs <= nowMs) {
        // Keep recent sendTimestamps only if still within hourly window, invalidate code
        const recent = existing.sendTimestamps.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS);
        if (recent.length > 0) {
          await this.storage.set(emailHash, {
            ...existing,
            codeHash: '',
            expiresAtMs: 0,
            attempts: 0,
            sendTimestamps: recent,
          });
        } else {
          await this.storage.delete(emailHash);
        }
      }
      return { status: 'expired' };
    }
    if (!existing.codeHash) {
      return { status: 'expired' };
    }
    if (existing.attempts >= OTP_MAX_ATTEMPTS) {
      return { status: 'locked' };
    }

    const code = rawCode.trim();
    const ok = verifyOtpHash(email, code, existing.salt, existing.codeHash, secret);
    if (ok) {
      // Single-use: clear the active code immediately while preserving hourly send throttle
      const recent = existing.sendTimestamps.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS);
      if (recent.length > 0) {
        await this.storage.set(emailHash, {
          ...existing,
          codeHash: '',
          expiresAtMs: 0,
          attempts: 0,
          sendTimestamps: recent,
        });
      } else {
        await this.storage.delete(emailHash);
      }
      return { status: 'ok' };
    }

    const nextAttempts = existing.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      const recent = existing.sendTimestamps.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS);
      await this.storage.set(emailHash, {
        ...existing,
        codeHash: '',
        expiresAtMs: 0,
        attempts: nextAttempts,
        sendTimestamps: recent,
      });
      return { status: 'locked' };
    }

    await this.storage.set(emailHash, {
      ...existing,
      attempts: nextAttempts,
    });
    return {
      status: 'invalid',
      attemptsRemaining: OTP_MAX_ATTEMPTS - nextAttempts,
    };
  }
}

export interface BrevoConfig {
  enabled: boolean;
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

export function stripEnvQuotes(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getBrevoConfig(env: NodeJS.ProcessEnv = process.env): BrevoConfig {
  const apiKey = stripEnvQuotes(env.BREVO_API_KEY);
  const senderEmail = normalizeEmail(stripEnvQuotes(env.BREVO_SENDER_EMAIL)) ?? '';
  const rawName = stripEnvQuotes(env.BREVO_SENDER_NAME);
  const senderName = (rawName || 'MapSingh').slice(0, 60);
  return {
    enabled: Boolean(apiKey && senderEmail),
    apiKey,
    senderEmail,
    senderName,
  };
}

export type BrevoErrorCode =
  | 'BREVO_SMTP_KEY_USED'
  | 'BREVO_KEY_INVALID'
  | 'BREVO_IP_BLOCKED'
  | 'BREVO_SENDER_UNVERIFIED'
  | 'BREVO_ACCOUNT_LIMIT'
  | 'BREVO_RATE_LIMIT'
  | 'BREVO_TIMEOUT'
  | 'BREVO_API_ERROR';

export class BrevoDeliveryError extends Error {
  readonly code: BrevoErrorCode;
  readonly status: number;

  constructor(code: BrevoErrorCode, message: string, status = 502) {
    super(message);
    this.name = 'BrevoDeliveryError';
    this.code = code;
    this.status = status;
  }
}

export function classifyBrevoApiFailure(httpStatus: number, rawBody: string): BrevoDeliveryError {
  let apiCode = '';
  let apiMsg = '';
  try {
    const parsed = JSON.parse(rawBody) as { code?: unknown; message?: unknown };
    apiCode = typeof parsed.code === 'string' ? parsed.code.toLowerCase() : '';
    apiMsg = typeof parsed.message === 'string' ? parsed.message.toLowerCase() : '';
  } catch {
    apiMsg = rawBody.toLowerCase();
  }
  const combined = `${apiCode} ${apiMsg}`;

  if (combined.includes('unrecognised ip') || combined.includes('unrecognized ip') || combined.includes('ip address')) {
    return new BrevoDeliveryError(
      'BREVO_IP_BLOCKED',
      'Brevo blocked the server IP address. Disable IP restriction under Brevo Security → Authorized IPs.',
      502,
    );
  }
  if (httpStatus === 401 || combined.includes('key not found') || combined.includes('unauthorized')) {
    return new BrevoDeliveryError(
      'BREVO_KEY_INVALID',
      'Brevo rejected the API key. Check BREVO_API_KEY (use a v3 API key starting with xkeysib-).',
      502,
    );
  }
  if (combined.includes('sender') && (combined.includes('not valid') || combined.includes('verif') || combined.includes('inactive'))) {
    return new BrevoDeliveryError(
      'BREVO_SENDER_UNVERIFIED',
      'Brevo rejected the sender address. Verify BREVO_SENDER_EMAIL under Brevo → Senders & IP.',
      502,
    );
  }
  if (httpStatus === 402 || combined.includes('credit') || combined.includes('not activated') || combined.includes('not active') || combined.includes('account')) {
    return new BrevoDeliveryError(
      'BREVO_ACCOUNT_LIMIT',
      'Brevo transactional email is not active or has run out of credits. Check your Brevo account dashboard.',
      502,
    );
  }
  if (httpStatus === 429 || combined.includes('too many') || combined.includes('rate limit')) {
    return new BrevoDeliveryError(
      'BREVO_RATE_LIMIT',
      'Brevo rate limit reached. Please wait a minute and try again.',
      429,
    );
  }
  return new BrevoDeliveryError(
    'BREVO_API_ERROR',
    'Could not send the OTP email right now. Please try again shortly.',
    502,
  );
}

export function toPublicEmailOtpConfig(brevoCfg: BrevoConfig, adminAuthReady: boolean): {
  enabled: boolean;
  expiresInSeconds: number;
  cooldownSeconds: number;
} {
  return {
    enabled: Boolean(brevoCfg.enabled && adminAuthReady),
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export function buildOtpEmailContent(code: string, lang: 'en' | 'hi' = 'en'): {
  subject: string;
  textContent: string;
  htmlContent: string;
} {
  if (!isValidOtpCode(code)) {
    throw new Error('OTP code must be 6 digits.');
  }
  const isHi = lang === 'hi';
  const subject = isHi
    ? `${code} — आपका MapSingh लॉगिन कोड`
    : `${code} is your MapSingh sign-in code`;
  const textContent = isHi
    ? `MapSingh में साइन इन करने के लिए आपका 6-अंकों का कोड है: ${code}\n\nयह कोड 10 मिनट के लिए मान्य है। इसे किसी के साथ साझा न करें।\nयदि आपने यह अनुरोध नहीं किया था, तो आप इस ईमेल को अनदेखा कर सकते हैं।`
    : `Your 6-digit verification code for MapSingh is: ${code}\n\nThis code expires in 10 minutes. Do not share it with anyone.\nIf you did not request this code, you can safely ignore this email.`;

  const heading = isHi ? 'MapSingh में साइन इन करें' : 'Sign in to MapSingh';
  const intro = isHi
    ? 'अपना खाता सत्यापित करने के लिए नीचे दिया गया 6-अंकों का कोड दर्ज करें।'
    : 'Enter this 6-digit code to finish signing in to your student account.';
  const expiry = isHi
    ? 'यह कोड 10 मिनट में समाप्त हो जाएगा। इसे किसी के साथ साझा न करें।'
    : 'This code expires in 10 minutes. Never share it with anyone.';
  const ignore = isHi
    ? 'यदि आपने यह कोड नहीं माँगा था, तो इस ईमेल को अनदेखा करें।'
    : 'If you did not request this email, you can safely ignore it.';

  const htmlContent = `<!doctype html>
<html lang="${isHi ? 'hi' : 'en'}">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
      <tr>
        <td style="padding:28px 28px 16px;">
          <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#0369a1;font-weight:700;">MapSingh</p>
          <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:#0f172a;">${heading}</h1>
          <p style="margin:0 0 22px;font-size:14px;line-height:1.55;color:#475569;">${intro}</p>
          <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:18px;text-align:center;font-size:32px;font-weight:700;letter-spacing:0.28em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#0f172a;">${code}</div>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#475569;">${expiry}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 28px 24px;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;">
          ${ignore}
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, textContent, htmlContent };
}

export async function sendBrevoOtpEmail(params: {
  email: string;
  code: string;
  config: BrevoConfig;
  lang?: 'en' | 'hi';
}): Promise<{ messageId: string | null }> {
  const { email, code, config, lang = 'en' } = params;
  if (!config.enabled) {
    throw new Error('Brevo email delivery is not configured.');
  }
  if (config.apiKey.startsWith('xsmtpsib-')) {
    throw new BrevoDeliveryError(
      'BREVO_SMTP_KEY_USED',
      'BREVO_API_KEY is an SMTP key (xsmtpsib-). Replace it with a Brevo API key (starts with xkeysib-).',
      502,
    );
  }
  const { subject, textContent, htmlContent } = buildOtpEmailContent(code, lang);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': config.apiKey,
      },
      body: JSON.stringify({
        sender: {
          name: config.senderName,
          email: config.senderEmail,
        },
        to: [{ email }],
        subject,
        textContent,
        htmlContent,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error(`[email-otp] Brevo API returned ${resp.status}: ${errText.slice(0, 240)}`);
      throw classifyBrevoApiFailure(resp.status, errText);
    }
    const body = (await resp.json().catch(() => ({}))) as { messageId?: unknown };
    return { messageId: typeof body.messageId === 'string' ? body.messageId : null };
  } catch (err) {
    if (err instanceof BrevoDeliveryError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new BrevoDeliveryError(
        'BREVO_TIMEOUT',
        'Brevo email service timed out. Please try again in a moment.',
        504,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
