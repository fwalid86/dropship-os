import { z } from 'zod';
import type { DropshipStateData } from '../types/domain';

const businessSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    currency: z.literal('IDR').optional().default('IDR'),
    timezone: z.literal('Asia/Jakarta').optional().default('Asia/Jakarta'),
    locale: z.literal('id-ID').optional().default('id-ID'),
  })
  .passthrough();

const idEntitySchema = z
  .object({
    id: z.string().min(1),
  })
  .passthrough();

const orderSchema = z
  .object({
    id: z.string().min(1),
    businessId: z.string().min(1),
    orderNumber: z.string().min(1),
    items: z.array(z.object({ id: z.string().min(1) }).passthrough()),
    totalOrderValue: z.number(),
    fulfillmentStatus: z.string().min(1),
  })
  .passthrough();

const playerSchema = z
  .object({
    ownerName: z.string(),
    xp: z.number(),
    level: z.number(),
    xpLedger: z.array(z.any()),
    achievements: z.array(z.any()),
    quests: z.array(z.any()),
  })
  .passthrough();

const worldSchema = z
  .object({
    buildings: z.array(z.any()),
  })
  .passthrough();

export const dropshipBackupSchema = z
  .object({
    activeBusinessId: z.string().min(1),
    businesses: z.array(businessSchema).min(1),
    suppliers: z.array(idEntitySchema),
    priceHistory: z.array(idEntitySchema),
    products: z.array(idEntitySchema),
    channels: z.array(idEntitySchema),
    customers: z.array(idEntitySchema),
    orders: z.array(orderSchema),
    purchaseOrders: z.array(idEntitySchema),
    shipments: z.array(idEntitySchema),
    transactions: z.array(idEntitySchema),
    campaigns: z.array(idEntitySchema),
    contents: z.array(idEntitySchema),
    conversations: z.array(idEntitySchema),
    teamMembers: z.array(idEntitySchema),
    tasks: z.array(idEntitySchema),
    events: z.array(idEntitySchema),
    player: playerSchema,
    world: worldSchema,
    aiMessages: z.array(idEntitySchema),
    notifications: z.array(idEntitySchema),
  })
  .passthrough();

export type BackupParseOutcome =
  | {
      ok: true;
      data: DropshipStateData;
      summary: {
        businesses: number;
        orders: number;
        products: number;
        suppliers: number;
        customers: number;
      };
    }
  | {
      ok: false;
      error: string;
    };

export function validateAndParseBackupJson(rawText: string): BackupParseOutcome {
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Format JSON tidak valid atau file rusak.',
    };
  }

  // Support either direct DropshipStateData or wrapped { state: DropshipStateData } / { data: DropshipStateData }
  const candidate =
    rawJson && typeof rawJson === 'object' && 'state' in rawJson && (rawJson as { state?: unknown }).state
      ? (rawJson as { state: unknown }).state
      : rawJson && typeof rawJson === 'object' && 'data' in rawJson && (rawJson as { data?: unknown }).data
        ? (rawJson as { data: unknown }).data
        : rawJson;

  const parsed = dropshipBackupSchema.safeParse(candidate);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const pathLabel = firstIssue ? firstIssue.path.join('.') || 'root' : 'root';
    return {
      ok: false,
      error: `Struktur cadangan tidak sesuai skema Dropship OS (bagian: ${pathLabel}).`,
    };
  }

  const data = parsed.data as unknown as DropshipStateData;
  const businessIds = new Set(data.businesses.map((b) => b.id));
  if (!businessIds.has(data.activeBusinessId)) {
    data.activeBusinessId = data.businesses[0].id;
  }

  return {
    ok: true,
    data,
    summary: {
      businesses: data.businesses.length,
      orders: data.orders.length,
      products: data.products.length,
      suppliers: data.suppliers.length,
      customers: data.customers.length,
    },
  };
}
