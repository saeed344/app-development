import React, { useEffect, useState } from 'react';
import { Download, Printer, Database, ShieldCheck, Save } from 'lucide-react';
import { formatDatePK, formatPKR, getTodayKarachi } from '../utils/pharmacy';
import { authFetch } from '../lib/firebase';
import { apiRequest, btnPrimary, btnSecondary, downloadCsv, FieldLabel, inputCls, StatusText } from './shared';
import type { AppRole, StoreSettings } from '../types/pharmacy';

export const ReportsView: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ onToast }) => {
  const today = getTodayKarachi();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<any | null>(null);
  const [tab, setTab] = useState<'pnl' | 'medicines' | 'categories' | 'suppliers' | 'staff' | 'slow'>('pnl');

  const load = async (f = from, t = to) => {
    try {
      const res = await apiRequest(`/api/reports?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`);
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load reports', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (!data) return <div className="p-8 text-sm text-[#4b6157]">Generating financial &amp; inventory reports…</div>;
  const p = data.profit;

  return (
    <div className="space-y-5">
      <div className="no-print bg-white border border-[#dce5e0] rounded-lg p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <FieldLabel label="From Date">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </FieldLabel>
          <FieldLabel label="To Date">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </FieldLabel>
          <button type="button" onClick={() => load(from, to)} className={btnPrimary}>Run Report</button>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `ahmad_medical_report_${from}_to_${to}.csv`,
                ['Medicine', 'Category', 'Qty Sold', 'Revenue', 'Cost', 'Gross Profit'],
                data.medicineWise.map((m: any) => [m.name, m.category, m.qtySold, m.revenue, m.cost, m.profit]),
              )
            }
            className={btnSecondary}
          >
            <Download className="w-4 h-4" /> Export Excel (CSV)
          </button>
          <button type="button" onClick={() => window.print()} className={btnSecondary}>
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-1 p-1 bg-[#effaf4] border border-[#d8f2e3] rounded-md w-fit">
        {[
          ['pnl', 'Profit & Loss'],
          ['medicines', 'Best-Selling'],
          ['categories', 'By Category'],
          ['suppliers', 'Supplier Balances'],
          ['staff', 'Salesperson'],
          ['slow', 'Slow-Moving'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 text-xs font-semibold rounded ${tab === k ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157]'}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div id="printable-area" className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dce5e0]">
          <h3 className="text-base font-bold text-[#0f2a1f]">Ahmad Medical Store — Report Summary</h3>
          <p className="text-xs text-[#4b6157] font-mono">Period: {formatDatePK(data.from)} to {formatDatePK(data.to)} · {data.invoiceCount} sales · {data.purchaseCount} purchases</p>
        </div>

        {tab === 'pnl' && (
          <div className="p-6 max-w-xl space-y-2.5 text-sm">
            <div className="flex justify-between py-1"><span>Gross Sales Revenue</span><span className="font-mono tabular-nums font-semibold">{formatPKR(p.grossSales)}</span></div>
            <div className="flex justify-between py-1 text-[#4b6157]"><span>Less: Discounts</span><span className="font-mono tabular-nums">-{formatPKR(p.totalDiscounts)}</span></div>
            <div className="flex justify-between py-1 text-[#4b6157]"><span>Less: Sales Returns</span><span className="font-mono tabular-nums">-{formatPKR(p.returnsRefund)}</span></div>
            <div className="flex justify-between py-2 border-t border-[#dce5e0] font-semibold"><span>Net Sales Revenue</span><span className="font-mono tabular-nums">{formatPKR(p.netRevenue)}</span></div>
            <div className="flex justify-between py-1 text-[#4b6157]"><span>Less: Cost of Goods Sold (batch cost)</span><span className="font-mono tabular-nums">-{formatPKR(p.netCogs)}</span></div>
            <div className="flex justify-between py-2 border-t border-[#dce5e0] font-semibold text-[#095c3e]"><span>Gross Profit</span><span className="font-mono tabular-nums">{formatPKR(p.grossProfit)}</span></div>
            <div className="flex justify-between py-1 text-[#4b6157]"><span>Less: Operating Expenses</span><span className="font-mono tabular-nums">-{formatPKR(p.expensesTotal)}</span></div>
            <div className={`flex justify-between py-2.5 border-t-2 border-[#0f2a1f] text-base font-bold ${p.netProfit >= 0 ? 'text-[#095c3e]' : 'text-[#b91c1c]'}`}>
              <span>Net Profit</span>
              <span className="font-mono tabular-nums">{formatPKR(p.netProfit)}</span>
            </div>
          </div>
        )}

        {tab === 'medicines' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Medicine</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Qty Sold</th>
                <th className="py-2.5 px-3 font-medium text-right">Revenue</th>
                <th className="py-2.5 px-4 font-medium text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {data.medicineWise.map((m: any) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{m.name}</td>
                  <td className="py-2.5 px-3 text-[#4b6157]">{m.category}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{m.qtySold}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(m.revenue)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#095c3e]">{formatPKR(m.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'categories' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Units Sold</th>
                <th className="py-2.5 px-4 font-medium text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {data.categoryWise.map((c: any) => (
                <tr key={c.category}>
                  <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{c.category}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.qty}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatPKR(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'suppliers' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Company / Supplier</th>
                <th className="py-2.5 px-3 font-medium text-right">Period Purchases</th>
                <th className="py-2.5 px-4 font-medium text-right">Current Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {data.companyBalances.map((s: any) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{s.companyName}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(s.periodPurchases)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#b45309]">{formatPKR(s.outstandingBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'staff' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Staff / Cashier</th>
                <th className="py-2.5 px-3 font-medium text-right">Invoices</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {data.staffPerformance.map((st: any) => (
                <tr key={st.cashier}>
                  <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{st.cashier}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.invoices}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatPKR(st.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'slow' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Medicine</th>
                <th className="py-2.5 px-3 font-medium">Generic</th>
                <th className="py-2.5 px-3 font-medium text-right">In Stock</th>
                <th className="py-2.5 px-4 font-medium text-right">Sold in Period</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {data.slowMoving.map((m: any) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{m.name}</td>
                  <td className="py-2.5 px-3 text-[#4b6157]">{m.genericName}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{m.stock}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#b45309]">{m.qtySold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export const UsersAndAuditView: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ onToast }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  const load = async () => {
    try {
      const [uRes, lRes] = await Promise.all([
        apiRequest<{ users: any[] }>('/api/users'),
        apiRequest<{ logs: any[] }>('/api/activity-logs'),
      ]);
      setUsers(uRes.users);
      setLogs(lRes.logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin access required to manage users.', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateRole = async (id: number, role: AppRole) => {
    try {
      await apiRequest(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify({ role }) });
      onToast('User role updated', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Role update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#dce5e0] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0d7a52]" />
          <h3 className="text-sm font-semibold text-[#0f2a1f]">Staff Accounts &amp; Roles</h3>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-2.5 px-4 font-medium">Staff Member</th>
              <th className="py-2.5 px-3 font-medium">Email</th>
              <th className="py-2.5 px-3 font-medium">Role</th>
              <th className="py-2.5 px-4 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 px-4 font-semibold text-[#0f2a1f]">{u.fullName}</td>
                <td className="py-2.5 px-3 font-mono text-[#4b6157]">{u.email}</td>
                <td className="py-2.5 px-3">
                  <select
                    value={u.role}
                    onChange={(e) => updateRole(u.id, e.target.value as AppRole)}
                    className={`${inputCls} py-1 text-xs w-auto`}
                  >
                    <option value="admin">Administrator / Owner</option>
                    <option value="pharmacist">Pharmacist</option>
                    <option value="cashier">Cashier</option>
                    <option value="inventory_manager">Inventory Manager</option>
                    <option value="accountant">Accountant</option>
                  </select>
                </td>
                <td className="py-2.5 px-4 text-right">
                  <StatusText label={u.isActive ? 'Active' : 'Disabled'} tone={u.isActive ? 'ok' : 'danger'} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#dce5e0]">
          <h3 className="text-sm font-semibold text-[#0f2a1f]">Audit Trail (Sensitive Operations Log)</h3>
        </div>
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-xs">
            <tbody className="divide-y divide-[#eef3f0]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono text-[#4b6157] whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#0f2a1f]">{l.userEmail}</td>
                  <td className="py-2.5 px-3 font-mono text-[#095c3e]">{l.action}</td>
                  <td className="py-2.5 px-4 text-[#4b6157]">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const SettingsView: React.FC<{
  settings: StoreSettings | null;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ settings, onRefresh, onToast }) => {
  const [form, setForm] = useState({
    storeName: settings?.storeName ?? 'Ahmad Medical Store',
    location: settings?.location ?? 'Nawagai, Bajaur, Pakistan',
    phone: settings?.phone ?? '+92 345 9001234',
    email: settings?.email ?? 'info@ahmadmedical.pk',
    licenseNumber: settings?.licenseNumber ?? '',
    ntn: settings?.ntn ?? '',
    defaultTaxPercent: settings?.defaultTaxPercent ?? '0',
    expiryAlertDays: settings?.expiryAlertDays ?? '180,90,60,30',
    receiptFooter: settings?.receiptFooter ?? '',
    requireRxConfirmation: settings?.requireRxConfirmation ?? true,
    allowCreditSales: settings?.allowCreditSales ?? true,
  });

  useEffect(() => {
    if (settings) {
      setForm({
        storeName: settings.storeName,
        location: settings.location,
        phone: settings.phone,
        email: settings.email,
        licenseNumber: settings.licenseNumber,
        ntn: settings.ntn,
        defaultTaxPercent: settings.defaultTaxPercent,
        expiryAlertDays: settings.expiryAlertDays,
        receiptFooter: settings.receiptFooter,
        requireRxConfirmation: settings.requireRxConfirmation,
        allowCreditSales: settings.allowCreditSales,
      });
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...form, defaultTaxPercent: Number(form.defaultTaxPercent) || 0 }),
      });
      onRefresh();
      onToast('Store settings saved', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Only admins can update settings.', 'error');
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white border border-[#dce5e0] rounded-lg p-6 max-w-2xl space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <FieldLabel label="Business Name" required>
          <input required value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} className={inputCls} />
        </FieldLabel>
        <FieldLabel label="Location" required>
          <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputCls} />
        </FieldLabel>
        <FieldLabel label="Phone">
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
        </FieldLabel>
        <FieldLabel label="Pharmacy License #">
          <input value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} className={`${inputCls} font-mono`} />
        </FieldLabel>
        <FieldLabel label="NTN">
          <input value={form.ntn} onChange={(e) => setForm({ ...form, ntn: e.target.value })} className={`${inputCls} font-mono`} />
        </FieldLabel>
        <FieldLabel label="Default Tax (%)">
          <input type="number" min={0} max={100} step="0.1" value={form.defaultTaxPercent} onChange={(e) => setForm({ ...form, defaultTaxPercent: e.target.value })} className={`${inputCls} font-mono`} />
        </FieldLabel>
        <FieldLabel label="Expiry Alert Thresholds (days)">
          <input value={form.expiryAlertDays} onChange={(e) => setForm({ ...form, expiryAlertDays: e.target.value })} className={`${inputCls} font-mono`} />
        </FieldLabel>
        <FieldLabel label="Email">
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
        </FieldLabel>
      </div>
      <FieldLabel label="Thermal Receipt Footer Message">
        <input value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} className={inputCls} />
      </FieldLabel>
      <div className="space-y-2 pt-1">
        <label className="flex items-center gap-2 text-xs font-medium text-[#0f2a1f] cursor-pointer">
          <input type="checkbox" checked={form.requireRxConfirmation} onChange={(e) => setForm({ ...form, requireRxConfirmation: e.target.checked })} className="accent-[#0d7a52]" />
          Require prescription verification checkbox before selling Rx medicines
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-[#0f2a1f] cursor-pointer">
          <input type="checkbox" checked={form.allowCreditSales} onChange={(e) => setForm({ ...form, allowCreditSales: e.target.checked })} className="accent-[#0d7a52]" />
          Allow credit sales for registered customers
        </label>
      </div>
      <div className="pt-3 border-t border-[#dce5e0] flex justify-end">
        <button type="submit" className={btnPrimary}>
          <Save className="w-4 h-4" /> Save Settings
        </button>
      </div>
    </form>
  );
};

export const BackupsView: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ onToast }) => {
  const [backups, setBackups] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{ backups: any[] }>('/api/backups');
      setBackups(res.backups);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin access required for backups.', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createBackup = async () => {
    setCreating(true);
    try {
      await apiRequest('/api/backups', { method: 'POST' });
      await load();
      onToast('Database backup snapshot created successfully.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    } finally {
      setCreating(false);
    }
  };

  const downloadFile = async (id: number, name: string, format: 'sql' | 'json') => {
    try {
      const res = await authFetch(`/api/backups/${id}/download?format=${format}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#dce5e0] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0f2a1f]">Database Backup &amp; SQL Export</h3>
          <p className="text-xs text-[#4b6157] mt-0.5">
            Capture full snapshots of medicines, batches, ledgers, sales, purchases, expenses, and cash records.
          </p>
        </div>
        <button type="button" onClick={createBackup} disabled={creating} className={btnPrimary}>
          <Database className="w-4 h-4" />
          {creating ? 'Creating Snapshot…' : 'Create Backup Now'}
        </button>
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-3 px-4 font-medium">Backup Name</th>
              <th className="py-3 px-3 font-medium">Created</th>
              <th className="py-3 px-3 font-medium text-right">Records</th>
              <th className="py-3 px-3 font-medium text-right">Size</th>
              <th className="py-3 px-4 font-medium text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {backups.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-[#4b6157]">No manual backups taken yet.</td></tr>
            ) : (
              backups.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-[#0f2a1f]">{b.backupName}</td>
                  <td className="py-3 px-3 font-mono text-[#4b6157]">
                    {new Date(b.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{b.rowCount}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td className="py-3 px-4 text-right space-x-3">
                    <button type="button" onClick={() => downloadFile(b.id, b.backupName, 'sql')} className="text-[#0d7a52] font-semibold hover:underline">
                      SQL Dump
                    </button>
                    <button type="button" onClick={() => downloadFile(b.id, b.backupName, 'json')} className="text-[#4b6157] font-semibold hover:underline">
                      JSON
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
