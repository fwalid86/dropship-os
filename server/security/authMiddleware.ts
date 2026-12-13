import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  authMode: 'FIREBASE_ID_TOKEN' | 'TRUSTED_PREVIEW_ORIGIN';
}

export type AuthenticatedRequest = express.Request & {
  authUser?: VerifiedFirebaseUser;
};

interface GoogleCertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: GoogleCertCache | null = null;

function loadProjectId(): string {
  const envId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envId) return envId;

  try {
    const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // ignore missing/invalid config
  }
  return '';
}

function decodeBase64UrlJson<T = Record<string, unknown>>(segment: string): T | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function decodeBase64UrlBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }

  const resp = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`Gagal memuat sertifikat publik Firebase (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  certCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  options: {
    projectId?: string;
    nowSeconds?: number;
    getCerts?: (forceRefresh: boolean) => Promise<Record<string, string>>;
  } = {}
): Promise<VerifiedFirebaseUser> {
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Format JWT Firebase ID token tidak valid.');
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string; typ?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    user_id?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
  }>(payloadSeg);

  if (!header || !payload) {
    throw new Error('Header atau payload token tidak valid.');
  }
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritma atau key ID token tidak didukung.');
  }

  const expectedProjectId = options.projectId ?? loadProjectId();
  if (!expectedProjectId) {
    throw new Error('Firebase projectId belum terkonfigurasi di server.');
  }

  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token sudah kedaluwarsa.');
  }
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
    throw new Error('Timestamp iat token berada di masa depan.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Audience token tidak cocok dengan projectId aplikasi.');
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Issuer token tidak valid.');
  }
  const uid = (payload.sub || payload.user_id || '').trim();
  if (!uid || uid.length > 128) {
    throw new Error('Subject UID token tidak valid.');
  }

  const certLoader = options.getCerts ?? fetchGooglePublicCerts;
  let certs = await certLoader(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await certLoader(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new Error('Sertifikat penanda tangan Firebase (kid) tidak ditemukan.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();
  const signature = decodeBase64UrlBuffer(sigSeg);
  const valid = verifier.verify(pem, signature);
  if (!valid) {
    throw new Error('Tanda tangan kriptografi Firebase ID token tidak valid.');
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name : undefined,
    authMode: 'FIREBASE_ID_TOKEN',
  };
}

export function extractBearerToken(req: express.Request): string | null {
  const auth = (req.header('authorization') || '').trim();
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

export function isTrustedPreviewRequest(req: express.Request): boolean {
  const originHeader = (req.get('origin') || '').trim();
  const refererHeader = (req.get('referer') || '').trim();
  const host = (req.get('host') || '').trim().toLowerCase();
  const appUrl = (process.env.APP_URL || '').trim();
  const hasSpaHeader = req.get('x-dropship-client') === 'web-spa';

  const allowedHosts = new Set<string>(['localhost:3000', '127.0.0.1:3000']);
  if (host) allowedHosts.add(host);
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // ignore
    }
  }

  const checkUrlHost = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      return allowedHosts.has(parsed.host.toLowerCase());
    } catch {
      return false;
    }
  };

  if (originHeader) {
    return checkUrlHost(originHeader);
  }
  if (refererHeader) {
    return checkUrlHost(refererHeader);
  }
  return hasSpaHeader && allowedHosts.has(host);
}

export function createFirebaseApiAuthMiddleware(options: {
  strictRequireAuth?: boolean;
  projectId?: string;
} = {}): express.RequestHandler {
  return async (req, res, next) => {
    const token = extractBearerToken(req);
    const strict =
      options.strictRequireAuth ?? process.env.REQUIRE_FIREBASE_AUTH === 'true';

    if (token) {
      try {
        const verified = await verifyFirebaseIdToken(token, {
          projectId: options.projectId,
        });
        (req as AuthenticatedRequest).authUser = verified;
        next();
        return;
      } catch (err) {
        res.status(401).json({
          ok: false,
          error: 'INVALID_FIREBASE_TOKEN',
          message:
            err instanceof Error
              ? `Sesi autentikasi tidak valid: ${err.message}`
              : 'Sesi autentikasi Firebase tidak valid.',
        });
        return;
      }
    }

    if (strict) {
      res.status(401).json({
        ok: false,
        error: 'AUTH_REQUIRED',
        message: 'Endpoint ini memerlukan login akun Google Firebase yang terverifikasi.',
      });
      return;
    }

    if (!isTrustedPreviewRequest(req)) {
      res.status(401).json({
        ok: false,
        error: 'UNTRUSTED_CALLER',
        message:
          'Permintaan API ditolak. Masuk dengan Google Firebase atau akses melalui aplikasi Dropship OS resmi.',
      });
      return;
    }

    (req as AuthenticatedRequest).authUser = {
      uid: 'preview-local-operator',
      emailVerified: false,
      authMode: 'TRUSTED_PREVIEW_ORIGIN',
    };
    next();
  };
}

export function verifyHmacSha256Signature(params: {
  rawBody: Buffer;
  signatureHeader?: string;
  secret?: string;
  prefix?: string;
}): boolean {
  const secret = (params.secret || '').trim();
  if (!secret) return true;
  const sig = (params.signatureHeader || '').trim();
  if (!sig) return false;

  const prefix = params.prefix ?? 'sha256=';
  const normalizedIncoming = prefix && sig.startsWith(prefix) ? sig.slice(prefix.length) : sig;
  const expected = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex');

  const bufA = Buffer.from(normalizedIncoming.toLowerCase(), 'utf8');
  const bufB = Buffer.from(expected.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifySharedSecretHeader(
  providedToken: string | undefined,
  expectedSecret: string | undefined
): boolean {
  const secret = (expectedSecret || '').trim();
  if (!secret) return true;
  const incoming = (providedToken || '').trim();
  if (!incoming) return false;

  const bufA = Buffer.from(incoming, 'utf8');
  const bufB = Buffer.from(secret, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
