import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MarketingApiProviderId, MarketingTokenRecord } from './types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const TOKEN_STORE_PATH = path.join(DATA_DIR, 'marketing-tokens.json');

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

interface PendingMarketingOAuthState {
  nonceHash: string;
  providerId: MarketingApiProviderId;
  sessionId: string;
  expiresAt: number;
}

type SessionMarketingTokenMap = Record<
  string,
  Partial<Record<MarketingApiProviderId, MarketingTokenRecord>>
>;

const globalStore = globalThis as typeof globalThis & {
  __marketingOAuthPendingStates?: Map<string, PendingMarketingOAuthState>;
  __marketingOAuthTokens?: SessionMarketingTokenMap;
};

const pendingStates = (globalStore.__marketingOAuthPendingStates ??= new Map());

function loadTokenVault(): SessionMarketingTokenMap {
  if (globalStore.__marketingOAuthTokens) {
    return globalStore.__marketingOAuthTokens;
  }
  try {
    if (!fs.existsSync(TOKEN_STORE_PATH)) {
      globalStore.__marketingOAuthTokens = {};
      return globalStore.__marketingOAuthTokens;
    }
    const raw = fs.readFileSync(TOKEN_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    globalStore.__marketingOAuthTokens =
      parsed && typeof parsed === 'object' ? (parsed as SessionMarketingTokenMap) : {};
    return globalStore.__marketingOAuthTokens;
  } catch {
    globalStore.__marketingOAuthTokens = {};
    return globalStore.__marketingOAuthTokens;
  }
}

const tokenVault: SessionMarketingTokenMap = loadTokenVault();

function saveTokenVault() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TOKEN_STORE_PATH, JSON.stringify(tokenVault, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  } catch (err) {
    console.warn('Gagal menyimpan marketing-tokens.json:', err);
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateMarketingOpaqueId(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function createMarketingOAuthState(params: {
  providerId: MarketingApiProviderId;
  sessionId: string;
}): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    providerId: params.providerId,
    sessionId: params.sessionId,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeMarketingOAuthState(params: {
  state: string | undefined;
  cookieNonce: string | undefined;
  providerId: MarketingApiProviderId;
}): { ok: boolean; sessionId?: string; reason?: string } {
  if (!params.state) {
    return { ok: false, reason: 'Parameter state OAuth tidak ditemukan.' };
  }
  const entry = pendingStates.get(params.state);
  if (!entry) {
    return { ok: false, reason: 'State OAuth tidak valid atau sudah dipakai.' };
  }
  pendingStates.delete(params.state);

  if (Date.now() > entry.expiresAt) {
    return { ok: false, reason: 'Sesi otorisasi OAuth telah kedaluwarsa. Silakan ulangi.' };
  }
  if (entry.providerId !== params.providerId) {
    return { ok: false, reason: 'Provider OAuth tidak sesuai.' };
  }
  if (!params.cookieNonce) {
    return {
      ok: false,
      reason: 'Cookie keamanan OAuth tidak ditemukan pada browser.',
    };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(params.cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false, reason: 'Verifikasi CSRF nonce OAuth gagal.' };
  }

  return { ok: true, sessionId: entry.sessionId };
}

export function saveMarketingToken(
  sessionId: string,
  record: MarketingTokenRecord
): void {
  if (!tokenVault[sessionId]) {
    tokenVault[sessionId] = {};
  }
  tokenVault[sessionId][record.providerId] = record;
  saveTokenVault();
}

export function getMarketingToken(
  sessionId: string,
  providerId: MarketingApiProviderId
): MarketingTokenRecord | null {
  return tokenVault[sessionId]?.[providerId] ?? null;
}

export function deleteMarketingToken(
  sessionId: string,
  providerId: MarketingApiProviderId
): boolean {
  if (!tokenVault[sessionId]?.[providerId]) return false;
  delete tokenVault[sessionId][providerId];
  saveTokenVault();
  return true;
}

export function listMarketingSessionTokens(
  sessionId: string
): Partial<Record<MarketingApiProviderId, MarketingTokenRecord>> {
  return tokenVault[sessionId] ?? {};
}
