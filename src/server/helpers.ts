import type { Response } from 'express';
import { db } from '../db/index.ts';
import { activityLogs } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

export async function logActivity(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
): Promise<void> {
  try {
    await db.insert(activityLogs).values({
      userId: req.appUser?.id ?? null,
      userEmail: req.appUser?.email ?? 'system',
      action,
      entityType,
      entityId: String(entityId),
      details,
    });
  } catch (err) {
    console.error('Failed to write activity log:', err);
  }
}

export function handleDbError(res: Response, error: unknown, fallbackMessage = 'Operation failed'): void {
  console.error(fallbackMessage, error);
  const pgCode =
    (error as { code?: string; cause?: { code?: string } })?.code ||
    (error as { cause?: { code?: string } })?.cause?.code;
  if (pgCode === '23505') {
    res.status(409).json({ error: 'A record with the same unique code, barcode, or name already exists.' });
    return;
  }
  if (pgCode === '23503') {
    res.status(400).json({ error: 'This record is linked to existing transactions and cannot be deleted.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function nextInvoiceCode(prefix: string, idNum: number): string {
  const year = new Date().getUTCFullYear();
  return `${prefix}-${year}-${String(idNum).padStart(4, '0')}`;
}

export function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}
