import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Users & RBAC
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('Staff Member'),
  role: text('role').notNull().default('cashier'), // admin | pharmacist | cashier | inventory_manager | accountant
  phone: text('phone').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Store Settings (singleton row id = 1)
export const settings = pgTable('settings', {
  id: integer('id').primaryKey(),
  storeName: text('store_name').notNull().default('Ahmad Medical Store'),
  location: text('location').notNull().default('Nawagai, Pakistan'),
  phone: text('phone').notNull().default('+92 345 9001234'),
  email: text('email').notNull().default('info@ahmadmedical.pk'),
  licenseNumber: text('license_number').notNull().default('KP-DTL-2024-0418'),
  ntn: text('ntn').notNull().default('4182930-5'),
  currency: text('currency').notNull().default('PKR'),
  defaultTaxPercent: numeric('default_tax_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  expiryAlertDays: text('expiry_alert_days').notNull().default('180,90,60,30'),
  receiptFooter: text('receipt_footer').notNull().default('Thank you for shopping at Ahmad Medical Store. Get well soon!'),
  requireRxConfirmation: boolean('require_rx_confirmation').notNull().default(true),
  allowCreditSales: boolean('allow_credit_sales').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Categories
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Manufacturers / Pharmaceutical Producers
export const manufacturers = pgTable('manufacturers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  country: text('country').notNull().default('Pakistan'),
  phone: text('phone').default(''),
  website: text('website').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Pharmaceutical Companies / Suppliers & Distributors
export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull().unique(),
  distributorName: text('distributor_name').default(''),
  contactPerson: text('contact_person').default(''),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').default(''),
  email: text('email').default(''),
  address: text('address').default(''),
  ntn: text('ntn').default(''),
  openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0'),
  paymentTerms: text('payment_terms').notNull().default('Net 30 Days'),
  notes: text('notes').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Customers
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  address: text('address').default(''),
  patientRef: text('patient_ref').default(''),
  notes: text('notes').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Medicines / Products Master Catalog
export const medicines = pgTable(
  'medicines',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    genericName: text('generic_name').notNull(),
    brandName: text('brand_name').notNull().default(''),
    categoryId: integer('category_id').references(() => categories.id),
    manufacturerId: integer('manufacturer_id').references(() => manufacturers.id),
    medicineType: text('medicine_type').notNull().default('Allopathic'), // Allopathic | Herbal | Surgical | OTC | Supplement
    strength: text('strength').notNull().default(''),
    dosageForm: text('dosage_form').notNull().default('Tablet'), // Tablet | Capsule | Syrup | Injection | Cream | Drops | Inhaler | Sachet
    packSize: text('pack_size').notNull().default('10x10'),
    unitOfMeasurement: text('unit_of_measurement').notNull().default('Pack'),
    sellingUnit: text('selling_unit').notNull().default('Strip'),
    unitsPerPack: integer('units_per_pack').notNull().default(1),
    wholesalePrice: numeric('wholesale_price', { precision: 12, scale: 2 }).notNull().default('0'),
    barcode: text('barcode').notNull().unique(),
    minStockLevel: integer('min_stock_level').notNull().default(10),
    rackLocation: text('rack_location').default(''),
    prescriptionRequired: boolean('prescription_required').notNull().default(false),
    status: text('status').notNull().default('active'), // active | inactive
    description: text('description').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_medicines_name').on(t.name),
    index('idx_medicines_generic').on(t.genericName),
    index('idx_medicines_barcode').on(t.barcode),
  ],
);

// 8. Medicine Batches (batch-wise stock, cost, retail price, expiry)
export const medicineBatches = pgTable(
  'medicine_batches',
  {
    id: serial('id').primaryKey(),
    medicineId: integer('medicine_id')
      .references(() => medicines.id)
      .notNull(),
    batchNumber: text('batch_number').notNull(),
    mfgDate: text('mfg_date').notNull(), // YYYY-MM-DD
    expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
    purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull(), // cost per selling unit
    retailPrice: numeric('retail_price', { precision: 12, scale: 2 }).notNull(), // retail per selling unit
    wholesalePrice: numeric('wholesale_price', { precision: 12, scale: 2 }).notNull().default('0'),
    quantityUnits: integer('quantity_units').notNull().default(0), // current stock in base selling units
    initialUnits: integer('initial_units').notNull().default(0),
    supplierId: integer('supplier_id').references(() => suppliers.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_medicine_batch').on(t.medicineId, t.batchNumber),
    index('idx_batches_expiry').on(t.expiryDate),
    index('idx_batches_medicine').on(t.medicineId),
  ],
);

// 9. Purchases (Stock In Invoices)
export const purchases = pgTable(
  'purchases',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    supplierInvoiceNumber: text('supplier_invoice_number').notNull().default(''),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id)
      .notNull(),
    purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    paymentMethod: text('payment_method').notNull().default('Cash'),
    status: text('status').notNull().default('confirmed'), // confirmed | cancelled
    notes: text('notes').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_purchases_date').on(t.purchaseDate),
    index('idx_purchases_supplier').on(t.supplierId),
  ],
);

// 10. Purchase Items
export const purchaseItems = pgTable('purchase_items', {
  id: serial('id').primaryKey(),
  purchaseId: integer('purchase_id')
    .references(() => purchases.id)
    .notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id)
    .notNull(),
  batchId: integer('batch_id')
    .references(() => medicineBatches.id)
    .notNull(),
  batchNumber: text('batch_number').notNull(),
  mfgDate: text('mfg_date').notNull(),
  expiryDate: text('expiry_date').notNull(),
  quantityPacks: integer('quantity_packs').notNull(),
  unitsAdded: integer('units_added').notNull(),
  purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull(),
  retailPrice: numeric('retail_price', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0'),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
});

// 11. Immutable Supplier Ledger (balance is always computed as SUM(credit) - SUM(debit))
export const supplierLedger = pgTable(
  'supplier_ledger',
  {
    id: serial('id').primaryKey(),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id)
      .notNull(),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    entryType: text('entry_type').notNull(), // opening_balance | purchase | payment | advance | purchase_return | debit_adjustment | credit_adjustment
    referenceType: text('reference_type').default(''),
    referenceId: integer('reference_id'),
    referenceNumber: text('reference_number').notNull().default(''),
    description: text('description').notNull(),
    debit: numeric('debit', { precision: 14, scale: 2 }).notNull().default('0'), // decreases payable
    credit: numeric('credit', { precision: 14, scale: 2 }).notNull().default('0'), // increases payable
    paymentMethod: text('payment_method').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_supplier_ledger_supplier').on(t.supplierId),
    index('idx_supplier_ledger_date').on(t.entryDate),
  ],
);

// 12. Sales Invoices (POS)
export const sales = pgTable(
  'sales',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    customerId: integer('customer_id').references(() => customers.id),
    customerName: text('customer_name').notNull().default('Walk-in Cash Customer'),
    saleDate: text('sale_date').notNull(), // YYYY-MM-DD
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    changeReturned: numeric('change_returned', { precision: 14, scale: 2 }).notNull().default('0'),
    dueAmount: numeric('due_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    paymentMethod: text('payment_method').notNull().default('Cash'), // Cash | Card | Bank Transfer | EasyPaisa | JazzCash | Credit
    status: text('status').notNull().default('completed'), // completed | held | cancelled
    rxVerifiedBy: text('rx_verified_by').default(''),
    notes: text('notes').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    cashierName: text('cashier_name').notNull().default('Admin'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_sales_date').on(t.saleDate),
    index('idx_sales_status').on(t.status),
  ],
);

// 13. Sale Items (stores exact batch-level cost price for accurate gross profit)
export const saleItems = pgTable('sale_items', {
  id: serial('id').primaryKey(),
  saleId: integer('sale_id')
    .references(() => sales.id)
    .notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id)
    .notNull(),
  batchId: integer('batch_id')
    .references(() => medicineBatches.id)
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  batchNumber: text('batch_number').notNull(),
  quantityUnits: integer('quantity_units').notNull(),
  unitCostPrice: numeric('unit_cost_price', { precision: 12, scale: 2 }).notNull(),
  unitSalePrice: numeric('unit_sale_price', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0'),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
});

// 14. Customer Ledger (receivables)
export const customerLedger = pgTable(
  'customer_ledger',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    entryDate: text('entry_date').notNull(),
    entryType: text('entry_type').notNull(), // credit_sale | payment | sales_return | adjustment
    referenceNumber: text('reference_number').notNull().default(''),
    description: text('description').notNull(),
    debit: numeric('debit', { precision: 14, scale: 2 }).notNull().default('0'), // increases receivable
    credit: numeric('credit', { precision: 14, scale: 2 }).notNull().default('0'), // decreases receivable
    paymentMethod: text('payment_method').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_customer_ledger_customer').on(t.customerId)],
);

// 15. Sales Returns
export const salesReturns = pgTable('sales_returns', {
  id: serial('id').primaryKey(),
  returnNumber: text('return_number').notNull().unique(),
  saleId: integer('sale_id')
    .references(() => sales.id)
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id),
  returnDate: text('return_date').notNull(),
  totalRefund: numeric('total_refund', { precision: 14, scale: 2 }).notNull(),
  refundMethod: text('refund_method').notNull().default('Cash'),
  reason: text('reason').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const salesReturnItems = pgTable('sales_return_items', {
  id: serial('id').primaryKey(),
  salesReturnId: integer('sales_return_id')
    .references(() => salesReturns.id)
    .notNull(),
  saleItemId: integer('sale_item_id')
    .references(() => saleItems.id)
    .notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id)
    .notNull(),
  batchId: integer('batch_id')
    .references(() => medicineBatches.id)
    .notNull(),
  quantityUnits: integer('quantity_units').notNull(),
  unitCostPrice: numeric('unit_cost_price', { precision: 12, scale: 2 }).notNull().default('0'),
  unitRefundPrice: numeric('unit_refund_price', { precision: 12, scale: 2 }).notNull(),
  lineRefund: numeric('line_refund', { precision: 14, scale: 2 }).notNull(),
  condition: text('condition').notNull().default('resaleable'), // resaleable | damaged | expired
  restocked: boolean('restocked').notNull().default(false),
});

// 16. Purchase Returns
export const purchaseReturns = pgTable('purchase_returns', {
  id: serial('id').primaryKey(),
  returnNumber: text('return_number').notNull().unique(),
  purchaseId: integer('purchase_id').references(() => purchases.id),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  returnDate: text('return_date').notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseReturnItems = pgTable('purchase_return_items', {
  id: serial('id').primaryKey(),
  purchaseReturnId: integer('purchase_return_id')
    .references(() => purchaseReturns.id)
    .notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id)
    .notNull(),
  batchId: integer('batch_id')
    .references(() => medicineBatches.id)
    .notNull(),
  quantityUnits: integer('quantity_units').notNull(),
  unitCostPrice: numeric('unit_cost_price', { precision: 12, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
});

// 17. Stock Movements (every single inventory change recorded)
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    medicineId: integer('medicine_id')
      .references(() => medicines.id)
      .notNull(),
    batchId: integer('batch_id').references(() => medicineBatches.id),
    movementType: text('movement_type').notNull(), // purchase | sale | sale_return | purchase_return | adjustment_in | adjustment_out | damaged | expired | sale_cancel
    quantityChange: integer('quantity_change').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    referenceNumber: text('reference_number').notNull().default(''),
    reason: text('reason').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_stock_movements_medicine').on(t.medicineId),
    index('idx_stock_movements_created').on(t.createdAt),
  ],
);

// 18. Expenses
export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
    category: text('category').notNull(), // rent | electricity | salary | transport | utilities | maintenance | other
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('Cash'),
    referenceNumber: text('reference_number').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_expenses_date').on(t.expenseDate)],
);

// 19. Cash Book / Transactions
export const cashTransactions = pgTable(
  'cash_transactions',
  {
    id: serial('id').primaryKey(),
    txnDate: text('txn_date').notNull(),
    txnType: text('txn_type').notNull(), // opening | sale_in | customer_payment_in | supplier_payment_out | expense_out | refund_out | bank_deposit | bank_withdrawal | adjustment
    direction: text('direction').notNull(), // in | out
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('Cash'),
    description: text('description').notNull(),
    referenceNumber: text('reference_number').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_cash_txn_date').on(t.txnDate)],
);

// 20. Activity Audit Logs
export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  userEmail: text('user_email').notNull().default('system'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default(''),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Database Backups
export const backups = pgTable('backups', {
  id: serial('id').primaryKey(),
  backupName: text('backup_name').notNull(),
  rowCount: integer('row_count').notNull().default(0),
  sizeBytes: integer('size_bytes').notNull().default(0),
  snapshotJson: text('snapshot_json').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
