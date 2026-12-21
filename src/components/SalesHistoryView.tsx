import React, { useEffect, useState } from 'react';
import { Search, Printer, RotateCcw, Ban, Plus } from 'lucide-react';
import { formatDatePK, formatPKR } from '../utils/pharmacy';
import {
  apiRequest,
  btnPrimary,
  btnSecondary,
  FieldLabel,
  inputCls,
  Modal,
  ReceiptPrintModal,
  StatusText,
  type PrintableSale,
} from './shared';
import type { Medicine, StoreSettings, Supplier } from '../types/pharmacy';

export const SalesHistoryView: React.FC<{
  settings: StoreSettings | null;
  isAdmin: boolean;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ settings, isAdmin, onRefresh, onToast }) => {
  const [sales, setSales] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [receiptSale, setReceiptSale] = useState<PrintableSale | null>(null);

  const load = async (q = search) => {
    try {
      const res = await apiRequest<{ sales: any[] }>(`/api/sales?q=${encodeURIComponent(q)}`);
      setSales(res.sales);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load sales', 'error');
    }
  };

  useEffect(() => {
    void load('');
  }, []);

  const handleCancel = async (s: any) => {
    try {
      await apiRequest(`/api/sales/${s.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by administrator from sales history' }),
      });
      onToast(`Sale ${s.invoiceNumber} cancelled and stock restored.`, 'success');
      await load();
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cancellation failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load(search);
        }}
        className="flex gap-2.5 max-w-md"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#60776c] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, customer, or YYYY-MM-DD…"
            className={`${inputCls} pl-9`}
          />
        </div>
        <button type="submit" className={btnSecondary}>Search</button>
      </form>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-3 px-4 font-medium">Invoice #</th>
                <th className="py-3 px-3 font-medium">Date</th>
                <th className="py-3 px-3 font-medium">Customer · Method</th>
                <th className="py-3 px-3 font-medium text-right">Total</th>
                <th className="py-3 px-3 font-medium text-right">Due</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {sales.map((s) => (
                <tr key={s.id} className="hover:bg-[#f9fcfa]">
                  <td className="py-3 px-4 font-mono font-semibold text-[#0f2a1f]">{s.invoiceNumber}</td>
                  <td className="py-3 px-3 font-mono">{formatDatePK(s.saleDate)}</td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-[#0f2a1f]">{s.customerName}</div>
                    <div className="text-[#4b6157]">{s.paymentMethod} · {s.items?.length ?? 0} item(s)</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">{formatPKR(s.totalAmount)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#b91c1c]">
                    {Number(s.dueAmount) > 0 ? formatPKR(s.dueAmount) : '-'}
                  </td>
                  <td className="py-3 px-3">
                    <StatusText
                      label={s.status === 'completed' ? 'Completed' : s.status === 'held' ? 'Held' : 'Cancelled'}
                      tone={s.status === 'completed' ? 'ok' : s.status === 'held' ? 'warn' : 'danger'}
                    />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button type="button" onClick={() => setReceiptSale(s)} className="text-[#0d7a52] font-semibold hover:underline inline-flex items-center gap-1">
                        <Printer className="w-3.5 h-3.5" /> Print
                      </button>
                      {isAdmin && s.status === 'completed' && (
                        <button type="button" onClick={() => handleCancel(s)} className="text-[#b91c1c] font-semibold hover:underline inline-flex items-center gap-1">
                          <Ban className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {receiptSale && <ReceiptPrintModal sale={receiptSale} settings={settings} onClose={() => setReceiptSale(null)} />}
    </div>
  );
};

export const SalesReturnsView: React.FC<{
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ onRefresh, onToast }) => {
  const [returns, setReturns] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState<number | ''>('');
  const [returnItemId, setReturnItemId] = useState<number | ''>('');
  const [qty, setQty] = useState('1');
  const [condition, setCondition] = useState<'resaleable' | 'damaged' | 'expired'>('resaleable');
  const [refundMethod, setRefundMethod] = useState('Cash');
  const [reason, setReason] = useState('');

  const load = async () => {
    try {
      const [retRes, salesRes] = await Promise.all([
        apiRequest<{ returns: any[] }>('/api/sales-returns'),
        apiRequest<{ sales: any[] }>('/api/sales'),
      ]);
      setReturns(retRes.returns);
      setSales(salesRes.sales.filter((s) => s.status === 'completed'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load sales returns', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const chosenSale = sales.find((s) => s.id === Number(selectedSaleId));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenSale || !returnItemId) return;
    try {
      await apiRequest('/api/sales-returns', {
        method: 'POST',
        body: JSON.stringify({
          saleId: chosenSale.id,
          refundMethod,
          reason,
          items: [{ saleItemId: Number(returnItemId), quantityUnits: Number(qty), condition }],
        }),
      });
      setShowNew(false);
      setReason('');
      await load();
      onRefresh();
      onToast('Sales return processed and refund recorded.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Return failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[#4b6157]">Inventory is restocked only when the returned medicine is verified resaleable and unexpired.</p>
        <button type="button" onClick={() => setShowNew(true)} className={btnPrimary}>
          <RotateCcw className="w-4 h-4" /> New Sales Return
        </button>
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-3 px-4 font-medium">Return #</th>
              <th className="py-3 px-3 font-medium">Original Invoice</th>
              <th className="py-3 px-3 font-medium">Date</th>
              <th className="py-3 px-3 font-medium">Reason · Condition</th>
              <th className="py-3 px-4 font-medium text-right">Refund</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {returns.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-[#4b6157]">No sales returns recorded yet.</td></tr>
            ) : (
              returns.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-[#0f2a1f]">{r.returnNumber}</td>
                  <td className="py-3 px-3 font-mono">{r.invoiceNumber} · {r.customerName}</td>
                  <td className="py-3 px-3 font-mono">{formatDatePK(r.returnDate)}</td>
                  <td className="py-3 px-3 text-[#4b6157]">
                    {r.reason} · {(r.items ?? []).map((it: any) => `${it.medicineName} (${it.restocked ? 'Restocked' : it.condition})`).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#b91c1c]">{formatPKR(r.totalRefund)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showNew && (
        <Modal title="Process Sales Return" onClose={() => setShowNew(false)}>
          <form onSubmit={handleCreate} className="space-y-4">
            <FieldLabel label="Original Sales Invoice" required>
              <select
                required
                value={selectedSaleId}
                onChange={(e) => {
                  const sid = Number(e.target.value);
                  setSelectedSaleId(sid);
                  const found = sales.find((s) => s.id === sid);
                  setReturnItemId(found?.items?.[0]?.id ?? '');
                }}
                className={inputCls}
              >
                <option value="">Select completed invoice</option>
                {sales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.invoiceNumber} — {s.customerName} ({formatPKR(s.totalAmount)})
                  </option>
                ))}
              </select>
            </FieldLabel>
            {chosenSale && (
              <FieldLabel label="Returned Medicine" required>
                <select required value={returnItemId} onChange={(e) => setReturnItemId(Number(e.target.value))} className={inputCls}>
                  {(chosenSale.items ?? []).map((it: any) => (
                    <option key={it.id} value={it.id}>
                      {it.medicineName} (Batch {it.batchNumber} · Sold {it.quantityUnits})
                    </option>
                  ))}
                </select>
              </FieldLabel>
            )}
            <div className="grid grid-cols-3 gap-3">
              <FieldLabel label="Qty" required>
                <input required type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Condition">
                <select value={condition} onChange={(e) => setCondition(e.target.value as any)} className={inputCls}>
                  <option value="resaleable">Resaleable (Restock)</option>
                  <option value="damaged">Damaged (No restock)</option>
                  <option value="expired">Expired (No restock)</option>
                </select>
              </FieldLabel>
              <FieldLabel label="Refund Method">
                <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className={inputCls}>
                  <option>Cash</option>
                  <option>Credit</option>
                  <option>Bank Transfer</option>
                </select>
              </FieldLabel>
            </div>
            <FieldLabel label="Return Reason" required>
              <input required value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="e.g., Doctor changed prescription" />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowNew(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Issue Return</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export const PurchaseReturnsView: React.FC<{
  suppliers: Supplier[];
  medicines: Medicine[];
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ suppliers, medicines, onRefresh, onToast }) => {
  const [returns, setReturns] = useState<any[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [supplierId, setSupplierId] = useState<number | ''>(suppliers[0]?.id ?? '');
  const [batchId, setBatchId] = useState<number | ''>('');
  const [qty, setQty] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');

  const allBatches = medicines.flatMap((m) =>
    (m.batches ?? [])
      .filter((b) => b.quantityUnits > 0)
      .map((b) => ({ ...b, medicineName: m.name })),
  );

  const load = async () => {
    try {
      const res = await apiRequest<{ returns: any[] }>('/api/purchase-returns');
      setReturns(res.returns);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load purchase returns', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || !batchId) return;
    try {
      await apiRequest('/api/purchase-returns', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(supplierId),
          reason,
          items: [{ batchId: Number(batchId), quantityUnits: Number(qty), unitCostPrice: Number(unitCost) }],
        }),
      });
      setShowNew(false);
      setReason('');
      await load();
      onRefresh();
      onToast('Purchase return recorded — stock reduced and supplier payable credited.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Purchase return failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[#4b6157]">Returning stock to a pharmaceutical supplier reduces inventory and debits their ledger balance.</p>
        <button
          type="button"
          onClick={() => {
            const first = allBatches[0];
            if (first) {
              setBatchId(first.id);
              setUnitCost(first.purchasePrice);
            }
            setShowNew(true);
          }}
          className={btnPrimary}
        >
          <Plus className="w-4 h-4" /> New Purchase Return
        </button>
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-3 px-4 font-medium">Return #</th>
              <th className="py-3 px-3 font-medium">Supplier</th>
              <th className="py-3 px-3 font-medium">Date</th>
              <th className="py-3 px-3 font-medium">Items / Reason</th>
              <th className="py-3 px-4 font-medium text-right">Ledger Debit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {returns.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-[#4b6157]">No purchase returns recorded yet.</td></tr>
            ) : (
              returns.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-[#0f2a1f]">{r.returnNumber}</td>
                  <td className="py-3 px-3 font-medium">{r.supplierName}</td>
                  <td className="py-3 px-3 font-mono">{formatDatePK(r.returnDate)}</td>
                  <td className="py-3 px-3 text-[#4b6157]">
                    {r.reason} · {(r.items ?? []).map((it: any) => `${it.medicineName} (${it.batchNumber} × ${it.quantityUnits})`).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#095c3e]">{formatPKR(r.totalAmount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showNew && (
        <Modal title="Record Purchase Return to Supplier" onClose={() => setShowNew(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FieldLabel label="Supplier / Company" required>
              <select required value={supplierId} onChange={(e) => setSupplierId(Number(e.target.value))} className={inputCls}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.companyName}</option>)}
              </select>
            </FieldLabel>
            <FieldLabel label="Medicine & Batch" required>
              <select
                required
                value={batchId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setBatchId(id);
                  const found = allBatches.find((b) => b.id === id);
                  if (found) setUnitCost(found.purchasePrice);
                }}
                className={inputCls}
              >
                {allBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.medicineName} — Batch {b.batchNumber} (Qty: {b.quantityUnits} · Exp {formatDatePK(b.expiryDate)})
                  </option>
                ))}
              </select>
            </FieldLabel>
            <div className="grid grid-cols-2 gap-3">
              <FieldLabel label="Quantity Units" required>
                <input required type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Cost Price / Unit (Rs.)" required>
                <input required type="number" min={0.01} step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className={`${inputCls} font-mono`} />
              </FieldLabel>
            </div>
            <FieldLabel label="Return Reason" required>
              <input required value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="e.g., Near-expiry return claim" />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowNew(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Submit Purchase Return</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
