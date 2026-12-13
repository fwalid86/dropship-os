import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ExtensionScrapeItem, ExtensionScrapeStatus } from '../../src/types/domain';
import {
  EXTENSION_SUPPORTED_MARKETPLACES,
  mergeExtensionScrapeQueue,
  parseExtensionScrapeBatch,
} from '../../src/utils/extensionScraper';
import { createFirebaseApiAuthMiddleware } from '../security/authMiddleware';
import { createRateLimiter } from '../security/rateLimit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const SCRAPES_FILE = path.join(DATA_DIR, 'extension-scrapes.json');
const PAIRING_FILE = path.join(DATA_DIR, 'extension-pairing.json');

interface PersistedPairingRecord {
  tokenHash: string;
  tokenPreview: string;
  updatedAt: string;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function loadPairingRecord(): PersistedPairingRecord | null {
  try {
    if (!fs.existsSync(PAIRING_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(PAIRING_FILE, 'utf8')) as Partial<PersistedPairingRecord>;
    if (typeof parsed.tokenHash === 'string' && parsed.tokenHash.length === 64) {
      return {
        tokenHash: parsed.tokenHash,
        tokenPreview: typeof parsed.tokenPreview === 'string' ? parsed.tokenPreview : 'dso_ext_****',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePairingRecord(record: PersistedPairingRecord) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PAIRING_FILE, JSON.stringify(record, null, 2), 'utf8');
  } catch (err) {
    console.warn('Gagal menyimpan extension-pairing.json:', err);
  }
}

function loadScrapeQueue(): ExtensionScrapeItem[] {
  try {
    if (!fs.existsSync(SCRAPES_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(SCRAPES_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.slice(0, 200) : [];
  } catch {
    return [];
  }
}

function saveScrapeQueue(items: ExtensionScrapeItem[]) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SCRAPES_FILE, JSON.stringify(items.slice(0, 200), null, 2), 'utf8');
  } catch (err) {
    console.warn('Gagal menulis extension-scrapes.json:', err);
  }
}

function resolveAllowedExtensionOrigin(req: express.Request): string | null {
  const origin = (req.headers.origin || '').trim();
  if (!origin) return null;

  if (/^chrome-extension:\/\/[a-z0-9_-]{16,64}$/i.test(origin)) {
    return origin;
  }

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).origin === origin) return origin;
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return origin;
  }

  const reqHost = req.get('host');
  if (reqHost && (origin === `http://${reqHost}` || origin === `https://${reqHost}`)) {
    return origin;
  }

  return null;
}

function applyExtensionCors(req: express.Request, res: express.Response): boolean {
  const allowedOrigin = resolveAllowedExtensionOrigin(req);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Extension-Token');
    return true;
  }
  return !req.headers.origin;
}

function extractRequestToken(req: express.Request): string {
  const auth = (req.header('authorization') || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return (req.header('x-extension-token') || '').trim();
}

function verifyExtensionToken(rawToken: string, persisted: PersistedPairingRecord | null): boolean {
  if (!rawToken || rawToken.length < 12) return false;
  const incomingHash = hashToken(rawToken);

  const envToken = (process.env.EXTENSION_INGEST_TOKEN || '').trim();
  if (envToken && timingSafeHexEquals(incomingHash, hashToken(envToken))) {
    return true;
  }

  if (persisted && timingSafeHexEquals(incomingHash, persisted.tokenHash)) {
    return true;
  }

  return false;
}

export function createResearchExtensionRouter(): express.Router {
  const router = express.Router();
  const apiAuth = createFirebaseApiAuthMiddleware();
  const adminLimiter = createRateLimiter({
    keyPrefix: 'ext-admin',
    windowMs: 60_000,
    maxRequests: 60,
  });
  const ingestLimiter = createRateLimiter({
    keyPrefix: 'ext-ingest',
    windowMs: 60_000,
    maxRequests: 60,
  });

  router.use('/api/research/extension-pairing', (req, res, next) => {
    if (req.path === '/verify') {
      ingestLimiter(req, res, next);
      return;
    }
    apiAuth(req, res, () => adminLimiter(req, res, next));
  });
  router.use('/api/research/extension-queue', apiAuth, adminLimiter);
  router.use('/api/research/extension-ingest', ingestLimiter);

  let scrapeQueue: ExtensionScrapeItem[] = loadScrapeQueue();
  let pairingRecord: PersistedPairingRecord | null = loadPairingRecord();
  const sseClients = new Set<express.Response>();

  const broadcastQueueEvent = (eventName: string, payload: unknown) => {
    const encoded = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(encoded);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  router.get('/api/research/extension-pairing', (req, res) => {
    const envToken = (process.env.EXTENSION_INGEST_TOKEN || '').trim();
    const hasEnv = Boolean(envToken);
    const hasGenerated = Boolean(pairingRecord);

    const preview = hasEnv
      ? `${envToken.slice(0, 6)}...${envToken.slice(-4)}`
      : pairingRecord?.tokenPreview || null;

    const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
    const host = req.get('host') || 'localhost:3000';
    const baseUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '') || `${proto}://${host}`;

    res.json({
      configured: hasEnv || hasGenerated,
      source: hasEnv ? 'ENV' : hasGenerated ? 'GENERATED' : 'NONE',
      tokenPreview: preview,
      updatedAt: pairingRecord?.updatedAt || null,
      ingestEndpoint: `${baseUrl}/api/research/extension-ingest`,
      verifyEndpoint: `${baseUrl}/api/research/extension-pairing/verify`,
      supportedMarketplaces: EXTENSION_SUPPORTED_MARKETPLACES,
      queueCount: scrapeQueue.length,
    });
  });

  router.post('/api/research/extension-pairing/rotate', (_req, res) => {
    const rawToken = `dso_ext_${crypto.randomBytes(20).toString('hex')}`;
    const record: PersistedPairingRecord = {
      tokenHash: hashToken(rawToken),
      tokenPreview: `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`,
      updatedAt: new Date().toISOString(),
    };
    pairingRecord = record;
    savePairingRecord(record);

    res.json({
      ok: true,
      token: rawToken,
      tokenPreview: record.tokenPreview,
      updatedAt: record.updatedAt,
    });
  });

  router.options('/api/research/extension-pairing/verify', (req, res) => {
    const allowed = applyExtensionCors(req, res);
    res.status(allowed ? 204 : 403).end();
  });

  router.post('/api/research/extension-pairing/verify', (req, res) => {
    const corsOk = applyExtensionCors(req, res);
    if (!corsOk) {
      res.status(403).json({ ok: false, error: 'ORIGIN_NOT_ALLOWED', message: 'Asal permintaan tidak diizinkan.' });
      return;
    }

    const token = extractRequestToken(req);
    if (!verifyExtensionToken(token, pairingRecord)) {
      res.status(401).json({
        ok: false,
        error: 'INVALID_EXTENSION_TOKEN',
        message: 'Token pairing ekstensi tidak valid atau belum dibuat di Dropship OS.',
      });
      return;
    }

    res.json({
      ok: true,
      app: 'Dropship OS',
      supportedMarketplaces: EXTENSION_SUPPORTED_MARKETPLACES,
      queueCount: scrapeQueue.length,
    });
  });

  router.options('/api/research/extension-ingest', (req, res) => {
    const allowed = applyExtensionCors(req, res);
    res.status(allowed ? 204 : 403).end();
  });

  router.post('/api/research/extension-ingest', (req, res) => {
    const corsOk = applyExtensionCors(req, res);
    if (!corsOk) {
      res.status(403).json({
        ok: false,
        error: 'ORIGIN_NOT_ALLOWED',
        message: 'Origin tidak diizinkan untuk mengirim hasil scrape.',
      });
      return;
    }

    const token = extractRequestToken(req);
    if (!verifyExtensionToken(token, pairingRecord)) {
      res.status(401).json({
        ok: false,
        error: 'INVALID_EXTENSION_TOKEN',
        message: 'Token pairing ekstensi salah atau kedaluwarsa. Buat ulang token di Dropship OS.',
      });
      return;
    }

    const body = (req.body || {}) as {
      businessId?: string;
      items?: unknown;
    };
    const businessId =
      typeof body.businessId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(body.businessId.trim())
        ? body.businessId.trim()
        : 'biz-1';

    const parsed = parseExtensionScrapeBatch(req.body, {
      businessId,
      transport: 'API',
    });

    if (parsed.items.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'NO_VALID_SCRAPE_ITEMS',
        message:
          'Tidak ada data produk valid yang dapat diproses. Pastikan URL marketplace dan harga terbaca.',
        skippedCount: parsed.skippedCount,
      });
      return;
    }

    const merged = mergeExtensionScrapeQueue(scrapeQueue, parsed.items);
    scrapeQueue = merged.items;
    saveScrapeQueue(scrapeQueue);

    broadcastQueueEvent('extension_scrape', {
      items: parsed.items,
      createdCount: merged.createdCount,
      updatedCount: merged.updatedCount,
    });

    res.json({
      ok: true,
      createdCount: merged.createdCount,
      updatedCount: merged.updatedCount,
      skippedCount: parsed.skippedCount,
      totalInQueue: scrapeQueue.length,
      items: parsed.items,
    });
  });

  router.get('/api/research/extension-queue', (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const items = businessId
      ? scrapeQueue.filter((item) => item.businessId === businessId)
      : scrapeQueue;
    res.json({ ok: true, items });
  });

  router.patch('/api/research/extension-queue/:id', (req, res) => {
    const id = (req.params.id || '').trim();
    const { status, promotedResearchId, promotedSupplierCandidateId } = (req.body || {}) as {
      status?: ExtensionScrapeStatus;
      promotedResearchId?: string;
      promotedSupplierCandidateId?: string;
    };
    const allowedStatus: ExtensionScrapeStatus[] = ['NEW', 'PROMOTED_RESEARCH', 'DISMISSED'];
    const idx = scrapeQueue.findIndex((x) => x.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, message: 'Item antrean tidak ditemukan.' });
      return;
    }

    scrapeQueue[idx] = {
      ...scrapeQueue[idx],
      ...(status && allowedStatus.includes(status) ? { status } : {}),
      ...(typeof promotedResearchId === 'string' ? { promotedResearchId } : {}),
      ...(typeof promotedSupplierCandidateId === 'string'
        ? { promotedSupplierCandidateId }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    saveScrapeQueue(scrapeQueue);
    res.json({ ok: true, item: scrapeQueue[idx] });
  });

  router.delete('/api/research/extension-queue/:id', (req, res) => {
    const id = (req.params.id || '').trim();
    const before = scrapeQueue.length;
    scrapeQueue = scrapeQueue.filter((x) => x.id !== id);
    if (scrapeQueue.length !== before) {
      saveScrapeQueue(scrapeQueue);
    }
    res.json({ ok: true, removed: before - scrapeQueue.length });
  });

  router.delete('/api/research/extension-queue', (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    if (businessId) {
      scrapeQueue = scrapeQueue.filter((x) => x.businessId !== businessId);
    } else {
      scrapeQueue = [];
    }
    saveScrapeQueue(scrapeQueue);
    res.json({ ok: true, totalInQueue: scrapeQueue.length });
  });

  router.get('/api/research/extension-stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({ ok: true, queueCount: scrapeQueue.length })}\n\n`
    );
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  return router;
}
