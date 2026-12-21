export type AppRole = 'admin' | 'pharmacist' | 'cashier' | 'inventory_manager' | 'accountant';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  phone?: string | null;
  isActive: boolean;
  permissions: string[];
}

export interface StoreSettings {
  id: number;
  storeName: string;
  location: string;
  phone: string;
  email: string;
  licenseNumber: string;
  ntn: string;
  currency: string;
  defaultTaxPercent: string;
  expiryAlertDays: string;
  receiptFooter: string;
  requireRxConfirmation: boolean;
  allowCreditSales: boolean;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  createdAt?: string;
}

export interface Manufacturer {
  id: number;
  name: string;
  country: string;
  phone: string | null;
  website: string | null;
  createdAt?: string;
}

export interface Supplier {
  id: number;
  companyName: string;
  distributorName: string | null;
  contactPerson: string | null;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  ntn: string | null;
  openingBalance: string;
  paymentTerms: string;
  notes: string | null;
  isActive: boolean;
  outstandingBalance?: number;
  totalPurchases?: number;
  totalPayments?: number;
}

export interface Customer {
  id: number;
  fullName: string;
  phone: string | null;
  address: string | null;
  patientRef: string | null;
  notes: string | null;
  isActive: boolean;
  receivableBalance?: number;
  totalBilled?: number;
}

export interface MedicineBatch {
  id: number;
  medicineId: number;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  purchasePrice: string;
  retailPrice: string;
  wholesalePrice: string;
  quantityUnits: number;
  initialUnits: number;
  supplierId: number | null;
  medicineName?: string;
  genericName?: string;
  sellingUnit?: string;
}

export interface Medicine {
  id: number;
  code: string;
  name: string;
  genericName: string;
  brandName: string;
  categoryId: number | null;
  categoryName?: string | null;
  manufacturerId: number | null;
  manufacturerName?: string | null;
  medicineType: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  unitOfMeasurement: string;
  sellingUnit: string;
  unitsPerPack: number;
  wholesalePrice: string;
  barcode: string;
  minStockLevel: number;
  rackLocation: string | null;
  prescriptionRequired: boolean;
  status: string;
  description: string | null;
  totalStock?: number;
  validStock?: number;
  expiredStock?: number;
  nearestExpiry?: string | null;
  retailPrice?: number;
  purchasePrice?: number;
  batches?: MedicineBatch[];
}

export interface DashboardSummary {
  todaySales: number;
  todayPurchases: number;
  todayGrossProfit: number;
  monthlySales: number;
  monthlyProfit: number;
  totalInventoryValue: number;
  totalMedicinesInStock: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiredCount: number;
  nearExpiryCount: number;
  totalSuppliers: number;
  totalCustomers: number;
  totalSupplierPayables: number;
  totalCustomerReceivables: number;
  dailyCashBalance: number;
  salesTrend: { date: string; sales: number; purchases: number; profit: number }[];
  categorySales: { category: string; revenue: number }[];
  recentSales: Array<{
    id: number;
    invoiceNumber: string;
    saleDate: string;
    customerName: string;
    totalAmount: string;
    paymentMethod: string;
    status: string;
  }>;
  recentPurchases: Array<{
    id: number;
    invoiceNumber: string;
    purchaseDate: string;
    supplierName: string;
    totalAmount: string;
    paidAmount: string;
    status: string;
  }>;
  recentPayments: Array<{
    id: number;
    entryDate: string;
    supplierName: string;
    referenceNumber: string;
    debit: string;
    paymentMethod: string | null;
  }>;
  lowStockMedicines: Array<{ id: number; name: string; genericName: string; validStock: number; minStockLevel: number; sellingUnit: string }>;
  expiringBatches: Array<{ id: number; medicineName: string; batchNumber: string; expiryDate: string; quantityUnits: number; status: string }>;
}

export type NavSection =
  | 'dashboard'
  | 'pos'
  | 'medicines'
  | 'categories'
  | 'manufacturers'
  | 'suppliers'
  | 'purchases'
  | 'sales'
  | 'sales_returns'
  | 'purchase_returns'
  | 'inventory'
  | 'expiry'
  | 'customers'
  | 'supplier_accounts'
  | 'customer_accounts'
  | 'expenses'
  | 'cash'
  | 'reports'
  | 'users'
  | 'settings'
  | 'backups';
