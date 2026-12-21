import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  LayoutDashboard,
  ScanBarcode,
  Pill,
  Tags,
  Factory,
  Building2,
  BookOpen,
  ShoppingCart,
  ReceiptText,
  RotateCcw,
  PackageX,
  Boxes,
  ClockAlert,
  Users,
  Wallet,
  BarChart3,
  ShieldCheck,
  Settings,
  Database,
  LogOut,
  Menu,
  X,
  Banknote,
} from 'lucide-react';
import { auth, logOut } from './lib/firebase';
import { SignInView } from './components/SignInView';
import { DashboardView } from './components/DashboardView';
import { PosView } from './components/PosView';
import { MedicinesView, SimpleTaxonomyView } from './components/MedicinesView';
import { SuppliersView } from './components/SuppliersView';
import { PurchasesView } from './components/PurchasesView';
import { PurchaseReturnsView, SalesHistoryView, SalesReturnsView } from './components/SalesHistoryView';
import { InventoryView } from './components/InventoryView';
import { CashBookView, CustomersView, ExpensesView } from './components/FinanceViews';
import { BackupsView, ReportsView, SettingsView, UsersAndAuditView } from './components/AdminViews';
import { apiRequest, btnPrimary, ToastBanner } from './components/shared';
import { OfflineBanner, PWAInstallButton } from './components/PWAWidgets';
import type {
  AppUser,
  Category,
  Customer,
  DashboardSummary,
  Manufacturer,
  Medicine,
  NavSection,
  StoreSettings,
  Supplier,
} from './types/pharmacy';

interface NavGroup {
  heading: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Operations',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'pos', label: 'POS / New Sale', icon: ScanBarcode },
      { id: 'sales', label: 'Sales Invoices', icon: ReceiptText },
      { id: 'purchases', label: 'Purchases (Stock In)', icon: ShoppingCart },
    ],
  },
  {
    heading: 'Catalog & Stock',
    items: [
      { id: 'medicines', label: 'Medicines', icon: Pill },
      { id: 'inventory', label: 'Inventory', icon: Boxes },
      { id: 'expiry', label: 'Expiry Management', icon: ClockAlert },
      { id: 'categories', label: 'Categories', icon: Tags },
      { id: 'manufacturers', label: 'Manufacturers', icon: Factory },
    ],
  },
  {
    heading: 'Partners & Returns',
    items: [
      { id: 'suppliers', label: 'Pharma Suppliers', icon: Building2 },
      { id: 'supplier_accounts', label: 'Supplier Accounts', icon: BookOpen },
      { id: 'customers', label: 'Customers', icon: Users },
      { id: 'customer_accounts', label: 'Customer Accounts', icon: BookOpen },
      { id: 'sales_returns', label: 'Sales Returns', icon: RotateCcw },
      { id: 'purchase_returns', label: 'Purchase Returns', icon: PackageX },
    ],
  },
  {
    heading: 'Finance & Admin',
    items: [
      { id: 'expenses', label: 'Expenses', icon: Banknote },
      { id: 'cash', label: 'Cash Book', icon: Wallet },
      { id: 'reports', label: 'Reports & Profit', icon: BarChart3 },
      { id: 'users', label: 'Users & Audit', icon: ShieldCheck },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'backups', label: 'Database Backup', icon: Database },
    ],
  },
];

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  pos: 'Point of Sale (Barcode Billing)',
  medicines: 'Medicines Catalog',
  categories: 'Categories',
  manufacturers: 'Manufacturers',
  suppliers: 'Pharmaceutical Companies & Suppliers',
  supplier_accounts: 'Supplier Financial Ledgers',
  purchases: 'Purchases & Stock In',
  sales: 'Sales Invoices',
  sales_returns: 'Sales Returns',
  purchase_returns: 'Purchase Returns',
  inventory: 'Inventory Management',
  expiry: 'Expiry Management',
  customers: 'Customers',
  customer_accounts: 'Customer Credit Accounts',
  expenses: 'Expenses',
  cash: 'Cash Management',
  reports: 'Reports & Profit Analytics',
  users: 'User Management & Audit Log',
  settings: 'Store Settings',
  backups: 'Database Backup',
};

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'warning' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (!u) {
        setAppUser(null);
      }
    });
    return () => unsub();
  }, []);

  const loadAllData = useCallback(async () => {
    if (!fbUser) return;
    setLoadingData(true);
    try {
      const meRes = await apiRequest<{ user: AppUser }>('/api/me');
      setAppUser(meRes.user);
      const [dashRes, medRes, catRes, mfgRes, supRes, custRes, setRes] = await Promise.all([
        apiRequest<DashboardSummary>('/api/dashboard'),
        apiRequest<{ medicines: Medicine[] }>('/api/medicines'),
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ manufacturers: Manufacturer[] }>('/api/manufacturers'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers'),
        apiRequest<{ customers: Customer[] }>('/api/customers'),
        apiRequest<{ settings: StoreSettings | null }>('/api/settings'),
      ]);
      setDashboard(dashRes);
      setMedicines(medRes.medicines);
      setCategories(catRes.categories);
      setManufacturers(mfgRes.manufacturers);
      setSuppliers(supRes.suppliers);
      setCustomers(custRes.customers);
      setSettings(setRes.settings);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load store data', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [fbUser, showToast]);

  useEffect(() => {
    if (fbUser) {
      void loadAllData();
    }
  }, [fbUser, loadAllData]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f9f7] text-sm text-[#4b6157]">
        Loading Ahmad Medical Store…
      </div>
    );
  }

  if (!fbUser) {
    return (
      <>
        <OfflineBanner />
        <SignInView />
      </>
    );
  }

  const role = appUser?.role ?? 'cashier';
  const isAdmin = role === 'admin';
  const canEditCatalog = isAdmin || role === 'pharmacist' || role === 'inventory_manager';
  const canManageSuppliers = isAdmin || role === 'inventory_manager' || role === 'accountant';
  const canPayFinance = isAdmin || role === 'accountant';

  const selectSection = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-[#dce5e0] flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-md bg-[#0d7a52] flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" aria-hidden="true">
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z" />
          </svg>
        </div>
        <div className="min-w-0">
          <p className="font-display font-bold text-sm text-[#0f2a1f] truncate">Ahmad Medical Store</p>
          <p className="text-[11px] text-[#4b6157] truncate">Nawagai, Pakistan</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-4" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#60776c]">
              {group.heading}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#effaf4] text-[#095c3e] font-semibold'
                        : 'text-[#354c42] hover:bg-[#f2f6f4] hover:text-[#0f2a1f]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0d7a52]' : 'text-[#60776c]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#dce5e0] space-y-2">
        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center gap-2.5 px-2 py-2">
          <div className="w-8 h-8 rounded-md bg-[#0c3b2a] text-white text-xs font-bold flex items-center justify-center shrink-0">
            {(appUser?.fullName ?? fbUser.email ?? 'A').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#0f2a1f] truncate">{appUser?.fullName ?? 'Staff'}</p>
            <p className="text-[11px] text-[#4b6157] capitalize truncate">{role.replace('_', ' ')}</p>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 text-[#4b6157] hover:text-[#b91c1c] rounded"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f6f9f7] text-[#0f2a1f]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#dce5e0]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white h-full border-r border-[#dce5e0] relative z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 p-1.5 text-[#4b6157] hover:text-[#0f2a1f]"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent()}
          </div>
          <div className="flex-1 bg-black/35" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <OfflineBanner />
        <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-[#dce5e0] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-[#4b6157] hover:text-[#0f2a1f]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-bold text-[#0f2a1f] truncate">{SECTION_TITLES[section]}</h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {section !== 'pos' && (
              <button type="button" onClick={() => setSection('pos')} className={btnPrimary}>
                <ScanBarcode className="w-4 h-4" />
                <span>New Sale</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView data={dashboard} loading={loadingData} onNavigate={selectSection} />
          )}
          {section === 'pos' && (
            <PosView
              medicines={medicines}
              customers={customers}
              settings={settings}
              onRefresh={loadAllData}
              onToast={showToast}
            />
          )}
          {section === 'medicines' && (
            <MedicinesView
              medicines={medicines}
              categories={categories}
              manufacturers={manufacturers}
              onRefresh={loadAllData}
              onToast={showToast}
              canEdit={canEditCatalog}
              isAdmin={isAdmin}
            />
          )}
          {section === 'categories' && (
            <SimpleTaxonomyView
              mode="categories"
              categories={categories}
              manufacturers={manufacturers}
              onRefresh={loadAllData}
              onToast={showToast}
              canEdit={canEditCatalog}
            />
          )}
          {section === 'manufacturers' && (
            <SimpleTaxonomyView
              mode="manufacturers"
              categories={categories}
              manufacturers={manufacturers}
              onRefresh={loadAllData}
              onToast={showToast}
              canEdit={canEditCatalog}
            />
          )}
          {(section === 'suppliers' || section === 'supplier_accounts') && (
            <SuppliersView
              suppliers={suppliers}
              initialTab={section === 'supplier_accounts' ? 'ledger' : 'directory'}
              onRefresh={loadAllData}
              onToast={showToast}
              canManage={canManageSuppliers}
              canPay={canPayFinance}
            />
          )}
          {section === 'purchases' && (
            <PurchasesView
              medicines={medicines}
              suppliers={suppliers}
              onRefresh={loadAllData}
              onToast={showToast}
              canCreate={canManageSuppliers}
            />
          )}
          {section === 'sales' && (
            <SalesHistoryView settings={settings} isAdmin={isAdmin} onRefresh={loadAllData} onToast={showToast} />
          )}
          {section === 'sales_returns' && (
            <SalesReturnsView onRefresh={loadAllData} onToast={showToast} />
          )}
          {section === 'purchase_returns' && (
            <PurchaseReturnsView suppliers={suppliers} medicines={medicines} onRefresh={loadAllData} onToast={showToast} />
          )}
          {(section === 'inventory' || section === 'expiry') && (
            <InventoryView
              medicines={medicines}
              settings={settings}
              mode={section}
              canAdjust={canEditCatalog}
              onRefresh={loadAllData}
              onToast={showToast}
            />
          )}
          {(section === 'customers' || section === 'customer_accounts') && (
            <CustomersView
              customers={customers}
              initialLedgerMode={section === 'customer_accounts'}
              onRefresh={loadAllData}
              onToast={showToast}
            />
          )}
          {section === 'expenses' && (
            <ExpensesView canEdit={canPayFinance} onRefresh={loadAllData} onToast={showToast} />
          )}
          {section === 'cash' && (
            <CashBookView canEdit={canPayFinance} onRefresh={loadAllData} onToast={showToast} />
          )}
          {section === 'reports' && <ReportsView onToast={showToast} />}
          {section === 'users' && <UsersAndAuditView onToast={showToast} />}
          {section === 'settings' && (
            <SettingsView settings={settings} onRefresh={loadAllData} onToast={showToast} />
          )}
          {section === 'backups' && <BackupsView onToast={showToast} />}
        </main>
      </div>

      {toast && <ToastBanner message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}
    </div>
  );
}
