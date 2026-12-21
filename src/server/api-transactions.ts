import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  users,
  settings,
  categories,
  manufacturers,
  suppliers,
  customers,
  medicines,
  medicineBatches,
  purchases,
  purchaseItems,
  supplierLedger,
  sales,
  saleItems,
  customerLedger,
  salesReturns,
  salesReturnItems,
  purchaseReturns,
  purchaseReturnItems,
  stockMovements,
  expenses,
  cashTransactions,
  activityLogs,
  backups,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest, ROLE_PERMISSIONS } from '../middleware/auth.ts';
import {
  getTodayKarachi,
  isBatchExpired,
  classifyExpiryStatus,
  parseExpiryThresholds,
  computeSupplierBalance,
  computeCustomerBalance,
  computeSaleTotals,
  computePurchaseTotals,
  computeProfitSummary,
  selectFefoBatches,
  roundMoney,
  generateSqlDump,
} from '../utils/pharmacy.ts';
import { logActivity, handleDbError, nextInvoiceCode, parsePositiveInt } from './helpers.ts';

export const txRouter = Router();
txRouter.use(requireAuth);

// --- Dashboard Summary (100% live database computations) ---
txRouter.get('/dashboard', async (_req, res) => {
  try {
    const today = getTodayKarachi();
    const monthPrefix = today.slice(0, 7);

    const [
      settingsRows,
      medRows,
      catRows,
      batchRows,
      supRows,
      supLedgerRows,
      custRows,
      custLedgerRows,
      saleRows,
      saleItemRows,
      retItemRows,
      purchaseRows,
      expenseRows,
      cashRows,
    ] = await Promise.all([
      db.select().from(settings).where(eq(settings.id, 1)).limit(1),
      db.select().from(medicines),
      db.select().from(categories),
      db.select().from(medicineBatches),
      db.select().from(suppliers),
      db.select().from(supplierLedger).orderBy(asc(supplierLedger.entryDate), asc(supplierLedger.id)),
      db.select().from(customers),
      db.select().from(customerLedger).orderBy(asc(customerLedger.entryDate), asc(customerLedger.id)),
      db.select().from(sales).orderBy(desc(sales.id)),
      db.select().from(saleItems),
      db.select().from(salesReturnItems),
      db.select().from(purchases).orderBy(desc(purchases.id)),
      db.select().from(expenses),
      db.select().from(cashTransactions),
    ]);

    const thresholds = parseExpiryThresholds(settingsRows[0]?.expiryAlertDays);
    const medMap = new Map(medRows.map((m) => [m.id, m]));
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));
    const supMap = new Map(supRows.map((s) => [s.id, s.companyName]));

    const completedSales = saleRows.filter((s) => s.status === 'completed');
    const saleMap = new Map(completedSales.map((s) => [s.id, s]));
    const saleItemsBySale = new Map<number, typeof saleItemRows>();
    for (const si of saleItemRows) {
      const list = saleItemsBySale.get(si.saleId) ?? [];
      list.push(si);
      saleItemsBySale.set(si.saleId, list);
    }

    const todaySalesRows = completedSales.filter((s) => s.saleDate === today);
    const monthSalesRows = completedSales.filter((s) => s.saleDate.startsWith(monthPrefix));

    const todaySales = roundMoney(todaySalesRows.reduce((s, r) => s + Number(r.totalAmount), 0));
    const monthlySales = roundMoney(monthSalesRows.reduce((s, r) => s + Number(r.totalAmount), 0));

    const todayPurchases = roundMoney(
      purchaseRows
        .filter((p) => p.status === 'confirmed' && p.purchaseDate === today)
        .reduce((s, r) => s + Number(r.totalAmount), 0),
    );

    const todaySoldItems = todaySalesRows.flatMap((s) => saleItemsBySale.get(s.id) ?? []).map((si) => ({
      quantityUnits: si.quantityUnits,
      unitCostPrice: Number(si.unitCostPrice),
      unitSalePrice: Number(si.unitSalePrice),
      discountAmount: Number(si.discountAmount),
    }));
    const todayDiscounts = roundMoney(todaySalesRows.reduce((s, r) => s + Number(r.discountAmount), 0));
    const todayGrossProfit = computeProfitSummary(todaySoldItems, todayDiscounts, [], 0).grossProfit;

    const monthSoldItems = monthSalesRows.flatMap((s) => saleItemsBySale.get(s.id) ?? []).map((si) => ({
      quantityUnits: si.quantityUnits,
      unitCostPrice: Number(si.unitCostPrice),
      unitSalePrice: Number(si.unitSalePrice),
      discountAmount: Number(si.discountAmount),
    }));
    const monthDiscounts = roundMoney(monthSalesRows.reduce((s, r) => s + Number(r.discountAmount), 0));
    const monthExpenses = roundMoney(
      expenseRows.filter((e) => e.expenseDate.startsWith(monthPrefix)).reduce((s, e) => s + Number(e.amount), 0),
    );
    const monthReturns = retItemRows.map((ri) => ({
      quantityUnits: ri.quantityUnits,
      unitCostPrice: Number(ri.unitCostPrice),
      lineRefund: Number(ri.lineRefund),
      restocked: ri.restocked,
    }));
    const monthlyProfit = computeProfitSummary(monthSoldItems, monthDiscounts, monthReturns, monthExpenses).netProfit;

    // Inventory stats
    let totalInventoryValue = 0;
    let expiredCount = 0;
    let nearExpiryCount = 0;
    const expiringBatches: Array<{ id: number; medicineName: string; batchNumber: string; expiryDate: string; quantityUnits: number; status: string }> = [];
    const validStockByMed = new Map<number, number>();

    for (const b of batchRows) {
      if (b.quantityUnits <= 0) continue;
      const status = classifyExpiryStatus(b.expiryDate, today, thresholds);
      if (status === 'expired') {
        expiredCount += 1;
        expiringBatches.push({
          id: b.id,
          medicineName: medMap.get(b.medicineId)?.name ?? 'Medicine',
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          quantityUnits: b.quantityUnits,
          status,
        });
      } else {
        totalInventoryValue = roundMoney(totalInventoryValue + b.quantityUnits * Number(b.purchasePrice));
        validStockByMed.set(b.medicineId, (validStockByMed.get(b.medicineId) ?? 0) + b.quantityUnits);
        if (status !== 'valid') {
          nearExpiryCount += 1;
          expiringBatches.push({
            id: b.id,
            medicineName: medMap.get(b.medicineId)?.name ?? 'Medicine',
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate,
            quantityUnits: b.quantityUnits,
            status,
          });
        }
      }
    }
    expiringBatches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalMedicinesInStock = 0;
    const lowStockMedicines: Array<{ id: number; name: string; genericName: string; validStock: number; minStockLevel: number; sellingUnit: string }> = [];

    for (const m of medRows) {
      const vs = validStockByMed.get(m.id) ?? 0;
      if (vs > 0) totalMedicinesInStock += 1;
      if (vs === 0) outOfStockCount += 1;
      if (vs <= m.minStockLevel) {
        lowStockCount += 1;
        lowStockMedicines.push({
          id: m.id,
          name: m.name,
          genericName: m.genericName,
          validStock: vs,
          minStockLevel: m.minStockLevel,
          sellingUnit: m.sellingUnit,
        });
      }
    }

    // Payables & Receivables from immutable ledgers
    const supBal = computeSupplierBalance(supLedgerRows).outstandingBalance;
    const custBal = computeCustomerBalance(custLedgerRows).receivableBalance;

    const dailyCashBalance = roundMoney(
      cashRows.reduce((bal, t) => bal + (t.direction === 'in' ? Number(t.amount) : -Number(t.amount)), 0),
    );

    // 7-day trend
    const salesTrend: { date: string; sales: number; purchases: number; profit: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const daySalesRows = completedSales.filter((s) => s.saleDate === iso);
      const daySales = roundMoney(daySalesRows.reduce((s, r) => s + Number(r.totalAmount), 0));
      const dayPurch = roundMoney(
        purchaseRows.filter((p) => p.status === 'confirmed' && p.purchaseDate === iso).reduce((s, r) => s + Number(r.totalAmount), 0),
      );
      const dayItems = daySalesRows.flatMap((s) => saleItemsBySale.get(s.id) ?? []).map((si) => ({
        quantityUnits: si.quantityUnits,
        unitCostPrice: Number(si.unitCostPrice),
        unitSalePrice: Number(si.unitSalePrice),
        discountAmount: Number(si.discountAmount),
      }));
      const dayDisc = roundMoney(daySalesRows.reduce((s, r) => s + Number(r.discountAmount), 0));
      const dayProfit = computeProfitSummary(dayItems, dayDisc, [], 0).grossProfit;
      salesTrend.push({
        date: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
        sales: daySales,
        purchases: dayPurch,
        profit: dayProfit,
      });
    }

    // Category revenue breakdown
    const catRev = new Map<string, number>();
    for (const si of saleItemRows) {
      if (!saleMap.has(si.saleId)) continue;
      const med = medMap.get(si.medicineId);
      const cName = med?.categoryId ? catMap.get(med.categoryId) ?? 'Other' : 'Other';
      catRev.set(cName, roundMoney((catRev.get(cName) ?? 0) + Number(si.lineTotal)));
    }
    const categorySales = Array.from(catRev.entries())
      .map(([category, revenue]) => ({ category, revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const recentPayments = supLedgerRows
      .filter((e) => e.entryType === 'payment' || e.entryType === 'advance')
      .slice(-6)
      .reverse()
      .map((e) => ({
        id: e.id,
        entryDate: e.entryDate,
        supplierName: supMap.get(e.supplierId) ?? 'Supplier',
        referenceNumber: e.referenceNumber,
        debit: e.debit,
        paymentMethod: e.paymentMethod,
      }));

    res.json({
      todaySales,
      todayPurchases,
      todayGrossProfit,
      monthlySales,
      monthlyProfit,
      totalInventoryValue,
      totalMedicinesInStock,
      lowStockCount,
      outOfStockCount,
      expiredCount,
      nearExpiryCount,
      totalSuppliers: supRows.length,
      totalCustomers: custRows.length,
      totalSupplierPayables: supBal,
      totalCustomerReceivables: custBal,
      dailyCashBalance,
      salesTrend,
      categorySales,
      recentSales: completedSales.slice(0, 6).map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        saleDate: s.saleDate,
        customerName: s.customerName,
        totalAmount: s.totalAmount,
        paymentMethod: s.paymentMethod,
        status: s.status,
      })),
      recentPurchases: purchaseRows.slice(0, 6).map((p) => ({
        id: p.id,
        invoiceNumber: p.invoiceNumber,
        purchaseDate: p.purchaseDate,
        supplierName: supMap.get(p.supplierId) ?? 'Supplier',
        totalAmount: p.totalAmount,
        paidAmount: p.paidAmount,
        status: p.status,
      })),
      recentPayments,
      lowStockMedicines: lowStockMedicines.slice(0, 6),
      expiringBatches: expiringBatches.slice(0, 6),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load dashboard summary');
  }
});

// --- Purchases (Stock In) ---
const purchaseCreateSchema = z.object({
  supplierId: z.number().int().positive(),
  supplierInvoiceNumber: z.string().trim().max(80).optional().default(''),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  overallDiscount: z.number().min(0).optional().default(0),
  overallTax: z.number().min(0).optional().default(0),
  paidAmount: z.number().min(0).optional().default(0),
  paymentMethod: z.string().trim().max(40).default('Cash'),
  notes: z.string().trim().max(500).optional().default(''),
  items: z
    .array(
      z.object({
        medicineId: z.number().int().positive(),
        batchNumber: z.string().trim().min(1).max(60),
        mfgDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        quantityPacks: z.number().int().positive(),
        purchasePricePerPack: z.number().positive(),
        retailPricePerUnit: z.number().positive(),
        discountAmount: z.number().min(0).optional().default(0),
        taxAmount: z.number().min(0).optional().default(0),
      }),
    )
    .min(1),
});

txRouter.get('/purchases', async (_req, res) => {
  try {
    const [pRows, supRows, itemRows, medRows] = await Promise.all([
      db.select().from(purchases).orderBy(desc(purchases.id)),
      db.select().from(suppliers),
      db.select().from(purchaseItems),
      db.select({ id: medicines.id, name: medicines.name, sellingUnit: medicines.sellingUnit }).from(medicines),
    ]);
    const supMap = new Map(supRows.map((s) => [s.id, s.companyName]));
    const medMap = new Map(medRows.map((m) => [m.id, m]));
    const itemsByPurchase = new Map<number, Array<typeof itemRows[number] & { medicineName: string; sellingUnit: string }>>();

    for (const it of itemRows) {
      const list = itemsByPurchase.get(it.purchaseId) ?? [];
      list.push({
        ...it,
        medicineName: medMap.get(it.medicineId)?.name ?? 'Medicine',
        sellingUnit: medMap.get(it.medicineId)?.sellingUnit ?? 'Unit',
      });
      itemsByPurchase.set(it.purchaseId, list);
    }

    res.json({
      purchases: pRows.map((p) => ({
        ...p,
        supplierName: supMap.get(p.supplierId) ?? 'Supplier',
        items: itemsByPurchase.get(p.id) ?? [],
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch purchases');
  }
});

txRouter.post('/purchases', requireRole('admin', 'inventory_manager', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const parsed = purchaseCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid purchase invoice details' });
      return;
    }
    const d = parsed.data;
    const purchaseDate = d.purchaseDate ?? getTodayKarachi();

    const created = await db.transaction(async (tx) => {
      const [sup] = await tx.select().from(suppliers).where(eq(suppliers.id, d.supplierId)).limit(1);
      if (!sup) throw Object.assign(new Error('Selected supplier not found'), { statusCode: 404 });

      const totals = computePurchaseTotals(
        d.items.map((it) => ({
          quantityPacks: it.quantityPacks,
          purchasePricePerPack: it.purchasePricePerPack,
          discountAmount: it.discountAmount,
          taxAmount: it.taxAmount,
        })),
        d.overallDiscount,
        d.overallTax,
        d.paidAmount,
      );

      const countRes = await tx.select({ cnt: sql<number>`count(*)::int` }).from(purchases);
      const invoiceNumber = nextInvoiceCode('PUR', (countRes[0]?.cnt ?? 0) + 1);

      const [purchaseRow] = await tx
        .insert(purchases)
        .values({
          invoiceNumber,
          supplierInvoiceNumber: d.supplierInvoiceNumber,
          supplierId: d.supplierId,
          purchaseDate,
          subtotal: String(totals.subtotal),
          discountAmount: String(totals.discountTotal),
          taxAmount: String(totals.taxTotal),
          totalAmount: String(totals.totalAmount),
          paidAmount: String(totals.paidAmount),
          paymentMethod: d.paymentMethod,
          status: 'confirmed',
          notes: d.notes,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      for (const it of d.items) {
        const [med] = await tx.select().from(medicines).where(eq(medicines.id, it.medicineId)).limit(1);
        if (!med) throw Object.assign(new Error('Medicine not found in catalog'), { statusCode: 404 });
        const unitsAdded = it.quantityPacks * Math.max(1, med.unitsPerPack);
        const unitCost = roundMoney(it.purchasePricePerPack / Math.max(1, med.unitsPerPack));

        // Upsert batch safely inside transaction
        const existingBatch = await tx
          .select()
          .from(medicineBatches)
          .where(
            sql`${medicineBatches.medicineId} = ${it.medicineId} AND ${medicineBatches.batchNumber} = ${it.batchNumber}`,
          )
          .limit(1);

        let batchRow = existingBatch[0];
        if (batchRow) {
          const newQty = batchRow.quantityUnits + unitsAdded;
          const [updated] = await tx
            .update(medicineBatches)
            .set({
              quantityUnits: newQty,
              initialUnits: batchRow.initialUnits + unitsAdded,
              purchasePrice: String(unitCost),
              retailPrice: String(it.retailPricePerUnit),
              expiryDate: it.expiryDate,
              mfgDate: it.mfgDate,
            })
            .where(eq(medicineBatches.id, batchRow.id))
            .returning();
          batchRow = updated;
        } else {
          const [inserted] = await tx
            .insert(medicineBatches)
            .values({
              medicineId: it.medicineId,
              batchNumber: it.batchNumber,
              mfgDate: it.mfgDate,
              expiryDate: it.expiryDate,
              purchasePrice: String(unitCost),
              retailPrice: String(it.retailPricePerUnit),
              wholesalePrice: med.wholesalePrice,
              quantityUnits: unitsAdded,
              initialUnits: unitsAdded,
              supplierId: d.supplierId,
            })
            .returning();
          batchRow = inserted;
        }

        const lineTotal = roundMoney(it.quantityPacks * it.purchasePricePerPack - it.discountAmount + it.taxAmount);
        await tx.insert(purchaseItems).values({
          purchaseId: purchaseRow.id,
          medicineId: it.medicineId,
          batchId: batchRow.id,
          batchNumber: it.batchNumber,
          mfgDate: it.mfgDate,
          expiryDate: it.expiryDate,
          quantityPacks: it.quantityPacks,
          unitsAdded,
          purchasePrice: String(it.purchasePricePerPack),
          retailPrice: String(it.retailPricePerUnit),
          discountAmount: String(it.discountAmount),
          taxAmount: String(it.taxAmount),
          lineTotal: String(lineTotal),
        });

        await tx.insert(stockMovements).values({
          medicineId: it.medicineId,
          batchId: batchRow.id,
          movementType: 'purchase',
          quantityChange: unitsAdded,
          balanceAfter: batchRow.quantityUnits,
          referenceNumber: invoiceNumber,
          reason: `Purchase from ${sup.companyName}`,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      // Immutable supplier ledger: record full invoice credit
      await tx.insert(supplierLedger).values({
        supplierId: d.supplierId,
        entryDate: purchaseDate,
        entryType: 'purchase',
        referenceType: 'purchase',
        referenceId: purchaseRow.id,
        referenceNumber: invoiceNumber,
        description: `Purchase invoice ${d.supplierInvoiceNumber || invoiceNumber} (${d.items.length} items)`,
        debit: '0',
        credit: String(totals.totalAmount),
        paymentMethod: d.paymentMethod,
        createdByUserId: req.appUser?.id ?? null,
      });

      // Record payment (partial, full, or advance)
      if (totals.paidAmount > 0) {
        await tx.insert(supplierLedger).values({
          supplierId: d.supplierId,
          entryDate: purchaseDate,
          entryType: totals.advanceOverpayment > 0 ? 'advance' : 'payment',
          referenceType: 'purchase_payment',
          referenceId: purchaseRow.id,
          referenceNumber: `PAY-${invoiceNumber.slice(4)}`,
          description: `Payment against purchase ${invoiceNumber}`,
          debit: String(totals.paidAmount),
          credit: '0',
          paymentMethod: d.paymentMethod,
          createdByUserId: req.appUser?.id ?? null,
        });

        await tx.insert(cashTransactions).values({
          txnDate: purchaseDate,
          txnType: 'supplier_payment_out',
          direction: 'out',
          amount: String(totals.paidAmount),
          paymentMethod: d.paymentMethod,
          description: `Purchase payment to ${sup.companyName} (${invoiceNumber})`,
          referenceNumber: invoiceNumber,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      return { purchase: purchaseRow, supplierName: sup.companyName, totals };
    });

    await logActivity(
      req,
      'purchase_confirmed',
      'purchase',
      created.purchase.id,
      `Purchase ${created.purchase.invoiceNumber} from ${created.supplierName}: Rs. ${created.totals.totalAmount} (Paid Rs. ${created.totals.paidAmount})`,
    );
    res.status(201).json(created);
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) {
      res.status(status).json({ error: (err as Error).message });
      return;
    }
    handleDbError(res, err, 'Failed to save purchase invoice');
  }
});

// --- Sales (POS with FEFO + Expired Block + No Negative Stock) ---
const saleCreateSchema = z.object({
  customerId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().max(140).optional().default('Walk-in Cash Customer'),
  saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  overallDiscount: z.number().min(0).optional().default(0),
  taxPercent: z.number().min(0).max(100).optional().default(0),
  amountReceived: z.number().min(0).optional().default(0),
  paymentMethod: z.enum(['Cash', 'Card', 'Bank Transfer', 'EasyPaisa', 'JazzCash', 'Credit']).default('Cash'),
  status: z.enum(['completed', 'held']).optional().default('completed'),
  rxVerified: z.boolean().optional().default(false),
  notes: z.string().trim().max(400).optional().default(''),
  items: z
    .array(
      z.object({
        medicineId: z.number().int().positive(),
        batchId: z.number().int().positive().optional(),
        quantityUnits: z.number().int().positive(),
        unitSalePrice: z.number().positive(),
        discountAmount: z.number().min(0).optional().default(0),
      }),
    )
    .min(1),
});

txRouter.get('/sales', async (req, res) => {
  try {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const [saleRows, itemRows] = await Promise.all([
      db.select().from(sales).orderBy(desc(sales.id)),
      db.select().from(saleItems),
    ]);
    const itemsBySale = new Map<number, typeof itemRows>();
    for (const it of itemRows) {
      const list = itemsBySale.get(it.saleId) ?? [];
      list.push(it);
      itemsBySale.set(it.saleId, list);
    }

    const enriched = saleRows
      .filter((s) => {
        if (!q) return true;
        return (
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.saleDate.includes(q)
        );
      })
      .map((s) => ({
        ...s,
        items: itemsBySale.get(s.id) ?? [],
      }));

    res.json({ sales: enriched });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch sales');
  }
});

txRouter.post('/sales', requireRole('admin', 'pharmacist', 'cashier'), async (req: AuthRequest, res) => {
  try {
    const parsed = saleCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sale data' });
      return;
    }
    const d = parsed.data;
    const today = getTodayKarachi();
    const saleDate = d.saleDate ?? today;

    const result = await db.transaction(async (tx) => {
      const [cfg] = await tx.select().from(settings).where(eq(settings.id, 1)).limit(1);
      const requireRx = cfg?.requireRxConfirmation ?? true;
      const allowCredit = cfg?.allowCreditSales ?? true;

      let resolvedCustomerName = d.customerName || 'Walk-in Cash Customer';
      if (d.customerId) {
        const [cust] = await tx.select().from(customers).where(eq(customers.id, d.customerId)).limit(1);
        if (cust) resolvedCustomerName = cust.fullName;
      }

      // Check Rx requirements & FEFO batch availability
      const lineAllocations: Array<{
        medicineId: number;
        medicineName: string;
        batchId: number;
        batchNumber: string;
        quantityUnits: number;
        unitCostPrice: number;
        unitSalePrice: number;
        discountAmount: number;
        currentBatchQty: number;
      }> = [];

      let needsRxVerification = false;

      for (const reqItem of d.items) {
        const [med] = await tx.select().from(medicines).where(eq(medicines.id, reqItem.medicineId)).limit(1);
        if (!med) throw Object.assign(new Error('Medicine not found'), { statusCode: 404 });
        if (med.prescriptionRequired) needsRxVerification = true;

        const medBatches = await tx
          .select()
          .from(medicineBatches)
          .where(eq(medicineBatches.medicineId, reqItem.medicineId))
          .orderBy(asc(medicineBatches.expiryDate), asc(medicineBatches.id));

        if (reqItem.batchId) {
          const target = medBatches.find((b) => b.id === reqItem.batchId);
          if (!target) throw Object.assign(new Error(`Selected batch not found for ${med.name}`), { statusCode: 400 });
          if (isBatchExpired(target.expiryDate, today)) {
            throw Object.assign(new Error(`Cannot sell ${med.name} — batch ${target.batchNumber} is expired!`), { statusCode: 400 });
          }
          if (target.quantityUnits < reqItem.quantityUnits) {
            throw Object.assign(new Error(`Insufficient stock for ${med.name} in batch ${target.batchNumber} (${target.quantityUnits} available).`), { statusCode: 400 });
          }
          lineAllocations.push({
            medicineId: med.id,
            medicineName: med.name,
            batchId: target.id,
            batchNumber: target.batchNumber,
            quantityUnits: reqItem.quantityUnits,
            unitCostPrice: Number(target.purchasePrice),
            unitSalePrice: reqItem.unitSalePrice,
            discountAmount: reqItem.discountAmount,
            currentBatchQty: target.quantityUnits,
          });
        } else {
          // Strict FEFO automatic selection (blocks expired & prevents negative stock)
          const fefo = selectFefoBatches(
            medBatches.map((b) => ({
              id: b.id,
              batchNumber: b.batchNumber,
              expiryDate: b.expiryDate,
              purchasePrice: Number(b.purchasePrice),
              retailPrice: Number(b.retailPrice),
              quantityUnits: b.quantityUnits,
            })),
            reqItem.quantityUnits,
            today,
          );
          if (fefo.shortage > 0) {
            const msg = fefo.skippedExpiredCount > 0
              ? `Insufficient valid (non-expired) stock for ${med.name}. Short by ${fefo.shortage} ${med.sellingUnit}(s).`
              : `Insufficient stock for ${med.name}. Short by ${fefo.shortage} ${med.sellingUnit}(s).`;
            throw Object.assign(new Error(msg), { statusCode: 400 });
          }
          // Allocate line discount proportionally on first split batch
          fefo.allocations.forEach((alloc, idx) => {
            const origBatch = medBatches.find((b) => b.id === alloc.batchId)!;
            lineAllocations.push({
              medicineId: med.id,
              medicineName: med.name,
              batchId: alloc.batchId,
              batchNumber: alloc.batchNumber,
              quantityUnits: alloc.quantityUnits,
              unitCostPrice: alloc.unitCostPrice,
              unitSalePrice: reqItem.unitSalePrice || alloc.unitSalePrice,
              discountAmount: idx === 0 ? reqItem.discountAmount : 0,
              currentBatchQty: origBatch.quantityUnits,
            });
          });
        }
      }

      if (d.status === 'completed' && needsRxVerification && requireRx && !d.rxVerified) {
        throw Object.assign(
          new Error('Prescription verification is required for one or more Rx medicines in this cart.'),
          { statusCode: 400 },
        );
      }

      const totals = computeSaleTotals(
        lineAllocations.map((a) => ({
          quantityUnits: a.quantityUnits,
          unitSalePrice: a.unitSalePrice,
          discountAmount: a.discountAmount,
        })),
        d.overallDiscount,
        d.taxPercent,
        d.status === 'held' ? 0 : d.amountReceived,
        allowCredit && !!d.customerId,
      );

      if (d.status === 'completed' && totals.dueAmount > 0 && (!allowCredit || !d.customerId)) {
        throw Object.assign(
          new Error('Full payment is required for walk-in cash customers. Select a registered customer for credit sales.'),
          { statusCode: 400 },
        );
      }

      const countRes = await tx.select({ cnt: sql<number>`count(*)::int` }).from(sales);
      const prefix = d.status === 'held' ? 'HLD' : 'INV';
      const invoiceNumber = nextInvoiceCode(prefix, (countRes[0]?.cnt ?? 0) + 1);

      const [saleRow] = await tx
        .insert(sales)
        .values({
          invoiceNumber,
          customerId: d.customerId ?? null,
          customerName: resolvedCustomerName,
          saleDate,
          subtotal: String(totals.subtotal),
          discountAmount: String(totals.totalDiscount),
          taxAmount: String(totals.taxAmount),
          totalAmount: String(totals.grandTotal),
          paidAmount: String(totals.paidApplied),
          changeReturned: String(totals.changeReturned),
          dueAmount: String(totals.dueAmount),
          paymentMethod: d.paymentMethod,
          status: d.status,
          rxVerifiedBy: needsRxVerification && d.rxVerified ? (req.appUser?.fullName ?? 'Authorized Staff') : '',
          notes: d.notes,
          cashierName: req.appUser?.fullName ?? 'Staff',
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      const insertedItems = [];
      for (const a of lineAllocations) {
        const lineTotal = roundMoney(a.quantityUnits * a.unitSalePrice - a.discountAmount);
        const [si] = await tx
          .insert(saleItems)
          .values({
            saleId: saleRow.id,
            medicineId: a.medicineId,
            batchId: a.batchId,
            medicineName: a.medicineName,
            batchNumber: a.batchNumber,
            quantityUnits: a.quantityUnits,
            unitCostPrice: String(a.unitCostPrice),
            unitSalePrice: String(a.unitSalePrice),
            discountAmount: String(a.discountAmount),
            lineTotal: String(lineTotal),
          })
          .returning();
        insertedItems.push(si);

        if (d.status === 'completed') {
          const newQty = a.currentBatchQty - a.quantityUnits;
          if (newQty < 0) {
            throw Object.assign(new Error(`Insufficient stock for ${a.medicineName}`), { statusCode: 400 });
          }
          await tx
            .update(medicineBatches)
            .set({ quantityUnits: newQty })
            .where(eq(medicineBatches.id, a.batchId));

          await tx.insert(stockMovements).values({
            medicineId: a.medicineId,
            batchId: a.batchId,
            movementType: 'sale',
            quantityChange: -a.quantityUnits,
            balanceAfter: newQty,
            referenceNumber: invoiceNumber,
            reason: `POS sale to ${resolvedCustomerName}`,
            createdByUserId: req.appUser?.id ?? null,
          });
        }
      }

      if (d.status === 'completed') {
        if (totals.paidApplied > 0) {
          await tx.insert(cashTransactions).values({
            txnDate: saleDate,
            txnType: 'sale_in',
            direction: 'in',
            amount: String(totals.paidApplied),
            paymentMethod: d.paymentMethod === 'Credit' ? 'Cash' : d.paymentMethod,
            description: `POS Sale ${invoiceNumber} (${resolvedCustomerName})`,
            referenceNumber: invoiceNumber,
            createdByUserId: req.appUser?.id ?? null,
          });
        }

        if (totals.dueAmount > 0 && d.customerId) {
          await tx.insert(customerLedger).values({
            customerId: d.customerId,
            entryDate: saleDate,
            entryType: 'credit_sale',
            referenceNumber: invoiceNumber,
            description: `Credit balance on invoice ${invoiceNumber}`,
            debit: String(totals.dueAmount),
            credit: '0',
            paymentMethod: 'Credit',
            createdByUserId: req.appUser?.id ?? null,
          });
        }
      }

      return { sale: { ...saleRow, items: insertedItems } };
    });

    await logActivity(
      req,
      d.status === 'held' ? 'sale_held' : 'sale_completed',
      'sale',
      result.sale.id,
      `${result.sale.invoiceNumber}: Rs. ${result.sale.totalAmount} (${result.sale.paymentMethod})`,
    );
    res.status(201).json(result);
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) {
      res.status(status).json({ error: (err as Error).message });
      return;
    }
    handleDbError(res, err, 'Failed to process sale');
  }
});

// Resume/Delete held sale
txRouter.delete('/sales/:id/held', requireRole('admin', 'pharmacist', 'cashier'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid sale ID' }); return; }
    await db.transaction(async (tx) => {
      const [s] = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!s || s.status !== 'held') throw Object.assign(new Error('Only held sales can be discarded.'), { statusCode: 400 });
      await tx.delete(saleItems).where(eq(saleItems.saleId, id));
      await tx.delete(sales).where(eq(sales.id, id));
    });
    res.json({ ok: true });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) { res.status(status).json({ error: (err as Error).message }); return; }
    handleDbError(res, err, 'Failed to discard held sale');
  }
});

// Cancel completed sale (admin only, restores stock atomically & records reversal)
txRouter.post('/sales/:id/cancel', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid sale ID' }); return; }
    const reason = String(req.body?.reason ?? 'Authorized cancellation').trim();

    await db.transaction(async (tx) => {
      const [s] = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!s) throw Object.assign(new Error('Sale not found'), { statusCode: 404 });
      if (s.status !== 'completed') throw Object.assign(new Error('Only completed sales can be cancelled.'), { statusCode: 400 });

      const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, id));
      for (const it of items) {
        const [b] = await tx.select().from(medicineBatches).where(eq(medicineBatches.id, it.batchId)).limit(1);
        if (b) {
          const newQty = b.quantityUnits + it.quantityUnits;
          await tx.update(medicineBatches).set({ quantityUnits: newQty }).where(eq(medicineBatches.id, b.id));
          await tx.insert(stockMovements).values({
            medicineId: it.medicineId,
            batchId: b.id,
            movementType: 'sale_cancel',
            quantityChange: it.quantityUnits,
            balanceAfter: newQty,
            referenceNumber: s.invoiceNumber,
            reason: `Sale cancelled: ${reason}`,
            createdByUserId: req.appUser?.id ?? null,
          });
        }
      }

      if (Number(s.paidAmount) > 0) {
        await tx.insert(cashTransactions).values({
          txnDate: getTodayKarachi(),
          txnType: 'refund_out',
          direction: 'out',
          amount: s.paidAmount,
          paymentMethod: s.paymentMethod === 'Credit' ? 'Cash' : s.paymentMethod,
          description: `Cancelled sale refund ${s.invoiceNumber}: ${reason}`,
          referenceNumber: s.invoiceNumber,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      if (Number(s.dueAmount) > 0 && s.customerId) {
        await tx.insert(customerLedger).values({
          customerId: s.customerId,
          entryDate: getTodayKarachi(),
          entryType: 'adjustment',
          referenceNumber: s.invoiceNumber,
          description: `Cancelled credit sale ${s.invoiceNumber}`,
          debit: '0',
          credit: s.dueAmount,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      await tx.update(sales).set({ status: 'cancelled', notes: `${s.notes ?? ''} [Cancelled: ${reason}]`.trim() }).where(eq(sales.id, id));
    });

    await logActivity(req, 'sale_cancelled', 'sale', id, `Cancelled sale ID ${id}: ${reason}`);
    res.json({ ok: true });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) { res.status(status).json({ error: (err as Error).message }); return; }
    handleDbError(res, err, 'Failed to cancel sale');
  }
});

// --- Sales Returns ---
txRouter.get('/sales-returns', async (_req, res) => {
  try {
    const [retRows, retItems, saleRows, medRows] = await Promise.all([
      db.select().from(salesReturns).orderBy(desc(salesReturns.id)),
      db.select().from(salesReturnItems),
      db.select({ id: sales.id, invoiceNumber: sales.invoiceNumber, customerName: sales.customerName }).from(sales),
      db.select({ id: medicines.id, name: medicines.name }).from(medicines),
    ]);
    const saleMap = new Map(saleRows.map((s) => [s.id, s]));
    const medMap = new Map(medRows.map((m) => [m.id, m.name]));
    res.json({
      returns: retRows.map((r) => ({
        ...r,
        invoiceNumber: saleMap.get(r.saleId)?.invoiceNumber ?? '-',
        customerName: saleMap.get(r.saleId)?.customerName ?? 'Walk-in',
        items: retItems
          .filter((ri) => ri.salesReturnId === r.id)
          .map((ri) => ({ ...ri, medicineName: medMap.get(ri.medicineId) ?? 'Medicine' })),
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load sales returns');
  }
});

txRouter.post('/sales-returns', requireRole('admin', 'pharmacist', 'cashier'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      saleId: z.number().int().positive(),
      reason: z.string().trim().min(2).max(300),
      refundMethod: z.string().trim().max(40).default('Cash'),
      items: z
        .array(
          z.object({
            saleItemId: z.number().int().positive(),
            quantityUnits: z.number().int().positive(),
            condition: z.enum(['resaleable', 'damaged', 'expired']),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid sales return data' }); return; }
    const d = parsed.data;
    const today = getTodayKarachi();

    const retRow = await db.transaction(async (tx) => {
      const [sale] = await tx.select().from(sales).where(eq(sales.id, d.saleId)).limit(1);
      if (!sale || sale.status !== 'completed') {
        throw Object.assign(new Error('Original completed sale invoice not found'), { statusCode: 404 });
      }
      const origItems = await tx.select().from(saleItems).where(eq(saleItems.saleId, d.saleId));
      let totalRefund = 0;
      const prepared: Array<{
        orig: typeof origItems[number];
        qty: number;
        condition: 'resaleable' | 'damaged' | 'expired';
        lineRefund: number;
        restocked: boolean;
      }> = [];

      for (const reqIt of d.items) {
        const orig = origItems.find((o) => o.id === reqIt.saleItemId);
        if (!orig) throw Object.assign(new Error('Returned item not found on original invoice'), { statusCode: 400 });
        if (reqIt.quantityUnits > orig.quantityUnits) {
          throw Object.assign(new Error(`Cannot return more than sold qty (${orig.quantityUnits}) for ${orig.medicineName}`), { statusCode: 400 });
        }
        const netUnitPrice = roundMoney(Number(orig.lineTotal) / orig.quantityUnits);
        const lineRefund = roundMoney(netUnitPrice * reqIt.quantityUnits);
        totalRefund = roundMoney(totalRefund + lineRefund);
        const restocked = reqIt.condition === 'resaleable';
        prepared.push({ orig, qty: reqIt.quantityUnits, condition: reqIt.condition, lineRefund, restocked });
      }

      const countRes = await tx.select({ cnt: sql<number>`count(*)::int` }).from(salesReturns);
      const returnNumber = nextInvoiceCode('SRT', (countRes[0]?.cnt ?? 0) + 1);

      const [sr] = await tx
        .insert(salesReturns)
        .values({
          returnNumber,
          saleId: sale.id,
          customerId: sale.customerId,
          returnDate: today,
          totalRefund: String(totalRefund),
          refundMethod: d.refundMethod,
          reason: d.reason,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      for (const p of prepared) {
        await tx.insert(salesReturnItems).values({
          salesReturnId: sr.id,
          saleItemId: p.orig.id,
          medicineId: p.orig.medicineId,
          batchId: p.orig.batchId,
          quantityUnits: p.qty,
          unitCostPrice: p.orig.unitCostPrice,
          unitRefundPrice: String(roundMoney(p.lineRefund / p.qty)),
          lineRefund: String(p.lineRefund),
          condition: p.condition,
          restocked: p.restocked,
        });

        // Only increase inventory when verified resaleable
        if (p.restocked) {
          const [b] = await tx.select().from(medicineBatches).where(eq(medicineBatches.id, p.orig.batchId)).limit(1);
          if (b && !isBatchExpired(b.expiryDate, today)) {
            const newQty = b.quantityUnits + p.qty;
            await tx.update(medicineBatches).set({ quantityUnits: newQty }).where(eq(medicineBatches.id, b.id));
            await tx.insert(stockMovements).values({
              medicineId: p.orig.medicineId,
              batchId: b.id,
              movementType: 'sale_return',
              quantityChange: p.qty,
              balanceAfter: newQty,
              referenceNumber: returnNumber,
              reason: `Resaleable return: ${d.reason}`,
              createdByUserId: req.appUser?.id ?? null,
            });
          }
        }
      }

      if (d.refundMethod === 'Credit' && sale.customerId) {
        await tx.insert(customerLedger).values({
          customerId: sale.customerId,
          entryDate: today,
          entryType: 'sales_return',
          referenceNumber: returnNumber,
          description: `Sales return credit (${sale.invoiceNumber})`,
          debit: '0',
          credit: String(totalRefund),
          paymentMethod: 'Credit',
          createdByUserId: req.appUser?.id ?? null,
        });
      } else {
        await tx.insert(cashTransactions).values({
          txnDate: today,
          txnType: 'refund_out',
          direction: 'out',
          amount: String(totalRefund),
          paymentMethod: d.refundMethod,
          description: `Refund ${returnNumber} for ${sale.invoiceNumber}`,
          referenceNumber: returnNumber,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      return sr;
    });

    await logActivity(req, 'sales_return', 'sales_return', retRow.id, `Processed return ${retRow.returnNumber}: Rs. ${retRow.totalRefund}`);
    res.status(201).json({ salesReturn: retRow });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) { res.status(status).json({ error: (err as Error).message }); return; }
    handleDbError(res, err, 'Failed to process sales return');
  }
});

// --- Purchase Returns ---
txRouter.get('/purchase-returns', async (_req, res) => {
  try {
    const [prRows, prItems, supRows, medRows, batchRows] = await Promise.all([
      db.select().from(purchaseReturns).orderBy(desc(purchaseReturns.id)),
      db.select().from(purchaseReturnItems),
      db.select().from(suppliers),
      db.select({ id: medicines.id, name: medicines.name }).from(medicines),
      db.select({ id: medicineBatches.id, batchNumber: medicineBatches.batchNumber }).from(medicineBatches),
    ]);
    const supMap = new Map(supRows.map((s) => [s.id, s.companyName]));
    const medMap = new Map(medRows.map((m) => [m.id, m.name]));
    const batchMap = new Map(batchRows.map((b) => [b.id, b.batchNumber]));
    res.json({
      returns: prRows.map((r) => ({
        ...r,
        supplierName: supMap.get(r.supplierId) ?? 'Supplier',
        items: prItems
          .filter((ri) => ri.purchaseReturnId === r.id)
          .map((ri) => ({
            ...ri,
            medicineName: medMap.get(ri.medicineId) ?? 'Medicine',
            batchNumber: batchMap.get(ri.batchId) ?? '-',
          })),
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load purchase returns');
  }
});

txRouter.post('/purchase-returns', requireRole('admin', 'inventory_manager', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      supplierId: z.number().int().positive(),
      purchaseId: z.number().int().positive().nullable().optional(),
      reason: z.string().trim().min(2).max(300),
      items: z
        .array(
          z.object({
            batchId: z.number().int().positive(),
            quantityUnits: z.number().int().positive(),
            unitCostPrice: z.number().positive(),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid purchase return data' }); return; }
    const d = parsed.data;
    const today = getTodayKarachi();

    const pr = await db.transaction(async (tx) => {
      const [sup] = await tx.select().from(suppliers).where(eq(suppliers.id, d.supplierId)).limit(1);
      if (!sup) throw Object.assign(new Error('Supplier not found'), { statusCode: 404 });

      let totalAmount = 0;
      const prepared: Array<{ batchId: number; medicineId: number; batchNumber: string; qty: number; currentQty: number; unitCost: number; lineTotal: number }> = [];
      for (const it of d.items) {
        const [b] = await tx.select().from(medicineBatches).where(eq(medicineBatches.id, it.batchId)).limit(1);
        if (!b) throw Object.assign(new Error('Batch not found'), { statusCode: 404 });
        if (b.quantityUnits < it.quantityUnits) {
          throw Object.assign(new Error(`Insufficient stock in batch ${b.batchNumber} (${b.quantityUnits} available)`), { statusCode: 400 });
        }
        const lineTotal = roundMoney(it.quantityUnits * it.unitCostPrice);
        totalAmount = roundMoney(totalAmount + lineTotal);
        prepared.push({
          batchId: b.id,
          medicineId: b.medicineId,
          batchNumber: b.batchNumber,
          qty: it.quantityUnits,
          currentQty: b.quantityUnits,
          unitCost: it.unitCostPrice,
          lineTotal,
        });
      }

      const countRes = await tx.select({ cnt: sql<number>`count(*)::int` }).from(purchaseReturns);
      const returnNumber = nextInvoiceCode('PRT', (countRes[0]?.cnt ?? 0) + 1);

      const [created] = await tx
        .insert(purchaseReturns)
        .values({
          returnNumber,
          purchaseId: d.purchaseId ?? null,
          supplierId: d.supplierId,
          returnDate: today,
          totalAmount: String(totalAmount),
          reason: d.reason,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      for (const p of prepared) {
        await tx.insert(purchaseReturnItems).values({
          purchaseReturnId: created.id,
          medicineId: p.medicineId,
          batchId: p.batchId,
          quantityUnits: p.qty,
          unitCostPrice: String(p.unitCost),
          lineTotal: String(p.lineTotal),
        });
        const newQty = p.currentQty - p.qty;
        await tx.update(medicineBatches).set({ quantityUnits: newQty }).where(eq(medicineBatches.id, p.batchId));
        await tx.insert(stockMovements).values({
          medicineId: p.medicineId,
          batchId: p.batchId,
          movementType: 'purchase_return',
          quantityChange: -p.qty,
          balanceAfter: newQty,
          referenceNumber: returnNumber,
          reason: `Returned to ${sup.companyName}: ${d.reason}`,
          createdByUserId: req.appUser?.id ?? null,
        });
      }

      // Debit supplier ledger (reduces payable balance)
      await tx.insert(supplierLedger).values({
        supplierId: d.supplierId,
        entryDate: today,
        entryType: 'purchase_return',
        referenceType: 'purchase_return',
        referenceId: created.id,
        referenceNumber: returnNumber,
        description: `Purchase return ${returnNumber}: ${d.reason}`,
        debit: String(totalAmount),
        credit: '0',
        paymentMethod: 'Ledger Adjustment',
        createdByUserId: req.appUser?.id ?? null,
      });

      return created;
    });

    await logActivity(req, 'purchase_return', 'purchase_return', pr.id, `Purchase return ${pr.returnNumber}: Rs. ${pr.totalAmount}`);
    res.status(201).json({ purchaseReturn: pr });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) { res.status(status).json({ error: (err as Error).message }); return; }
    handleDbError(res, err, 'Failed to process purchase return');
  }
});

// --- Stock Adjustment / Damaged / Expired Write-off ---
txRouter.post('/inventory/adjust', requireRole('admin', 'inventory_manager', 'pharmacist'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      batchId: z.number().int().positive(),
      adjustmentType: z.enum(['adjustment_in', 'adjustment_out', 'damaged', 'expired']),
      quantityUnits: z.number().int().positive(),
      reason: z.string().trim().min(2).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid stock adjustment data' }); return; }
    const d = parsed.data;

    const updated = await db.transaction(async (tx) => {
      const [b] = await tx.select().from(medicineBatches).where(eq(medicineBatches.id, d.batchId)).limit(1);
      if (!b) throw Object.assign(new Error('Batch not found'), { statusCode: 404 });
      const delta = d.adjustmentType === 'adjustment_in' ? d.quantityUnits : -d.quantityUnits;
      const newQty = b.quantityUnits + delta;
      if (newQty < 0) throw Object.assign(new Error(`Cannot reduce below 0. Available: ${b.quantityUnits}`), { statusCode: 400 });

      const [resBatch] = await tx.update(medicineBatches).set({ quantityUnits: newQty }).where(eq(medicineBatches.id, b.id)).returning();
      await tx.insert(stockMovements).values({
        medicineId: b.medicineId,
        batchId: b.id,
        movementType: d.adjustmentType,
        quantityChange: delta,
        balanceAfter: newQty,
        referenceNumber: `ADJ-${Date.now().toString().slice(-6)}`,
        reason: d.reason,
        createdByUserId: req.appUser?.id ?? null,
      });
      return resBatch;
    });

    await logActivity(req, 'stock_adjustment', 'batch', d.batchId, `${d.adjustmentType} (${d.quantityUnits} units): ${d.reason}`);
    res.json({ batch: updated });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status) { res.status(status).json({ error: (err as Error).message }); return; }
    handleDbError(res, err, 'Failed to adjust stock');
  }
});

// --- Expenses ---
txRouter.get('/expenses', async (_req, res) => {
  try {
    const rows = await db.select().from(expenses).orderBy(desc(expenses.expenseDate), desc(expenses.id));
    res.json({ expenses: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch expenses');
  }
});

txRouter.post('/expenses', requireRole('admin', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      category: z.enum(['rent', 'electricity', 'salary', 'transport', 'utilities', 'maintenance', 'other']),
      description: z.string().trim().min(2).max(250),
      amount: z.number().positive(),
      paymentMethod: z.string().trim().max(40).default('Cash'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid expense details' }); return; }
    const d = parsed.data;
    const expenseDate = d.expenseDate ?? getTodayKarachi();

    const created = await db.transaction(async (tx) => {
      const refNum = `EXP-${Date.now().toString().slice(-5)}`;
      const [exp] = await tx
        .insert(expenses)
        .values({
          expenseDate,
          category: d.category,
          description: d.description,
          amount: String(d.amount),
          paymentMethod: d.paymentMethod,
          referenceNumber: refNum,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      await tx.insert(cashTransactions).values({
        txnDate: expenseDate,
        txnType: 'expense_out',
        direction: 'out',
        amount: String(d.amount),
        paymentMethod: d.paymentMethod,
        description: `Expense (${d.category}): ${d.description}`,
        referenceNumber: refNum,
        createdByUserId: req.appUser?.id ?? null,
      });
      return exp;
    });

    await logActivity(req, 'create', 'expense', created.id, `Recorded expense Rs. ${d.amount} (${d.category})`);
    res.status(201).json({ expense: created });
  } catch (err) {
    handleDbError(res, err, 'Failed to record expense');
  }
});

// --- Cash Book / Bank Deposit / Withdrawal ---
txRouter.get('/cash', async (req, res) => {
  try {
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    const rows = await db.select().from(cashTransactions).orderBy(asc(cashTransactions.txnDate), asc(cashTransactions.id));
    let running = 0;
    const withBal = rows.map((r) => {
      running = roundMoney(running + (r.direction === 'in' ? Number(r.amount) : -Number(r.amount)));
      return { ...r, runningBalance: running };
    });
    const filtered = withBal.filter((r) => {
      if (from && r.txnDate < from) return false;
      if (to && r.txnDate > to) return false;
      return true;
    });
    const totalIn = roundMoney(filtered.filter((r) => r.direction === 'in').reduce((s, r) => s + Number(r.amount), 0));
    const totalOut = roundMoney(filtered.filter((r) => r.direction === 'out').reduce((s, r) => s + Number(r.amount), 0));
    res.json({ transactions: [...filtered].reverse(), closingBalance: running, totalIn, totalOut });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch cash book');
  }
});

txRouter.post('/cash', requireRole('admin', 'accountant'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      txnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      txnType: z.enum(['opening', 'bank_deposit', 'bank_withdrawal', 'adjustment']),
      direction: z.enum(['in', 'out']),
      amount: z.number().positive(),
      paymentMethod: z.string().trim().max(40).default('Cash'),
      description: z.string().trim().min(2).max(250),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid cash entry' }); return; }
    const d = parsed.data;
    const [row] = await db
      .insert(cashTransactions)
      .values({
        txnDate: d.txnDate ?? getTodayKarachi(),
        txnType: d.txnType,
        direction: d.direction,
        amount: String(d.amount),
        paymentMethod: d.paymentMethod,
        description: d.description,
        referenceNumber: `CSH-${Date.now().toString().slice(-5)}`,
        createdByUserId: req.appUser?.id ?? null,
      })
      .returning();
    await logActivity(req, 'cash_entry', 'cash', row.id, `${d.txnType} ${d.direction} Rs. ${d.amount}`);
    res.status(201).json({ transaction: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to record cash entry');
  }
});

// --- Comprehensive Reports & Analytics ---
txRouter.get('/reports', async (req, res) => {
  try {
    const today = getTodayKarachi();
    const from = String(req.query.from ?? `${today.slice(0, 7)}-01`);
    const to = String(req.query.to ?? today);

    const [
      saleRows,
      saleItemRows,
      retRows,
      retItemRows,
      purchRows,
      expRows,
      medRows,
      catRows,
      supRows,
      supLedgerRows,
      batchRows,
    ] = await Promise.all([
      db.select().from(sales),
      db.select().from(saleItems),
      db.select().from(salesReturns),
      db.select().from(salesReturnItems),
      db.select().from(purchases),
      db.select().from(expenses),
      db.select().from(medicines),
      db.select().from(categories),
      db.select().from(suppliers),
      db.select().from(supplierLedger).orderBy(asc(supplierLedger.entryDate), asc(supplierLedger.id)),
      db.select().from(medicineBatches),
    ]);

    const medMap = new Map(medRows.map((m) => [m.id, m]));
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));
    const supMap = new Map(supRows.map((s) => [s.id, s.companyName]));

    const rangeSales = saleRows.filter((s) => s.status === 'completed' && s.saleDate >= from && s.saleDate <= to);
    const rangeSaleIds = new Set(rangeSales.map((s) => s.id));
    const rangeSaleItems = saleItemRows.filter((si) => rangeSaleIds.has(si.saleId));

    const rangeReturns = retRows.filter((r) => r.returnDate >= from && r.returnDate <= to);
    const rangeRetIds = new Set(rangeReturns.map((r) => r.id));
    const rangeRetItems = retItemRows.filter((ri) => rangeRetIds.has(ri.salesReturnId));

    const rangePurchases = purchRows.filter((p) => p.status === 'confirmed' && p.purchaseDate >= from && p.purchaseDate <= to);
    const rangeExpenses = expRows.filter((e) => e.expenseDate >= from && e.expenseDate <= to);

    const profit = computeProfitSummary(
      rangeSaleItems.map((si) => ({
        quantityUnits: si.quantityUnits,
        unitCostPrice: Number(si.unitCostPrice),
        unitSalePrice: Number(si.unitSalePrice),
        discountAmount: Number(si.discountAmount),
      })),
      rangeSales.reduce((s, r) => s + Number(r.discountAmount), 0),
      rangeRetItems.map((ri) => ({
        quantityUnits: ri.quantityUnits,
        unitCostPrice: Number(ri.unitCostPrice),
        lineRefund: Number(ri.lineRefund),
        restocked: ri.restocked,
      })),
      rangeExpenses.reduce((s, e) => s + Number(e.amount), 0),
    );

    // Medicine-wise sales & best sellers
    const medStats = new Map<number, { name: string; category: string; qtySold: number; revenue: number; cost: number }>();
    for (const si of rangeSaleItems) {
      const m = medMap.get(si.medicineId);
      const curr = medStats.get(si.medicineId) ?? {
        name: si.medicineName,
        category: m?.categoryId ? catMap.get(m.categoryId) ?? 'Other' : 'Other',
        qtySold: 0,
        revenue: 0,
        cost: 0,
      };
      curr.qtySold += si.quantityUnits;
      curr.revenue = roundMoney(curr.revenue + Number(si.lineTotal));
      curr.cost = roundMoney(curr.cost + si.quantityUnits * Number(si.unitCostPrice));
      medStats.set(si.medicineId, curr);
    }
    const medicineWise = Array.from(medStats.entries())
      .map(([id, st]) => ({ id, ...st, profit: roundMoney(st.revenue - st.cost) }))
      .sort((a, b) => b.revenue - a.revenue);

    // Category-wise sales
    const catTotals = new Map<string, { category: string; revenue: number; qty: number }>();
    for (const m of medicineWise) {
      const curr = catTotals.get(m.category) ?? { category: m.category, revenue: 0, qty: 0 };
      curr.revenue = roundMoney(curr.revenue + m.revenue);
      curr.qty += m.qtySold;
      catTotals.set(m.category, curr);
    }

    // Company-wise purchases & balances
    const companyBalances = supRows.map((s) => {
      const led = supLedgerRows.filter((e) => e.supplierId === s.id);
      const bal = computeSupplierBalance(led).outstandingBalance;
      const periodPurchases = roundMoney(
        rangePurchases.filter((p) => p.supplierId === s.id).reduce((sum, p) => sum + Number(p.totalAmount), 0),
      );
      return { id: s.id, companyName: s.companyName, periodPurchases, outstandingBalance: bal };
    });

    // Salesperson performance
    const staffPerf = new Map<string, { cashier: string; invoices: number; revenue: number }>();
    for (const s of rangeSales) {
      const curr = staffPerf.get(s.cashierName) ?? { cashier: s.cashierName, invoices: 0, revenue: 0 };
      curr.invoices += 1;
      curr.revenue = roundMoney(curr.revenue + Number(s.totalAmount));
      staffPerf.set(s.cashierName, curr);
    }

    // Slow-moving medicines (in stock but zero or low sales in period)
    const stockMap = new Map<number, number>();
    for (const b of batchRows) {
      if (!isBatchExpired(b.expiryDate, today)) {
        stockMap.set(b.medicineId, (stockMap.get(b.medicineId) ?? 0) + b.quantityUnits);
      }
    }
    const slowMoving = medRows
      .filter((m) => (stockMap.get(m.id) ?? 0) > 0 && (medStats.get(m.id)?.qtySold ?? 0) <= 2)
      .map((m) => ({
        id: m.id,
        name: m.name,
        genericName: m.genericName,
        stock: stockMap.get(m.id) ?? 0,
        qtySold: medStats.get(m.id)?.qtySold ?? 0,
      }));

    res.json({
      from,
      to,
      invoiceCount: rangeSales.length,
      purchaseCount: rangePurchases.length,
      totalPurchases: roundMoney(rangePurchases.reduce((s, p) => s + Number(p.totalAmount), 0)),
      profit,
      medicineWise,
      categoryWise: Array.from(catTotals.values()).sort((a, b) => b.revenue - a.revenue),
      companyBalances,
      staffPerformance: Array.from(staffPerf.values()).sort((a, b) => b.revenue - a.revenue),
      slowMoving,
      purchaseHistory: rangePurchases.map((p) => ({
        id: p.id,
        invoiceNumber: p.invoiceNumber,
        purchaseDate: p.purchaseDate,
        supplierName: supMap.get(p.supplierId) ?? 'Supplier',
        totalAmount: Number(p.totalAmount),
        paidAmount: Number(p.paidAmount),
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to generate report');
  }
});

// --- Users & Activity Audit Logs ---
txRouter.get('/users', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.id));
    res.json({
      users: rows.map((u) => ({
        ...u,
        permissions: ROLE_PERMISSIONS[u.role as keyof typeof ROLE_PERMISSIONS] ?? [],
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load users');
  }
});

txRouter.put('/users/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid user ID' }); return; }
    const schema = z.object({
      role: z.enum(['admin', 'pharmacist', 'cashier', 'inventory_manager', 'accountant']).optional(),
      isActive: z.boolean().optional(),
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid user update' }); return; }
    const [updated] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!updated) { res.status(404).json({ error: 'User not found' }); return; }
    await logActivity(req, 'user_updated', 'user', id, `Updated ${updated.email}: role=${updated.role}, active=${updated.isActive}`);
    res.json({ user: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update user');
  }
});

txRouter.get('/activity-logs', requireRole('admin', 'accountant'), async (_req, res) => {
  try {
    const rows = await db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt)).limit(150);
    res.json({ logs: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to fetch activity logs');
  }
});

// --- Settings ---
txRouter.get('/settings', async (_req, res) => {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
    res.json({ settings: row ?? null });
  } catch (err) {
    handleDbError(res, err, 'Failed to load settings');
  }
});

txRouter.put('/settings', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      storeName: z.string().trim().min(2).max(160),
      location: z.string().trim().min(2).max(200),
      phone: z.string().trim().max(40),
      email: z.string().trim().max(120),
      licenseNumber: z.string().trim().max(80),
      ntn: z.string().trim().max(60),
      defaultTaxPercent: z.number().min(0).max(100),
      expiryAlertDays: z.string().trim().max(60),
      receiptFooter: z.string().trim().max(300),
      requireRxConfirmation: z.boolean(),
      allowCreditSales: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid settings data' }); return; }
    const d = parsed.data;
    const [updated] = await db
      .insert(settings)
      .values({
        id: 1,
        ...d,
        defaultTaxPercent: String(d.defaultTaxPercent),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: {
          ...d,
          defaultTaxPercent: String(d.defaultTaxPercent),
          updatedAt: new Date(),
        },
      })
      .returning();
    await logActivity(req, 'settings_updated', 'settings', 1, 'Updated store configuration');
    res.json({ settings: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to save settings');
  }
});

// --- Backups (Manual snapshot, downloadable SQL/JSON, backup history) ---
async function collectSnapshot() {
  const [
    catRows, mfgRows, supRows, custRows, medRows, batchRows,
    purchRows, pItemRows, supLedRows, saleRows, sItemRows,
    custLedRows, sRetRows, srItemRows, pRetRows, prItemRows,
    moveRows, expRows, cashRows, setRows,
  ] = await Promise.all([
    db.select().from(categories),
    db.select().from(manufacturers),
    db.select().from(suppliers),
    db.select().from(customers),
    db.select().from(medicines),
    db.select().from(medicineBatches),
    db.select().from(purchases),
    db.select().from(purchaseItems),
    db.select().from(supplierLedger),
    db.select().from(sales),
    db.select().from(saleItems),
    db.select().from(customerLedger),
    db.select().from(salesReturns),
    db.select().from(salesReturnItems),
    db.select().from(purchaseReturns),
    db.select().from(purchaseReturnItems),
    db.select().from(stockMovements),
    db.select().from(expenses),
    db.select().from(cashTransactions),
    db.select().from(settings),
  ]);

  const tables: Record<string, Record<string, unknown>[]> = {
    settings: setRows,
    categories: catRows,
    manufacturers: mfgRows,
    suppliers: supRows,
    customers: custRows,
    medicines: medRows,
    medicine_batches: batchRows,
    purchases: purchRows,
    purchase_items: pItemRows,
    supplier_ledger: supLedRows,
    sales: saleRows,
    sale_items: sItemRows,
    customer_ledger: custLedRows,
    sales_returns: sRetRows,
    sales_return_items: srItemRows,
    purchase_returns: pRetRows,
    purchase_return_items: prItemRows,
    stock_movements: moveRows,
    expenses: expRows,
    cash_transactions: cashRows,
  };
  const rowCount = Object.values(tables).reduce((s, arr) => s + arr.length, 0);
  return { tables, rowCount };
}

txRouter.get('/backups', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: backups.id,
        backupName: backups.backupName,
        rowCount: backups.rowCount,
        sizeBytes: backups.sizeBytes,
        createdAt: backups.createdAt,
      })
      .from(backups)
      .orderBy(desc(backups.createdAt));
    res.json({ backups: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to list backups');
  }
});

txRouter.post('/backups', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { tables, rowCount } = await collectSnapshot();
    const jsonStr = JSON.stringify(tables);
    const name = `ahmad_medical_backup_${getTodayKarachi()}_${new Date().toISOString().slice(11, 16).replace(':', '')}`;
    const [created] = await db
      .insert(backups)
      .values({
        backupName: name,
        rowCount,
        sizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
        snapshotJson: jsonStr,
        createdByUserId: req.appUser?.id ?? null,
      })
      .returning({
        id: backups.id,
        backupName: backups.backupName,
        rowCount: backups.rowCount,
        sizeBytes: backups.sizeBytes,
        createdAt: backups.createdAt,
      });
    await logActivity(req, 'backup_created', 'backup', created.id, `Created backup ${name} (${rowCount} rows)`);
    res.status(201).json({ backup: created });
  } catch (err) {
    handleDbError(res, err, 'Failed to create backup');
  }
});

txRouter.get('/backups/:id/download', requireRole('admin'), async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid backup ID' }); return; }
    const format = String(req.query.format ?? 'sql');
    const [row] = await db.select().from(backups).where(eq(backups.id, id)).limit(1);
    if (!row) { res.status(404).json({ error: 'Backup not found' }); return; }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${row.backupName}.json"`);
      res.send(row.snapshotJson);
      return;
    }

    const parsedTables = JSON.parse(row.snapshotJson) as Record<string, Record<string, unknown>[]>;
    const sqlText = generateSqlDump(parsedTables);
    res.setHeader('Content-Type', 'application/sql');
    res.setHeader('Content-Disposition', `attachment; filename="${row.backupName}.sql"`);
    res.send(sqlText);
  } catch (err) {
    handleDbError(res, err, 'Failed to download backup');
  }
});
