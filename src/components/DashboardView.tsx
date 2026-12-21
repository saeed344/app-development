import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import { ArrowUpRight, AlertTriangle, ShoppingBag, ReceiptText } from 'lucide-react';
import { formatDatePK, formatPKR } from '../utils/pharmacy';
import { StatusText, btnPrimary, btnSecondary } from './shared';
import type { DashboardSummary, NavSection } from '../types/pharmacy';

interface Props {
  data: DashboardSummary | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

const MetricCard: React.FC<{
  label: string;
  value: string;
  meta?: string;
  tone?: 'default' | 'warn' | 'danger' | 'accent';
  onClick?: () => void;
}> = ({ label, value, meta, tone = 'default', onClick }) => {
  const valColor =
    tone === 'danger'
      ? 'text-[#b91c1c]'
      : tone === 'warn'
        ? 'text-[#b45309]'
        : tone === 'accent'
          ? 'text-[#095c3e]'
          : 'text-[#0f2a1f]';

  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left bg-white border border-[#dce5e0] rounded-lg p-4 transition-colors ${
        onClick ? 'hover:border-[#0d7a52] cursor-pointer' : ''
      }`}
    >
      <p className="text-xs font-medium text-[#4b6157]">{label}</p>
      <p className={`mt-1.5 text-xl font-bold font-mono tabular-nums tracking-tight ${valColor}`}>
        {value}
      </p>
      {meta && <p className="mt-1 text-[11px] text-[#60776c]">{meta}</p>}
    </Wrapper>
  );
};

export const DashboardView: React.FC<Props> = ({ data, loading, onNavigate }) => {
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-[#dce5e0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#dce5e0] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-[#dce5e0] rounded-lg p-8 text-center">
        <p className="text-sm font-semibold text-[#0f2a1f]">Unable to load dashboard summary.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary Daily & Monthly Financial KPI Strip */}
      <section aria-label="Financial summary">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <MetricCard
            label="Today's Sales"
            value={formatPKR(data.todaySales)}
            meta="Counter & digital receipts"
            tone="accent"
            onClick={() => onNavigate('sales')}
          />
          <MetricCard
            label="Today's Purchases"
            value={formatPKR(data.todayPurchases)}
            meta="Confirmed stock-in bills"
            onClick={() => onNavigate('purchases')}
          />
          <MetricCard
            label="Today's Gross Profit"
            value={formatPKR(data.todayGrossProfit)}
            meta="Batch cost basis"
            tone="accent"
          />
          <MetricCard
            label="Monthly Sales"
            value={formatPKR(data.monthlySales)}
            meta="Current month revenue"
            onClick={() => onNavigate('reports')}
          />
          <MetricCard
            label="Monthly Net Profit"
            value={formatPKR(data.monthlyProfit)}
            meta="After returns & expenses"
            tone={data.monthlyProfit < 0 ? 'danger' : 'accent'}
          />
        </div>
      </section>

      {/* Secondary Operations & Balance KPIs */}
      <section aria-label="Inventory and ledger metrics">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          <MetricCard
            label="Inventory Value"
            value={formatPKR(data.totalInventoryValue)}
            meta={`${data.totalMedicinesInStock} medicines in stock`}
            onClick={() => onNavigate('inventory')}
          />
          <MetricCard
            label="Low-Stock Alerts"
            value={String(data.lowStockCount)}
            meta={`${data.outOfStockCount} out of stock`}
            tone={data.lowStockCount > 0 ? 'warn' : 'default'}
            onClick={() => onNavigate('inventory')}
          />
          <MetricCard
            label="Expiry Alerts"
            value={`${data.expiredCount} / ${data.nearExpiryCount}`}
            meta="Expired · Near expiry"
            tone={data.expiredCount > 0 ? 'danger' : data.nearExpiryCount > 0 ? 'warn' : 'default'}
            onClick={() => onNavigate('expiry')}
          />
          <MetricCard
            label="Supplier Payables"
            value={formatPKR(data.totalSupplierPayables)}
            meta={`${data.totalSuppliers} pharma suppliers`}
            tone={data.totalSupplierPayables > 0 ? 'warn' : 'default'}
            onClick={() => onNavigate('supplier_accounts')}
          />
          <MetricCard
            label="Cash Balance"
            value={formatPKR(data.dailyCashBalance)}
            meta={`Receivables: ${formatPKR(data.totalCustomerReceivables)}`}
            onClick={() => onNavigate('cash')}
          />
        </div>
      </section>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#dce5e0] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0f2a1f]">7-Day Sales, Purchases &amp; Profit</h2>
              <p className="text-xs text-[#4b6157]">Daily operational trend in PKR</p>
            </div>
            <button type="button" onClick={() => onNavigate('reports')} className="text-xs font-medium text-[#0d7a52] hover:underline inline-flex items-center gap-1">
              Full Reports <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.salesTrend} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d7a52" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0d7a52" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6eeea" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#4b6157' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#4b6157' }} axisLine={false} tickLine={false} width={54} />
                <Tooltip
                  formatter={(v) => formatPKR(Number(v ?? 0))}
                  contentStyle={{ borderRadius: 6, border: '1px solid #dce5e0', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="sales" name="Sales" stroke="#0d7a52" strokeWidth={2} fill="url(#gradSales)" />
                <Area type="monotone" dataKey="profit" name="Gross Profit" stroke="#16a34a" strokeWidth={2} fill="url(#gradProfit)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#dce5e0] rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0f2a1f]">Top Categories</h2>
            <p className="text-xs text-[#4b6157]">Revenue by medicine group</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categorySales} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6eeea" horizontal={false} />
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={108}
                  tick={{ fontSize: 11, fill: '#354c42' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v) => formatPKR(Number(v ?? 0))}
                  contentStyle={{ borderRadius: 6, border: '1px solid #dce5e0', fontSize: 12 }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#0d7a52" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Actionable Alerts Row */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#dce5e0]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#b45309]" />
              <h3 className="text-sm font-semibold text-[#0f2a1f]">Expiry &amp; Near-Expiry Watchlist</h3>
            </div>
            <button type="button" onClick={() => onNavigate('expiry')} className="text-xs font-medium text-[#0d7a52] hover:underline">
              Manage Expiry
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] text-[#4b6157] text-left border-b border-[#dce5e0]">
                  <th className="py-2.5 px-4 font-medium">Medicine</th>
                  <th className="py-2.5 px-3 font-medium">Batch</th>
                  <th className="py-2.5 px-3 font-medium">Expiry</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {data.expiringBatches.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#4b6157]">No expired or near-expiry batches.</td>
                  </tr>
                ) : (
                  data.expiringBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-[#f9fcfa]">
                      <td className="py-2.5 px-4 font-medium text-[#0f2a1f]">{b.medicineName}</td>
                      <td className="py-2.5 px-3 font-mono text-[#4b6157]">{b.batchNumber}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{formatDatePK(b.expiryDate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.quantityUnits}</td>
                      <td className="py-2.5 px-4 text-right">
                        <StatusText
                          label={b.status === 'expired' ? 'Expired' : b.status.replace('expiring_', '≤ ') + 'd'}
                          tone={b.status === 'expired' ? 'danger' : 'warn'}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#dce5e0]">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#0d7a52]" />
              <h3 className="text-sm font-semibold text-[#0f2a1f]">Low-Stock Medicines</h3>
            </div>
            <button type="button" onClick={() => onNavigate('purchases')} className="text-xs font-medium text-[#0d7a52] hover:underline">
              Order Stock
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] text-[#4b6157] text-left border-b border-[#dce5e0]">
                  <th className="py-2.5 px-4 font-medium">Medicine</th>
                  <th className="py-2.5 px-3 font-medium">Generic</th>
                  <th className="py-2.5 px-3 font-medium text-right">Valid Stock</th>
                  <th className="py-2.5 px-4 font-medium text-right">Minimum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {data.lowStockMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[#4b6157]">All medicines are above minimum stock levels.</td>
                  </tr>
                ) : (
                  data.lowStockMedicines.map((m) => (
                    <tr key={m.id} className="hover:bg-[#f9fcfa]">
                      <td className="py-2.5 px-4 font-medium text-[#0f2a1f]">{m.name}</td>
                      <td className="py-2.5 px-3 text-[#4b6157] truncate max-w-[140px]">{m.genericName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#b91c1c]">
                        {m.validStock} {m.sellingUnit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4b6157]">{m.minStockLevel}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Activity Tables */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#dce5e0]">
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Recent Sales</h3>
            <button type="button" onClick={() => onNavigate('sales')} className="text-xs font-medium text-[#0d7a52] hover:underline">View all</button>
          </div>
          <div className="divide-y divide-[#eef3f0]">
            {data.recentSales.map((s) => (
              <div key={s.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-[#0f2a1f]">{s.invoiceNumber}</p>
                  <p className="text-[#4b6157] truncate">{s.customerName} · {s.paymentMethod}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono tabular-nums font-semibold text-[#0f2a1f]">{formatPKR(s.totalAmount)}</p>
                  <p className="text-[11px] text-[#60776c]">{formatDatePK(s.saleDate)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#dce5e0]">
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Recent Purchases</h3>
            <button type="button" onClick={() => onNavigate('purchases')} className="text-xs font-medium text-[#0d7a52] hover:underline">View all</button>
          </div>
          <div className="divide-y divide-[#eef3f0]">
            {data.recentPurchases.map((p) => (
              <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-[#0f2a1f]">{p.invoiceNumber}</p>
                  <p className="text-[#4b6157] truncate">{p.supplierName}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono tabular-nums font-semibold text-[#0f2a1f]">{formatPKR(p.totalAmount)}</p>
                  <p className="text-[11px] text-[#60776c]">Paid {formatPKR(p.paidAmount)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#dce5e0]">
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Recent Supplier Payments</h3>
            <button type="button" onClick={() => onNavigate('supplier_accounts')} className="text-xs font-medium text-[#0d7a52] hover:underline">Ledgers</button>
          </div>
          <div className="divide-y divide-[#eef3f0]">
            {data.recentPayments.length === 0 ? (
              <p className="p-5 text-xs text-[#4b6157] text-center">No payments recorded yet.</p>
            ) : (
              data.recentPayments.map((pay) => (
                <div key={pay.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#0f2a1f] truncate">{pay.supplierName}</p>
                    <p className="font-mono text-[#4b6157]">{pay.referenceNumber} · {pay.paymentMethod || 'Cash'}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums font-semibold text-[#095c3e]">{formatPKR(pay.debit)}</p>
                    <p className="text-[11px] text-[#60776c]">{formatDatePK(pay.entryDate)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="button" onClick={() => onNavigate('pos')} className={btnPrimary}>
          <ReceiptText className="w-4 h-4" />
          Open Barcode POS
        </button>
        <button type="button" onClick={() => onNavigate('purchases')} className={btnSecondary}>
          Record Purchase (Stock In)
        </button>
        <button type="button" onClick={() => onNavigate('supplier_accounts')} className={btnSecondary}>
          Supplier Ledgers
        </button>
      </div>
    </div>
  );
};
