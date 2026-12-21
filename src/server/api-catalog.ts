import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  categories,
  manufacturers,
  suppliers,
  supplierLedger,
  customers,
  customerLedger,
  medicines,
  medicineBatches,
  stockMovements,
  cashTransactions,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  getTodayKarachi,
  isBatchExpired,
  computeSupplierBalance,
  computeCustomerBalance,
  computeEan13CheckDigit,
  roundMoney,
} from '../utils/pharmacy.ts';
import { logActivity, handleDbError, parsePositiveInt } from './helpers.ts';

export const catalogRouter = Router();
catalogRouter.use(requireAuth);

// --- Categories ---
const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(''),
});

catalogRouter.get('/categories', async (_req, res) => {
  try {
    const rows = await db.select().from(categories).orderBy(asc(categories.name));
    res.json({ categories: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch categories');
  }
});

catalogRouter.post('/categories', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Category name is required (min 2 characters).' });
      return;
    }
    const [row] = await db.insert(categories).values(parsed.data).returning();
    await logActivity(req, 'create', 'category', row.id, `Added category ${row.name}`);
    res.status(201).json({ category: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to create category');
  }
});

catalogRouter.put('/categories/:id', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid category ID' }); return; }
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid category details' }); return; }
    const [row] = await db.update(categories).set(parsed.data).where(eq(categories.id, id)).returning();
    if (!row) { res.status(404).json({ error: 'Category not found' }); return; }
    await logActivity(req, 'update', 'category', id, `Updated category ${row.name}`);
    res.json({ category: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to update category');
  }
});

catalogRouter.delete('/categories/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid category ID' }); return; }
    const [deleted] = await db.delete(categories).where(eq(categories.id, id)).returning();
    if (!deleted) { res.status(404).json({ error: 'Category not found' }); return; }
    await logActivity(req, 'delete', 'category', id, `Deleted category ${deleted.name}`);
    res.json({ ok: true });
  } catch (err) {
    handleDbError(res, err, 'Failed to delete category');
  }
});

// --- Manufacturers ---
const manufacturerSchema = z.object({
  name: z.string().trim().min(2).max(150),
  country: z.string().trim().min(2).max(80).optional().default('Pakistan'),
  phone: z.string().trim().max(40).optional().default(''),
  website: z.string().trim().max(150).optional().default(''),
});

catalogRouter.get('/manufacturers', async (_req, res) => {
  try {
    const rows = await db.select().from(manufacturers).orderBy(asc(manufacturers.name));
    res.json({ manufacturers: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch manufacturers');
  }
});

catalogRouter.post('/manufacturers', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const parsed = manufacturerSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Manufacturer name is required.' }); return; }
    const [row] = await db.insert(manufacturers).values(parsed.data).returning();
    await logActivity(req, 'create', 'manufacturer', row.id, `Added manufacturer ${row.name}`);
    res.status(201).json({ manufacturer: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to create manufacturer');
  }
});

catalogRouter.put('/manufacturers/:id', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid manufacturer ID' }); return; }
    const parsed = manufacturerSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid manufacturer details' }); return; }
    const [row] = await db.update(manufacturers).set(parsed.data).where(eq(manufacturers.id, id)).returning();
    if (!row) { res.status(404).json({ error: 'Manufacturer not found' }); return; }
    await logActivity(req, 'update', 'manufacturer', id, `Updated manufacturer ${row.name}`);
    res.json({ manufacturer: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to update manufacturer');
  }
});

catalogRouter.delete('/manufacturers/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid manufacturer ID' }); return; }
    const [deleted] = await db.delete(manufacturers).where(eq(manufacturers.id, id)).returning();
    if (!deleted) { res.status(404).json({ error: 'Manufacturer not found' }); return; }
    await logActivity(req, 'delete', 'manufacturer', id, `Deleted manufacturer ${deleted.name}`);
    res.json({ ok: true });
  } catch (err) {
    handleDbError(res, err, 'Failed to delete manufacturer');
  }
});

// --- Medicines + Batch Aggregation ---
const medicineSchema = z.object({
  name: z.string().trim().min(2).max(160),
  genericName: z.string().trim().min(2).max(160),
  brandName: z.string().trim().max(120).optional().default(''),
  categoryId: z.number().int().positive().nullable().optional(),
  manufacturerId: z.number().int().positive().nullable().optional(),
  medicineType: z.string().trim().max(60).optional().default('Allopathic'),
  strength: z.string().trim().max(60).optional().default(''),
  dosageForm: z.string().trim().max(60).optional().default('Tablet'),
  packSize: z.string().trim().max(60).optional().default('1x10'),
  unitOfMeasurement: z.string().trim().max(40).optional().default('Box'),
  sellingUnit: z.string().trim().max(40).optional().default('Strip'),
  unitsPerPack: z.number().int().min(1).max(1000).optional().default(1),
  wholesalePrice: z.number().min(0).optional().default(0),
  barcode: z.string().trim().max(64).optional().default(''),
  minStockLevel: z.number().int().min(0).optional().default(10),
  rackLocation: z.string().trim().max(40).optional().default(''),
  prescriptionRequired: z.boolean().optional().default(false),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  description: z.string().trim().max(600).optional().default(''),
  initialBatch: z
    .object({
      batchNumber: z.string().trim().min(1).max(60),
      mfgDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      purchasePrice: z.number().min(0),
      retailPrice: z.number().min(0),
      quantityUnits: z.number().int().min(0),
    })
    .optional(),
});

catalogRouter.get('/medicines', async (req, res) => {
  try {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const today = getTodayKarachi();

    const [medRows, catRows, mfgRows, batchRows] = await Promise.all([
      db.select().from(medicines).orderBy(asc(medicines.name)),
      db.select().from(categories),
      db.select().from(manufacturers),
      db.select().from(medicineBatches).orderBy(asc(medicineBatches.expiryDate)),
    ]);

    const catMap = new Map(catRows.map((c) => [c.id, c.name]));
    const mfgMap = new Map(mfgRows.map((m) => [m.id, m.name]));
    const batchesByMed = new Map<number, typeof batchRows>();

    for (const b of batchRows) {
      const list = batchesByMed.get(b.medicineId) ?? [];
      list.push(b);
      batchesByMed.set(b.medicineId, list);
    }

    const enriched = medRows
      .filter((m) => {
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.genericName.toLowerCase().includes(q) ||
          m.brandName.toLowerCase().includes(q) ||
          m.barcode.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q)
        );
      })
      .map((m) => {
        const bs = batchesByMed.get(m.id) ?? [];
        let totalStock = 0;
        let validStock = 0;
        let expiredStock = 0;
        let nearestExpiry: string | null = null;
        let retailPrice = 0;
        let purchasePrice = 0;

        for (const b of bs) {
          totalStock += b.quantityUnits;
          if (isBatchExpired(b.expiryDate, today)) {
            expiredStock += b.quantityUnits;
          } else {
            validStock += b.quantityUnits;
            if (b.quantityUnits > 0 && !nearestExpiry) {
              nearestExpiry = b.expiryDate;
              retailPrice = Number(b.retailPrice);
              purchasePrice = Number(b.purchasePrice);
            }
          }
        }
        if (retailPrice === 0 && bs.length > 0) {
          retailPrice = Number(bs[bs.length - 1].retailPrice);
          purchasePrice = Number(bs[bs.length - 1].purchasePrice);
        }

        return {
          ...m,
          categoryName: m.categoryId ? catMap.get(m.categoryId) ?? null : null,
          manufacturerName: m.manufacturerId ? mfgMap.get(m.manufacturerId) ?? null : null,
          totalStock,
          validStock,
          expiredStock,
          nearestExpiry,
          retailPrice,
          purchasePrice,
          batches: bs,
        };
      });

    res.json({ medicines: enriched });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch medicines');
  }
});

catalogRouter.post('/medicines', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const parsed = medicineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid medicine data' });
      return;
    }
    const data = parsed.data;

    const result = await db.transaction(async (tx) => {
      const countRes = await tx.select({ cnt: sql<number>`count(*)::int` }).from(medicines);
      const nextNum = (countRes[0]?.cnt ?? 0) + 1;
      const code = `MED-${String(nextNum).padStart(3, '0')}`;
      const prefix = `8961001${String(nextNum).padStart(5, '0')}`;
      const barcode = data.barcode || `${prefix}${computeEan13CheckDigit(prefix)}`;

      const [med] = await tx
        .insert(medicines)
        .values({
          code,
          name: data.name,
          genericName: data.genericName,
          brandName: data.brandName || data.name.split(' ')[0],
          categoryId: data.categoryId ?? null,
          manufacturerId: data.manufacturerId ?? null,
          medicineType: data.medicineType,
          strength: data.strength,
          dosageForm: data.dosageForm,
          packSize: data.packSize,
          unitOfMeasurement: data.unitOfMeasurement,
          sellingUnit: data.sellingUnit,
          unitsPerPack: data.unitsPerPack,
          wholesalePrice: String(data.wholesalePrice),
          barcode,
          minStockLevel: data.minStockLevel,
          rackLocation: data.rackLocation,
          prescriptionRequired: data.prescriptionRequired,
          status: data.status,
          description: data.description,
        })
        .returning();

      if (data.initialBatch && data.initialBatch.quantityUnits > 0) {
        const [batch] = await tx
          .insert(medicineBatches)
          .values({
            medicineId: med.id,
            batchNumber: data.initialBatch.batchNumber,
            mfgDate: data.initialBatch.mfgDate,
            expiryDate: data.initialBatch.expiryDate,
            purchasePrice: String(data.initialBatch.purchasePrice),
            retailPrice: String(data.initialBatch.retailPrice),
            wholesalePrice: String(data.wholesalePrice),
            quantityUnits: data.initialBatch.quantityUnits,
            initialUnits: data.initialBatch.quantityUnits,
          })
          .returning();

        await tx.insert(stockMovements).values({
          medicineId: med.id,
          batchId: batch.id,
          movementType: 'adjustment_in',
          quantityChange: data.initialBatch.quantityUnits,
          balanceAfter: data.initialBatch.quantityUnits,
          referenceNumber: `INIT-${med.code}`,
          reason: 'Initial opening stock',
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      return med;
    });

    await logActivity(req, 'create', 'medicine', result.id, `Added medicine ${result.name} (${result.barcode})`);
    res.status(201).json({ medicine: result });
  } catch (err) {
    handleDbError(res, err, 'Failed to create medicine');
  }
});

catalogRouter.put('/medicines/:id', requireRole('admin', 'pharmacist', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid medicine ID' }); return; }
    const parsed = medicineSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid medicine update data' }); return; }
    const d = parsed.data;
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (d.name !== undefined) updateData.name = d.name;
    if (d.genericName !== undefined) updateData.genericName = d.genericName;
    if (d.brandName !== undefined) updateData.brandName = d.brandName;
    if (d.categoryId !== undefined) updateData.categoryId = d.categoryId;
    if (d.manufacturerId !== undefined) updateData.manufacturerId = d.manufacturerId;
    if (d.medicineType !== undefined) updateData.medicineType = d.medicineType;
    if (d.strength !== undefined) updateData.strength = d.strength;
    if (d.dosageForm !== undefined) updateData.dosageForm = d.dosageForm;
    if (d.packSize !== undefined) updateData.packSize = d.packSize;
    if (d.unitOfMeasurement !== undefined) updateData.unitOfMeasurement = d.unitOfMeasurement;
    if (d.sellingUnit !== undefined) updateData.sellingUnit = d.sellingUnit;
    if (d.unitsPerPack !== undefined) updateData.unitsPerPack = d.unitsPerPack;
    if (d.wholesalePrice !== undefined) updateData.wholesalePrice = String(d.wholesalePrice);
    if (d.barcode !== undefined && d.barcode.length > 0) updateData.barcode = d.barcode;
    if (d.minStockLevel !== undefined) updateData.minStockLevel = d.minStockLevel;
    if (d.rackLocation !== undefined) updateData.rackLocation = d.rackLocation;
    if (d.prescriptionRequired !== undefined) updateData.prescriptionRequired = d.prescriptionRequired;
    if (d.status !== undefined) updateData.status = d.status;
    if (d.description !== undefined) updateData.description = d.description;

    const [updated] = await db.update(medicines).set(updateData).where(eq(medicines.id, id)).returning();
    if (!updated) { res.status(404).json({ error: 'Medicine not found' }); return; }
    await logActivity(req, 'update', 'medicine', id, `Updated medicine ${updated.name}`);
    res.json({ medicine: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update medicine');
  }
});

catalogRouter.delete('/medicines/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid medicine ID' }); return; }
    const [deleted] = await db.delete(medicines).where(eq(medicines.id, id)).returning();
    if (!deleted) { res.status(404).json({ error: 'Medicine not found' }); return; }
    await logActivity(req, 'delete', 'medicine', id, `Deleted medicine ${deleted.name}`);
    res.json({ ok: true });
  } catch (err) {
    handleDbError(res, err, 'Cannot delete medicine with existing batches or transactions.');
  }
});

// --- Batch price / details update (admin / inventory_manager only) ---
catalogRouter.put('/batches/:id', requireRole('admin', 'inventory_manager'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid batch ID' }); return; }
    const schema = z.object({
      retailPrice: z.number().min(0).optional(),
      purchasePrice: z.number().min(0).optional(),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid batch update' }); return; }
    const updateData: Record<string, unknown> = {};
    if (parsed.data.retailPrice !== undefined) updateData.retailPrice = String(parsed.data.retailPrice);
    if (parsed.data.purchasePrice !== undefined) updateData.purchasePrice = String(parsed.data.purchasePrice);
    if (parsed.data.expiryDate !== undefined) updateData.expiryDate = parsed.data.expiryDate;

    const [updated] = await db.update(medicineBatches).set(updateData).where(eq(medicineBatches.id, id)).returning();
    if (!updated) { res.status(404).json({ error: 'Batch not found' }); return; }
    await logActivity(req, 'price_change', 'batch', id, `Updated batch ${updated.batchNumber} pricing/expiry`);
    res.json({ batch: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update batch');
  }
});

// --- Suppliers & Pharmaceutical Companies (dynamic ledger balance) ---
const supplierSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  distributorName: z.string().trim().max(160).optional().default(''),
  contactPerson: z.string().trim().max(120).optional().default(''),
  phone: z.string().trim().min(5).max(40),
  whatsapp: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().max(260).optional().default(''),
  ntn: z.string().trim().max(50).optional().default(''),
  openingBalance: z.number().min(0).optional().default(0),
  paymentTerms: z.string().trim().max(60).optional().default('Net 30 Days'),
  notes: z.string().trim().max(500).optional().default(''),
});

catalogRouter.get('/suppliers', async (_req, res) => {
  try {
    const [supRows, ledgerRows] = await Promise.all([
      db.select().from(suppliers).orderBy(asc(suppliers.companyName)),
      db.select().from(supplierLedger).orderBy(asc(supplierLedger.entryDate), asc(supplierLedger.id)),
    ]);

    const grouped = new Map<number, typeof ledgerRows>();
    for (const entry of ledgerRows) {
      const list = grouped.get(entry.supplierId) ?? [];
      list.push(entry);
      grouped.set(entry.supplierId, list);
    }

    const enriched = supRows.map((s) => {
      const entries = grouped.get(s.id) ?? [];
      const calc = computeSupplierBalance(entries);
      const totalPurchases = roundMoney(
        entries
          .filter((e) => e.entryType === 'purchase')
          .reduce((sum, e) => sum + Number(e.credit), 0),
      );
      const totalPayments = roundMoney(
        entries
          .filter((e) => e.entryType === 'payment' || e.entryType === 'advance')
          .reduce((sum, e) => sum + Number(e.debit), 0),
      );
      return {
        ...s,
        outstandingBalance: calc.outstandingBalance,
        totalPurchases,
        totalPayments,
      };
    });

    res.json({ suppliers: enriched });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch suppliers');
  }
});

catalogRouter.post('/suppliers', requireRole('admin', 'inventory_manager', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const parsed = supplierSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid supplier data' }); return; }
    const d = parsed.data;

    const created = await db.transaction(async (tx) => {
      const [sup] = await tx
        .insert(suppliers)
        .values({
          companyName: d.companyName,
          distributorName: d.distributorName,
          contactPerson: d.contactPerson,
          phone: d.phone,
          whatsapp: d.whatsapp,
          email: d.email,
          address: d.address,
          ntn: d.ntn,
          openingBalance: String(d.openingBalance),
          paymentTerms: d.paymentTerms,
          notes: d.notes,
        })
        .returning();

      if (d.openingBalance > 0) {
        await tx.insert(supplierLedger).values({
          supplierId: sup.id,
          entryDate: getTodayKarachi(),
          entryType: 'opening_balance',
          referenceType: 'opening',
          referenceNumber: `OPEN-${sup.id}`,
          description: 'Opening payable balance',
          debit: '0',
          credit: String(d.openingBalance),
          createdByUserId: req.appUser?.id ?? null,
        });
      }
      return sup;
    });

    await logActivity(req, 'create', 'supplier', created.id, `Added supplier ${created.companyName}`);
    res.status(201).json({ supplier: created });
  } catch (err) {
    handleDbError(res, err, 'Failed to create supplier');
  }
});

catalogRouter.put('/suppliers/:id', requireRole('admin', 'inventory_manager', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid supplier ID' }); return; }
    const parsed = supplierSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid supplier update' }); return; }
    const d = parsed.data;
    const updateData: Record<string, unknown> = {};
    if (d.companyName !== undefined) updateData.companyName = d.companyName;
    if (d.distributorName !== undefined) updateData.distributorName = d.distributorName;
    if (d.contactPerson !== undefined) updateData.contactPerson = d.contactPerson;
    if (d.phone !== undefined) updateData.phone = d.phone;
    if (d.whatsapp !== undefined) updateData.whatsapp = d.whatsapp;
    if (d.email !== undefined) updateData.email = d.email;
    if (d.address !== undefined) updateData.address = d.address;
    if (d.ntn !== undefined) updateData.ntn = d.ntn;
    if (d.paymentTerms !== undefined) updateData.paymentTerms = d.paymentTerms;
    if (d.notes !== undefined) updateData.notes = d.notes;

    const [updated] = await db.update(suppliers).set(updateData).where(eq(suppliers.id, id)).returning();
    if (!updated) { res.status(404).json({ error: 'Supplier not found' }); return; }
    await logActivity(req, 'update', 'supplier', id, `Updated supplier ${updated.companyName}`);
    res.json({ supplier: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update supplier');
  }
});

// Supplier immutable ledger statement
catalogRouter.get('/suppliers/:id/ledger', async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid supplier ID' }); return; }
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();

    const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!sup) { res.status(404).json({ error: 'Supplier not found' }); return; }

    const entries = await db
      .select()
      .from(supplierLedger)
      .where(eq(supplierLedger.supplierId, id))
      .orderBy(asc(supplierLedger.entryDate), asc(supplierLedger.id));

    const calc = computeSupplierBalance(entries);
    const filteredRows = calc.rows.filter((r) => {
      if (from && r.entry.entryDate < from) return false;
      if (to && r.entry.entryDate > to) return false;
      return true;
    });

    res.json({
      supplier: sup,
      totalCredit: calc.totalCredit,
      totalDebit: calc.totalDebit,
      outstandingBalance: calc.outstandingBalance,
      entries: filteredRows.map((r) => ({ ...r.entry, runningBalance: r.runningBalance })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch supplier ledger');
  }
});

// Record Supplier Payment / Advance / Debit or Credit Adjustment (immutable ledger entry)
catalogRouter.post('/suppliers/:id/payments', requireRole('admin', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid supplier ID' }); return; }
    const schema = z.object({
      amount: z.number().positive(),
      entryType: z.enum(['payment', 'advance', 'debit_adjustment', 'credit_adjustment']).default('payment'),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      paymentMethod: z.string().trim().max(40).default('Cash'),
      referenceNumber: z.string().trim().max(60).optional().default(''),
      description: z.string().trim().min(2).max(250),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Please enter a valid payment amount and description.' }); return; }
    const d = parsed.data;
    const entryDate = d.entryDate ?? getTodayKarachi();

    const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!sup) { res.status(404).json({ error: 'Supplier not found' }); return; }

    const entry = await db.transaction(async (tx) => {
      const refNum = d.referenceNumber || `PAY-${Date.now().toString().slice(-6)}`;
      const isCredit = d.entryType === 'credit_adjustment';
      const [row] = await tx
        .insert(supplierLedger)
        .values({
          supplierId: id,
          entryDate,
          entryType: d.entryType,
          referenceType: d.entryType,
          referenceNumber: refNum,
          description: d.description,
          debit: isCredit ? '0' : String(d.amount),
          credit: isCredit ? String(d.amount) : '0',
          paymentMethod: d.paymentMethod,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      if (d.entryType === 'payment' || d.entryType === 'advance') {
        await tx.insert(cashTransactions).values({
          txnDate: entryDate,
          txnType: 'supplier_payment_out',
          direction: 'out',
          amount: String(d.amount),
          paymentMethod: d.paymentMethod,
          description: `${sup.companyName}: ${d.description}`,
          referenceNumber: refNum,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      return row;
    });

    await logActivity(req, 'supplier_ledger', 'supplier', id, `${d.entryType} of Rs. ${d.amount} for ${sup.companyName}`);
    res.status(201).json({ entry });
  } catch (err) {
    handleDbError(res, err, 'Failed to record supplier payment');
  }
});

// --- Customers & Receivables ---
const customerSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  phone: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(260).optional().default(''),
  patientRef: z.string().trim().max(60).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

catalogRouter.get('/customers', async (_req, res) => {
  try {
    const [custRows, ledgerRows] = await Promise.all([
      db.select().from(customers).orderBy(asc(customers.fullName)),
      db.select().from(customerLedger).orderBy(asc(customerLedger.entryDate), asc(customerLedger.id)),
    ]);

    const grouped = new Map<number, typeof ledgerRows>();
    for (const e of ledgerRows) {
      const list = grouped.get(e.customerId) ?? [];
      list.push(e);
      grouped.set(e.customerId, list);
    }

    const enriched = custRows.map((c) => {
      const calc = computeCustomerBalance(grouped.get(c.id) ?? []);
      return {
        ...c,
        receivableBalance: calc.receivableBalance,
        totalBilled: calc.totalDebit,
      };
    });

    res.json({ customers: enriched });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch customers');
  }
});

catalogRouter.post('/customers', requireRole('admin', 'pharmacist', 'cashier', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Customer name is required.' }); return; }
    const [row] = await db.insert(customers).values(parsed.data).returning();
    await logActivity(req, 'create', 'customer', row.id, `Added customer ${row.fullName}`);
    res.status(201).json({ customer: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to create customer');
  }
});

catalogRouter.put('/customers/:id', requireRole('admin', 'pharmacist', 'cashier', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid customer ID' }); return; }
    const parsed = customerSchema.partial().safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid customer update' }); return; }
    const [row] = await db.update(customers).set(parsed.data).where(eq(customers.id, id)).returning();
    if (!row) { res.status(404).json({ error: 'Customer not found' }); return; }
    res.json({ customer: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to update customer');
  }
});

catalogRouter.get('/customers/:id/ledger', async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid customer ID' }); return; }
    const [cust] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!cust) { res.status(404).json({ error: 'Customer not found' }); return; }
    const entries = await db
      .select()
      .from(customerLedger)
      .where(eq(customerLedger.customerId, id))
      .orderBy(asc(customerLedger.entryDate), asc(customerLedger.id));
    const calc = computeCustomerBalance(entries);
    res.json({
      customer: cust,
      totalDebit: calc.totalDebit,
      totalCredit: calc.totalCredit,
      receivableBalance: calc.receivableBalance,
      entries: calc.rows.map((r) => ({ ...r.entry, runningBalance: r.runningBalance })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch customer ledger');
  }
});

catalogRouter.post('/customers/:id/payments', requireRole('admin', 'cashier', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid customer ID' }); return; }
    const schema = z.object({
      amount: z.number().positive(),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      paymentMethod: z.string().trim().max(40).default('Cash'),
      description: z.string().trim().min(2).max(200).default('Customer balance payment'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid payment amount.' }); return; }
    const d = parsed.data;
    const entryDate = d.entryDate ?? getTodayKarachi();

    const [cust] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!cust) { res.status(404).json({ error: 'Customer not found' }); return; }

    const entry = await db.transaction(async (tx) => {
      const refNum = `CPAY-${Date.now().toString().slice(-6)}`;
      const [row] = await tx
        .insert(customerLedger)
        .values({
          customerId: id,
          entryDate,
          entryType: 'payment',
          referenceNumber: refNum,
          description: d.description,
          debit: '0',
          credit: String(d.amount),
          paymentMethod: d.paymentMethod,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      await tx.insert(cashTransactions).values({
        txnDate: entryDate,
        txnType: 'customer_payment_in',
        direction: 'in',
        amount: String(d.amount),
        paymentMethod: d.paymentMethod,
        description: `Payment received from ${cust.fullName}`,
        referenceNumber: refNum,
        createdByUserId: req.appUser?.id ?? null,
      });

      return row;
    });

    await logActivity(req, 'customer_payment', 'customer', id, `Received Rs. ${d.amount} from ${cust.fullName}`);
    res.status(201).json({ entry });
  } catch (err) {
    handleDbError(res, err, 'Failed to record customer payment');
  }
});

// Stock movements list for inventory audit
catalogRouter.get('/stock-movements', async (_req, res) => {
  try {
    const [moves, meds, bs] = await Promise.all([
      db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)).limit(200),
      db.select({ id: medicines.id, name: medicines.name, sellingUnit: medicines.sellingUnit }).from(medicines),
      db.select({ id: medicineBatches.id, batchNumber: medicineBatches.batchNumber }).from(medicineBatches),
    ]);
    const medMap = new Map(meds.map((m) => [m.id, m]));
    const batchMap = new Map(bs.map((b) => [b.id, b.batchNumber]));
    res.json({
      movements: moves.map((mv) => ({
        ...mv,
        medicineName: medMap.get(mv.medicineId)?.name ?? 'Unknown',
        sellingUnit: medMap.get(mv.medicineId)?.sellingUnit ?? 'Unit',
        batchNumber: mv.batchId ? batchMap.get(mv.batchId) ?? '-' : '-',
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch stock movements');
  }
});
