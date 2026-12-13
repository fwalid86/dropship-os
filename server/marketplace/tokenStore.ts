import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { MarketplaceProviderId, MarketplaceTokenRecord } from './types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const TOKEN_STORE_PATH = path.join(DATA_DIR, 'marketplace-tokens.json');

interface PendingOAuthState {
  state: string;
  nonce: string;
  providerId: MarketplaceProviderId;
  sessionId: string;
  createdAt: number;
  expiresAt: number;
}

type SessionTokenMap = Record<string, Partial<Record<MarketplaceProviderId, MarketplaceTokenRecord>>>;

const pendingOAuthStates = new Map<string, PendingOAuthState>();
let tokenVault: SessionTokenMap = loadTokenVault();

function loadTokenVault(): SessionTokenMap {
  try {
    if (!fs.existsSync(TOKEN_STORE_PATH)) return {};
    const raw = fs.readFileSync(TOKEN_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as SessionTokenMap;
    }
    return {};
  } catch {
    return {};
  }
}

function saveTokenVault() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TOKEN_STORE_PATH, JSON.stringify(tokenVault, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  } catch (err) {
    console.warn('Gagal menyimpan marketplace-tokens.json:', err);
  }
}

export function generateOpaqueId(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function createOAuthStateChallenge(params: {
  providerId: MarketplaceProviderId;
  sessionId: string;
  ttlMs?: number;
}): { state: string; nonce: string } {
  const now = Date.now();
  // Purge expired states
  for (const [k, v] of pendingOAuthStates.entries()) {
    if (v.expiresAt <= now) pendingOAuthStates.delete(k);
  }

  const state = generateOpaqueId(20);
  const nonce = generateOpaqueId(20);
  pendingOAuthStates.set(state, {
    state,
    nonce,
    providerId: params.providerId,
    sessionId: params.sessionId,
    createdAt: now,
    expiresAt: now + (params.ttlMs ?? 10 * 60 * 1000),
  });
  return { state, nonce };
}

/**
 * Single-use browser-bound CSRF state verification.
 * Validates state existence, expiration, provider match, and browser cookie nonce via timingSafeEqual.
 */
export function consumeOAuthStateChallenge(params: {
  state: string;
  cookieNonce: string | undefined;
  providerId: MarketplaceProviderId;
}): { ok: boolean; sessionId?: string; reason?: string } {
  const record = pendingOAuthStates.get(params.state);
  if (!record) {
    return { ok: false, reason: 'State OAuth tidak ditemukan atau sudah digunakan.' };
  }
  pendingOAuthStates.delete(params.state);

  if (Date.now() > record.expiresAt) {
    return { ok: false, reason: 'Sesi otorisasi OAuth telah kedaluwarsa. Silakan ulangi.' };
  }
  if (record.providerId !== params.providerId) {
    return { ok: false, reason: 'Provider OAuth tidak sesuai dengan permintaan awal.' };
  }
  if (!params.cookieNonce) {
    return {
      ok: false,
      reason: 'Cookie keamanan OAuth tidak ditemukan pada browser. Pastikan cookie pihak ketiga aktif.',
    };
  }

  const a = Buffer.from(record.nonce, 'utf8');
  const b = Buffer.from(params.cookieNonce, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Verifikasi CSRF nonce OAuth gagal.' };
  }

  return { ok: true, sessionId: record.sessionId };
}

export function saveMarketplaceToken(
  sessionId: string,
  record: MarketplaceTokenRecord
): void {
  if (!tokenVault[sessionId]) {
    tokenVault[sessionId] = {};
  }
  tokenVault[sessionId][record.providerId] = record;
  saveTokenVault();
}

export function getMarketplaceToken(
  sessionId: string,
  providerId: MarketplaceProviderId
): MarketplaceTokenRecord | null {
  return tokenVault[sessionId]?.[providerId] ?? null;
}

export function deleteMarketplaceToken(
  sessionId: string,
  providerId: MarketplaceProviderId
): boolean {
  if (!tokenVault[sessionId]?.[providerId]) return false;
  delete tokenVault[sessionId][providerId];
  saveTokenVault();
  return true;
}

export function listSessionTokens(
  sessionId: string
): Partial<Record<MarketplaceProviderId, MarketplaceTokenRecord>> {
  return tokenVault[sessionId] ?? {};
}
