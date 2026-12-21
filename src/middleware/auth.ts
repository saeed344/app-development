import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type AppRole = 'admin' | 'pharmacist' | 'cashier' | 'inventory_manager' | 'accountant';

export interface AppUserRow {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  phone: string | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUserRow;
}

export const ROLE_PERMISSIONS: Record<AppRole, string[]> = {
  admin: [
    'dashboard', 'pos', 'medicines', 'categories', 'manufacturers', 'suppliers',
    'purchases', 'sales', 'sales_returns', 'purchase_returns', 'inventory',
    'expiry', 'customers', 'expenses', 'cash', 'reports', 'users', 'settings',
    'backups', 'cancel_sale', 'delete_records', 'adjust_ledger', 'change_prices',
  ],
  pharmacist: [
    'dashboard', 'pos', 'medicines', 'categories', 'manufacturers', 'inventory',
    'expiry', 'customers', 'sales', 'sales_returns', 'reports',
  ],
  cashier: [
    'dashboard', 'pos', 'sales', 'customers', 'sales_returns',
  ],
  inventory_manager: [
    'dashboard', 'medicines', 'categories', 'manufacturers', 'suppliers',
    'purchases', 'purchase_returns', 'inventory', 'expiry', 'reports',
  ],
  accountant: [
    'dashboard', 'suppliers', 'purchases', 'sales', 'customers', 'expenses',
    'cash', 'reports', 'adjust_ledger',
  ],
};

export function hasPermission(role: AppRole, perm: string): boolean {
  return (ROLE_PERMISSIONS[role] ?? []).includes(perm);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;

    const email = decoded.email ?? '';
    const displayName = (decoded.name as string | undefined) || email.split('@')[0] || 'Staff Member';

    // Check existing user first
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    let appUser = existing[0];
    if (!appUser) {
      // First user in database or owner email gets admin role
      const countRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(users);
      const isFirstUser = (countRes[0]?.cnt ?? 0) === 0;
      const defaultRole: AppRole = isFirstUser ? 'admin' : 'cashier';

      const inserted = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName: displayName,
          role: defaultRole,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email },
        })
        .returning();
      appUser = inserted[0];
    }

    if (!appUser || !appUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Please contact the store administrator.' });
      return;
    }

    req.appUser = {
      id: appUser.id,
      uid: appUser.uid,
      email: appUser.email,
      fullName: appUser.fullName,
      role: appUser.role as AppRole,
      phone: appUser.phone,
      isActive: appUser.isActive,
    };

    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

export function requireRole(...allowedRoles: AppRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.appUser.role === 'admin' || allowedRoles.includes(req.appUser.role)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Forbidden: Your role does not have permission for this action.' });
  };
}
