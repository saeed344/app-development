// Pure business logic for Ahmad Medical Store Management System (Nawagai, Pakistan)
// Zero DOM or DB dependencies so every rule is fast and unit-testable.

export interface BatchCandidate {
  id: number;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  purchasePrice: number;
  retailPrice: number;
  quantityUnits: number;
}

export interface FefoAllocation {
  batchId: number;
  batchNumber: string;
  expiryDate: string;
  quantityUnits: number;
  unitCostPrice: number;
  unitSalePrice: number;
}

export interface FefoResult {
  allocations: FefoAllocation[];
  totalAllocated: number;
  shortage: number;
  skippedExpiredCount: number;
}

/**
 * Current date string in Asia/Karachi timezone (YYYY-MM-DD).
 */
export function getTodayKarachi(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Formats ISO date (YYYY-MM-DD) to Pakistani standard DD-MM-YYYY.
 */
export function formatDatePK(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return isoDate;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Formats numeric amount as Pakistani Rupees (Rs. 150,000 or Rs. 1,250.50).
 */
export function formatPKR(value: number | string | null | undefined, showDecimals = false): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  const hasFraction = Math.abs(num - Math.round(num)) > 0.004;
  const formatted = new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: showDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: showDecimals || hasFraction ? 2 : 0,
  }).format(num);
  return `Rs. ${formatted}`;
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Computes day difference between expiryDate and todayIso (expiryDate - todayIso).
 */
export function daysUntilExpiry(expiryDate: string, todayIso: string = getTodayKarachi()): number {
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.floor((exp - today) / 86_400_000);
}

export type ExpiryStatus =
  | 'expired'
  | 'expiring_30'
  | 'expiring_60'
  | 'expiring_90'
  | 'expiring_180'
  | 'valid';

/**
 * Classifies batch expiry against configurable alert thresholds (default 180,90,60,30).
 */
export function classifyExpiryStatus(
  expiryDate: string,
  todayIso: string = getTodayKarachi(),
  thresholds: number[] = [180, 90, 60, 30],
): ExpiryStatus {
  const days = daysUntilExpiry(expiryDate, todayIso);
  if (days <= 0) return 'expired';
  const sorted = [...thresholds].filter((t) => t > 0).sort((a, b) => a - b);
  const t30 = sorted[0] ?? 30;
  const t60 = sorted[1] ?? 60;
  const t90 = sorted[2] ?? 90;
  const t180 = sorted[3] ?? 180;
  if (days <= t30) return 'expiring_30';
  if (days <= t60) return 'expiring_60';
  if (days <= t90) return 'expiring_90';
  if (days <= t180) return 'expiring_180';
  return 'valid';
}

export function isBatchExpired(expiryDate: string, todayIso: string = getTodayKarachi()): boolean {
  return daysUntilExpiry(expiryDate, todayIso) <= 0;
}

/**
 * Parses comma-separated threshold config like "180,90,60,30".
 */
export function parseExpiryThresholds(raw: string | null | undefined): number[] {
  if (!raw) return [180, 90, 60, 30];
  const nums = raw
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  return nums.length > 0 ? nums.sort((a, b) => b - a) : [180, 90, 60, 30];
}

/**
 * FEFO (First Expiry, First Out) batch selector.
 * Strictly blocks expired batches (expiryDate <= todayIso) and empty batches.
 */
export function selectFefoBatches(
  batches: BatchCandidate[],
  requestedQty: number,
  todayIso: string = getTodayKarachi(),
): FefoResult {
  if (requestedQty <= 0) {
    return { allocations: [], totalAllocated: 0, shortage: 0, skippedExpiredCount: 0 };
  }

  let skippedExpiredCount = 0;
  const validBatches = batches
    .filter((b) => {
      if (b.quantityUnits <= 0) return false;
      if (isBatchExpired(b.expiryDate, todayIso)) {
        skippedExpiredCount += 1;
        return false;
      }
      return true;
    })
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id - b.id);

  const allocations: FefoAllocation[] = [];
  let remaining = requestedQty;

  for (const batch of validBatches) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantityUnits, remaining);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      quantityUnits: take,
      unitCostPrice: Number(batch.purchasePrice),
      unitSalePrice: Number(batch.retailPrice),
    });
    remaining -= take;
  }

  return {
    allocations,
    totalAllocated: requestedQty - remaining,
    shortage: remaining,
    skippedExpiredCount,
  };
}

export interface LedgerEntryInput {
  id: number;
  debit: number | string;
  credit: number | string;
}

export interface LedgerRowWithBalance<T extends LedgerEntryInput> {
  entry: T;
  runningBalance: number;
}

/**
 * Computes immutable supplier payable balance: SUM(credit) - SUM(debit).
 * Credit increases payable (opening balance, purchase, credit adjustment).
 * Debit decreases payable (payment, advance, purchase return, debit adjustment).
 */
export function computeSupplierBalance<T extends LedgerEntryInput>(entries: T[]): {
  totalCredit: number;
  totalDebit: number;
  outstandingBalance: number;
  rows: LedgerRowWithBalance<T>[];
} {
  let running = 0;
  let totalCredit = 0;
  let totalDebit = 0;

  const rows: LedgerRowWithBalance<T>[] = entries.map((entry) => {
    const debit = roundMoney(Number(entry.debit) || 0);
    const credit = roundMoney(Number(entry.credit) || 0);
    totalCredit = roundMoney(totalCredit + credit);
    totalDebit = roundMoney(totalDebit + debit);
    running = roundMoney(running + credit - debit);
    return { entry, runningBalance: running };
  });

  return {
    totalCredit,
    totalDebit,
    outstandingBalance: running,
    rows,
  };
}

/**
 * Computes customer receivable balance: SUM(debit) - SUM(credit).
 * Debit increases receivable (credit sale). Credit reduces receivable (payment, return).
 */
export function computeCustomerBalance<T extends LedgerEntryInput>(entries: T[]): {
  totalDebit: number;
  totalCredit: number;
  receivableBalance: number;
  rows: LedgerRowWithBalance<T>[];
} {
  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: LedgerRowWithBalance<T>[] = entries.map((entry) => {
    const debit = roundMoney(Number(entry.debit) || 0);
    const credit = roundMoney(Number(entry.credit) || 0);
    totalDebit = roundMoney(totalDebit + debit);
    totalCredit = roundMoney(totalCredit + credit);
    running = roundMoney(running + debit - credit);
    return { entry, runningBalance: running };
  });

  return {
    totalDebit,
    totalCredit,
    receivableBalance: running,
    rows,
  };
}

export interface SaleLineInput {
  quantityUnits: number;
  unitSalePrice: number;
  discountAmount?: number;
}

export interface SaleTotals {
  subtotal: number;
  itemDiscountTotal: number;
  overallDiscount: number;
  totalDiscount: number;
  taxAmount: number;
  grandTotal: number;
  paidApplied: number;
  changeReturned: number;
  dueAmount: number;
}

export function computeSaleTotals(
  items: SaleLineInput[],
  overallDiscount = 0,
  taxPercent = 0,
  amountReceived = 0,
  allowCredit = false,
): SaleTotals {
  let subtotal = 0;
  let itemDiscountTotal = 0;

  for (const item of items) {
    const lineGross = Math.max(0, item.quantityUnits) * Math.max(0, item.unitSalePrice);
    const lineDisc = Math.min(lineGross, Math.max(0, item.discountAmount ?? 0));
    subtotal = roundMoney(subtotal + lineGross);
    itemDiscountTotal = roundMoney(itemDiscountTotal + lineDisc);
  }

  const afterItemDisc = Math.max(0, roundMoney(subtotal - itemDiscountTotal));
  const clampedOverallDisc = Math.min(afterItemDisc, Math.max(0, overallDiscount));
  const taxableBase = Math.max(0, roundMoney(afterItemDisc - clampedOverallDisc));
  const taxAmount = roundMoney(taxableBase * (Math.max(0, taxPercent) / 100));
  const grandTotal = roundMoney(taxableBase + taxAmount);

  const received = Math.max(0, amountReceived);
  if (received >= grandTotal) {
    return {
      subtotal,
      itemDiscountTotal,
      overallDiscount: roundMoney(clampedOverallDisc),
      totalDiscount: roundMoney(itemDiscountTotal + clampedOverallDisc),
      taxAmount,
      grandTotal,
      paidApplied: grandTotal,
      changeReturned: roundMoney(received - grandTotal),
      dueAmount: 0,
    };
  }

  return {
    subtotal,
    itemDiscountTotal,
    overallDiscount: roundMoney(clampedOverallDisc),
    totalDiscount: roundMoney(itemDiscountTotal + clampedOverallDisc),
    taxAmount,
    grandTotal,
    paidApplied: roundMoney(received),
    changeReturned: 0,
    dueAmount: allowCredit ? roundMoney(grandTotal - received) : roundMoney(grandTotal - received),
  };
}

export interface PurchaseLineInput {
  quantityPacks: number;
  purchasePricePerPack: number;
  discountAmount?: number;
  taxAmount?: number;
}

export function computePurchaseTotals(
  items: PurchaseLineInput[],
  overallDiscount = 0,
  overallTax = 0,
  paidAmount = 0,
) {
  let subtotal = 0;
  let lineDiscounts = 0;
  let lineTaxes = 0;

  for (const item of items) {
    const gross = Math.max(0, item.quantityPacks) * Math.max(0, item.purchasePricePerPack);
    subtotal = roundMoney(subtotal + gross);
    lineDiscounts = roundMoney(lineDiscounts + Math.max(0, item.discountAmount ?? 0));
    lineTaxes = roundMoney(lineTaxes + Math.max(0, item.taxAmount ?? 0));
  }

  const discountTotal = roundMoney(lineDiscounts + Math.max(0, overallDiscount));
  const taxTotal = roundMoney(lineTaxes + Math.max(0, overallTax));
  const totalAmount = Math.max(0, roundMoney(subtotal - discountTotal + taxTotal));
  const paid = Math.max(0, roundMoney(paidAmount));
  const remainingPayable = Math.max(0, roundMoney(totalAmount - paid));
  const advanceOverpayment = Math.max(0, roundMoney(paid - totalAmount));

  return {
    subtotal,
    discountTotal,
    taxTotal,
    totalAmount,
    paidAmount: paid,
    remainingPayable,
    advanceOverpayment,
  };
}

export interface ProfitSaleItem {
  quantityUnits: number;
  unitCostPrice: number;
  unitSalePrice: number;
  discountAmount?: number;
}

export interface ProfitReturnItem {
  quantityUnits: number;
  unitCostPrice: number;
  lineRefund: number;
  restocked: boolean;
}

/**
 * Computes accurate batch-cost-based gross & net profit.
 * Revenue = net sales (after item & invoice discounts) minus sales returns.
 * COGS = sold batch cost minus restocked returned batch cost.
 */
export function computeProfitSummary(
  soldItems: ProfitSaleItem[],
  invoiceDiscounts: number,
  returnItems: ProfitReturnItem[],
  expensesTotal: number,
) {
  let grossSales = 0;
  let itemDiscounts = 0;
  let cogs = 0;

  for (const item of soldItems) {
    const qty = Math.max(0, item.quantityUnits);
    grossSales = roundMoney(grossSales + qty * item.unitSalePrice);
    itemDiscounts = roundMoney(itemDiscounts + (item.discountAmount ?? 0));
    cogs = roundMoney(cogs + qty * item.unitCostPrice);
  }

  let returnsRefund = 0;
  let restockedCost = 0;
  for (const ret of returnItems) {
    returnsRefund = roundMoney(returnsRefund + ret.lineRefund);
    if (ret.restocked) {
      restockedCost = roundMoney(restockedCost + ret.quantityUnits * ret.unitCostPrice);
    }
  }

  const netRevenue = roundMoney(grossSales - itemDiscounts - invoiceDiscounts - returnsRefund);
  const netCogs = roundMoney(cogs - restockedCost);
  const grossProfit = roundMoney(netRevenue - netCogs);
  const netProfit = roundMoney(grossProfit - expensesTotal);

  return {
    grossSales,
    totalDiscounts: roundMoney(itemDiscounts + invoiceDiscounts),
    returnsRefund,
    netRevenue,
    netCogs,
    grossProfit,
    expensesTotal: roundMoney(expensesTotal),
    netProfit,
  };
}

/**
 * Validates and builds safe SQL literal escaping for downloadable SQL backups.
 */
export function escapeSqlValue(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (value instanceof Date) return `'${value.toISOString()}'`;
  const str = String(value).replace(/'/g, "''").replace(/\\/g, '\\\\');
  return `'${str}'`;
}

export function generateSqlDump(tables: Record<string, Record<string, unknown>[]>): string {
  const lines: string[] = [
    '-- Ahmad Medical Store Management System (Nawagai, Pakistan)',
    `-- Backup generated at: ${new Date().toISOString()}`,
    '-- Format: PostgreSQL compatible INSERT statements',
    'BEGIN;',
    '',
  ];

  for (const [tableName, rows] of Object.entries(tables)) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(tableName)) continue;
    lines.push(`-- Table: ${tableName} (${rows.length} rows)`);
    for (const row of rows) {
      const cols = Object.keys(row).filter((c) => /^[a-z_][a-z0-9_]*$/i.test(c));
      if (cols.length === 0) continue;
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const valList = cols.map((c) => escapeSqlValue(row[c])).join(', ');
      lines.push(`INSERT INTO "${tableName}" (${colList}) VALUES (${valList});`);
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  return lines.join('\n');
}

/**
 * Converts rows to safe RFC-4180 CSV with spreadsheet formula neutralization.
 */
export function toSafeCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const sanitize = (val: unknown): string => {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\n\r]/.test(s)) {
      s = `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return [headers.map(sanitize).join(','), ...rows.map((r) => r.map(sanitize).join(','))].join('\n');
}

/**
 * Generates deterministic EAN-13 check digit from 12 numeric digits.
 */
export function computeEan13CheckDigit(twelveDigits: string): string {
  const clean = twelveDigits.replace(/\D/g, '').padEnd(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(clean[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}
