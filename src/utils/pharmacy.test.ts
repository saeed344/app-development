import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectFefoBatches,
  computeSupplierBalance,
  computeCustomerBalance,
  computeSaleTotals,
  computePurchaseTotals,
  computeProfitSummary,
  classifyExpiryStatus,
  formatDatePK,
  formatPKR,
  computeEan13CheckDigit,
  generateSqlDump,
  toSafeCsv,
} from './pharmacy';

test('Scenario A & B: Supplier ledger calculates exact partial payment outstanding balance', () => {
  const ledger = computeSupplierBalance([
    { id: 1, credit: 150000, debit: 0 },     // Purchase invoice Rs. 150,000
    { id: 2, credit: 0, debit: 50000 },      // Initial payment Rs. 50,000
    { id: 3, credit: 0, debit: 30000 },      // Later payment Rs. 30,000
  ]);

  assert.equal(ledger.totalCredit, 150000);
  assert.equal(ledger.totalDebit, 80000);
  assert.equal(ledger.rows[0].runningBalance, 150000);
  assert.equal(ledger.rows[1].runningBalance, 100000);
  assert.equal(ledger.rows[2].runningBalance, 70000);
  assert.equal(ledger.outstandingBalance, 70000);
});

test('Scenario A2: ABC Pharmaceuticals 200k purchase -> 100k paid -> 50k paid', () => {
  const ledger = computeSupplierBalance([
    { id: 1, credit: 200000, debit: 0 },
    { id: 2, credit: 0, debit: 100000 },
    { id: 3, credit: 0, debit: 50000 },
  ]);
  assert.equal(ledger.rows[1].runningBalance, 100000);
  assert.equal(ledger.outstandingBalance, 50000);
});

test('Scenario C & D: FEFO skips expired batch, allocates earliest valid batch, prevents negative stock', () => {
  const today = '2026-12-20';
  const batches = [
    { id: 1, batchNumber: 'PAN-EXP', expiryDate: '2026-11-01', purchasePrice: 110, retailPrice: 150, quantityUnits: 20 },
    { id: 2, batchNumber: 'PAN-LATE', expiryDate: '2028-06-30', purchasePrice: 118, retailPrice: 150, quantityUnits: 50 },
    { id: 3, batchNumber: 'PAN-SOON', expiryDate: '2027-03-15', purchasePrice: 115, retailPrice: 150, quantityUnits: 1 },
  ];

  // Request 2 units: should skip PAN-EXP, take 1 from PAN-SOON, and 1 from PAN-LATE
  const result = selectFefoBatches(batches, 2, today);
  assert.equal(result.skippedExpiredCount, 1);
  assert.equal(result.shortage, 0);
  assert.equal(result.totalAllocated, 2);
  assert.equal(result.allocations[0].batchNumber, 'PAN-SOON');
  assert.equal(result.allocations[0].quantityUnits, 1);
  assert.equal(result.allocations[1].batchNumber, 'PAN-LATE');
  assert.equal(result.allocations[1].quantityUnits, 1);

  // Request more than valid stock: shortage prevents negative stock
  const shortageResult = selectFefoBatches(batches, 60, today);
  assert.equal(shortageResult.totalAllocated, 51);
  assert.equal(shortageResult.shortage, 9);
});

test('POS billing: Panadol 2 x Rs. 150 = Rs. 300, received Rs. 500 -> change Rs. 200', () => {
  const totals = computeSaleTotals([{ quantityUnits: 2, unitSalePrice: 150 }], 0, 0, 500, false);
  assert.equal(totals.subtotal, 300);
  assert.equal(totals.grandTotal, 300);
  assert.equal(totals.paidApplied, 300);
  assert.equal(totals.changeReturned, 200);
  assert.equal(totals.dueAmount, 0);
});

test('POS billing supports discounts, tax, and credit balance', () => {
  const totals = computeSaleTotals(
    [
      { quantityUnits: 4, unitSalePrice: 250, discountAmount: 50 }, // 950
      { quantityUnits: 2, unitSalePrice: 100 }, // 200
    ],
    50, // overall discount -> 1100
    10, // 10% tax -> 110 -> 1210
    500,
    true,
  );
  assert.equal(totals.subtotal, 1200);
  assert.equal(totals.totalDiscount, 100);
  assert.equal(totals.taxAmount, 110);
  assert.equal(totals.grandTotal, 1210);
  assert.equal(totals.dueAmount, 710);
  assert.equal(totals.changeReturned, 0);
});

test('Purchase totals calculate remaining payable and advance overpayment', () => {
  const p1 = computePurchaseTotals([{ quantityPacks: 100, purchasePricePerPack: 1500 }], 0, 0, 50000);
  assert.equal(p1.totalAmount, 150000);
  assert.equal(p1.remainingPayable, 100000);
  assert.equal(p1.advanceOverpayment, 0);

  const p2 = computePurchaseTotals([{ quantityPacks: 10, purchasePricePerPack: 100 }], 50, 0, 1200);
  assert.equal(p2.totalAmount, 950);
  assert.equal(p2.remainingPayable, 0);
  assert.equal(p2.advanceOverpayment, 250);
});

test('Expiry classification respects 180/90/60/30/expired windows', () => {
  const today = '2026-12-20';
  assert.equal(classifyExpiryStatus('2026-12-20', today), 'expired');
  assert.equal(classifyExpiryStatus('2026-12-01', today), 'expired');
  assert.equal(classifyExpiryStatus('2027-01-10', today), 'expiring_30');
  assert.equal(classifyExpiryStatus('2027-02-10', today), 'expiring_60');
  assert.equal(classifyExpiryStatus('2027-03-10', today), 'expiring_90');
  assert.equal(classifyExpiryStatus('2027-05-10', today), 'expiring_180');
  assert.equal(classifyExpiryStatus('2028-01-01', today), 'valid');
});

test('Profit calculation uses actual batch cost, discounts, returns, and expenses', () => {
  const profit = computeProfitSummary(
    [{ quantityUnits: 10, unitCostPrice: 100, unitSalePrice: 150, discountAmount: 50 }],
    50, // invoice discount
    [{ quantityUnits: 2, unitCostPrice: 100, lineRefund: 280, restocked: true }],
    120, // expenses
  );
  // Gross sales: 1500, discounts: 100, returns: 280 => netRevenue: 1120
  // COGS: 1000 - restocked 200 => netCogs: 800
  // Gross profit: 320, Net profit: 200
  assert.equal(profit.netRevenue, 1120);
  assert.equal(profit.netCogs, 800);
  assert.equal(profit.grossProfit, 320);
  assert.equal(profit.netProfit, 200);
});

test('Customer receivable balance updates correctly', () => {
  const c = computeCustomerBalance([
    { id: 1, debit: 5000, credit: 0 },
    { id: 2, debit: 0, credit: 2000 },
    { id: 3, debit: 0, credit: 500 },
  ]);
  assert.equal(c.receivableBalance, 2500);
});

test('Pakistan formatting helpers and EAN-13 check digit', () => {
  assert.equal(formatDatePK('2026-12-20'), '20-12-2026');
  assert.equal(formatPKR(150000), 'Rs. 150,000');
  assert.equal(computeEan13CheckDigit('896100123456'), '1');
});

test('SQL dump and CSV export sanitize safely', () => {
  const sql = generateSqlDump({ categories: [{ id: 1, name: "Pain 'Relief'" }] });
  assert.ok(sql.includes("INSERT INTO \"categories\""));
  assert.ok(sql.includes("'Pain ''Relief'''"));
  const csv = toSafeCsv(['Name', 'Amount'], [['=SUM(A1)', 150]]);
  assert.ok(csv.includes("'=SUM(A1),150"));
});
