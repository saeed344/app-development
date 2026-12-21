import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Printer } from 'lucide-react';
import { computePurchaseTotals, formatDatePK, formatPKR, getTodayKarachi } from '../utils/pharmacy';
import { apiRequest, btnPrimary, btnSecondary, FieldLabel, inputCls, Modal, StatusText } from './shared';
import type { Medicine, Supplier } from '../types/pharmacy';

interface DraftLine {
  key: string;
  medicineId: number;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  quantityPacks: number;
  purchasePricePerPack: number;
  retailPricePerUnit: number;
  discountAmount: number;
  taxAmount: number;
}

interface Props {
  medicines: Medicine[];
  suppliers: Supplier[];
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
  canCreate: boolean;
}

export const PurchasesView: React.FC<Props> = ({ medicines, suppliers, onRefresh, onToast, canCreate }) => {
  const today = getTodayKarachi();
  const [purchases, setPurchases] = useState<any[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [viewPurchase, setViewPurchase] = useState<any | null>(null);
  const [supplierId, setSupplierId] = useState<number | ''>(suppliers[0]?.id ?? '');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [overallDiscount, setOverallDiscount] = useState('0');
  const [overallTax, setOverallTax] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadPurchases = async () => {
    try {
      const res = await apiRequest<{ purchases: any[] }>('/api/purchases');
      setPurchases(res.purchases);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load purchases', 'error');
    }
  };

  useEffect(() => {
    void loadPurchases();
  }, []);

  const addDraftLine = () => {
    const firstMed = medicines[0];
    if (!firstMed) return;
    setLines((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${prev.length}`,
        medicineId: firstMed.id,
        batchNumber: `B-${today.slice(2, 4)}${today.slice(5, 7)}-${prev.length + 1}`,
        mfgDate: today,
        expiryDate: '2028-12-31',
        quantityPacks: 10,
        purchasePricePerPack: Math.max(10, Math.round((firstMed.purchasePrice ?? 100) * Math.max(1, firstMed.unitsPerPack))),
        retailPricePerUnit: Math.max(10, Math.round(firstMed.retailPrice ?? 120)),
        discountAmount: 0,
        taxAmount: 0,
      },
    ]);
  };

  const totals = useMemo(
    () =>
      computePurchaseTotals(
        lines.map((l) => ({
          quantityPacks: l.quantityPacks,
          purchasePricePerPack: l.purchasePricePerPack,
          discountAmount: l.discountAmount,
          taxAmount: l.taxAmount,
        })),
        Number(overallDiscount) || 0,
        Number(overallTax) || 0,
        Number(paidAmount) || 0,
      ),
    [lines, overallDiscount, overallTax, paidAmount],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { onToast('Please select a supplier.', 'warning'); return; }
    if (lines.length === 0) { onToast('Add at least one medicine line item.', 'warning'); return; }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ purchase: { invoiceNumber: string } }>('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(supplierId),
          supplierInvoiceNumber,
          purchaseDate,
          overallDiscount: Number(overallDiscount) || 0,
          overallTax: Number(overallTax) || 0,
          paidAmount: Number(paidAmount) || 0,
          paymentMethod,
          notes,
          items: lines.map((l) => ({
            medicineId: l.medicineId,
            batchNumber: l.batchNumber.trim(),
            mfgDate: l.mfgDate,
            expiryDate: l.expiryDate,
            quantityPacks: Number(l.quantityPacks),
            purchasePricePerPack: Number(l.purchasePricePerPack),
            retailPricePerUnit: Number(l.retailPricePerUnit),
            discountAmount: Number(l.discountAmount) || 0,
            taxAmount: Number(l.taxAmount) || 0,
          })),
        }),
      });
      setShowNew(false);
      setLines([]);
      setSupplierInvoiceNumber('');
      setPaidAmount('0');
      setOverallDiscount('0');
      setOverallTax('0');
      setNotes('');
      await loadPurchases();
      onRefresh();
      onToast(`Purchase ${res.purchase.invoiceNumber} confirmed — stock & supplier ledger updated.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record purchase', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#4b6157]">
            Confirming a purchase atomically creates/updates medicine batches, logs stock movements, and posts to the supplier ledger.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setSupplierId(suppliers[0]?.id ?? '');
              if (lines.length === 0) addDraftLine();
              setShowNew(true);
            }}
            className={btnPrimary}
          >
            <Plus className="w-4 h-4" />
            New Purchase (Stock In)
          </button>
        )}
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-3 px-4 font-medium">Purchase #</th>
                <th className="py-3 px-3 font-medium">Supplier / Invoice</th>
                <th className="py-3 px-3 font-medium">Date</th>
                <th className="py-3 px-3 font-medium text-right">Total</th>
                <th className="py-3 px-3 font-medium text-right">Paid</th>
                <th className="py-3 px-3 font-medium text-right">Payable</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {purchases.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-[#4b6157]">No purchases recorded yet.</td></tr>
              ) : (
                purchases.map((p) => {
                  const due = Math.max(0, Number(p.totalAmount) - Number(p.paidAmount));
                  return (
                    <tr key={p.id} className="hover:bg-[#f9fcfa]">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0f2a1f]">{p.invoiceNumber}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#0f2a1f]">{p.supplierName}</div>
                        <div className="text-[#4b6157] font-mono">Inv: {p.supplierInvoiceNumber || '-'} · {p.items?.length ?? 0} item(s)</div>
                      </td>
                      <td className="py-3 px-3 font-mono">{formatDatePK(p.purchaseDate)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">{formatPKR(p.totalAmount)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#095c3e]">{formatPKR(p.paidAmount)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <StatusText label={due > 0 ? formatPKR(due) : 'Settled'} tone={due > 0 ? 'warn' : 'ok'} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={() => setViewPurchase(p)} className="text-[#0d7a52] font-semibold hover:underline">
                          View / Print
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Purchase Invoice Modal */}
      {showNew && (
        <Modal
          title="Record Medicine Purchase (Stock In)"
          subtitle="Supports multiple items, partial payments, credit purchases, and advance payments"
          onClose={() => setShowNew(false)}
          size="xl"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-4 gap-3">
              <FieldLabel label="Supplier / Company" required>
                <select required value={supplierId} onChange={(e) => setSupplierId(Number(e.target.value))} className={inputCls}>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.companyName}</option>)}
                </select>
              </FieldLabel>
              <FieldLabel label="Supplier Invoice #">
                <input value={supplierInvoiceNumber} onChange={(e) => setSupplierInvoiceNumber(e.target.value)} className={`${inputCls} font-mono`} placeholder="e.g. ABC-88415" />
              </FieldLabel>
              <FieldLabel label="Purchase Date">
                <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Payment Method">
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={inputCls}>
                  <option>Bank Transfer</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                  <option>Credit</option>
                </select>
              </FieldLabel>
            </div>

            <div className="border border-[#dce5e0] rounded-lg overflow-hidden">
              <div className="bg-[#f6f9f7] px-3 py-2 flex items-center justify-between border-b border-[#dce5e0]">
                <span className="text-xs font-semibold text-[#0f2a1f]">Invoice Items</span>
                <button type="button" onClick={addDraftLine} className="text-xs font-semibold text-[#0d7a52] hover:underline inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add Item Row
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#4b6157] border-b border-[#dce5e0]">
                      <th className="py-2 px-2">Medicine</th>
                      <th className="py-2 px-2">Batch #</th>
                      <th className="py-2 px-2">Expiry</th>
                      <th className="py-2 px-2 w-20">Packs</th>
                      <th className="py-2 px-2 w-24">Cost/Pack</th>
                      <th className="py-2 px-2 w-24">Retail/Unit</th>
                      <th className="py-2 px-2 text-right">Line Total</th>
                      <th className="py-2 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef3f0]">
                    {lines.map((l) => (
                      <tr key={l.key}>
                        <td className="p-2 min-w-[160px]">
                          <select
                            value={l.medicineId}
                            onChange={(e) => {
                              const mid = Number(e.target.value);
                              setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, medicineId: mid } : x)));
                            }}
                            className={`${inputCls} py-1.5 text-xs`}
                          >
                            {medicines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <input
                            required
                            value={l.batchNumber}
                            onChange={(e) => setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, batchNumber: e.target.value } : x)))}
                            className={`${inputCls} py-1.5 text-xs font-mono`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            required
                            type="date"
                            value={l.expiryDate}
                            onChange={(e) => setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, expiryDate: e.target.value } : x)))}
                            className={`${inputCls} py-1.5 text-xs`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            required
                            type="number"
                            min={1}
                            value={l.quantityPacks}
                            onChange={(e) => setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, quantityPacks: Math.max(1, Number(e.target.value) || 1) } : x)))}
                            className={`${inputCls} py-1.5 text-xs font-mono text-right`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            required
                            type="number"
                            min={1}
                            step="0.01"
                            value={l.purchasePricePerPack}
                            onChange={(e) => setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, purchasePricePerPack: Math.max(0, Number(e.target.value) || 0) } : x)))}
                            className={`${inputCls} py-1.5 text-xs font-mono text-right`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            required
                            type="number"
                            min={1}
                            step="0.01"
                            value={l.retailPricePerUnit}
                            onChange={(e) => setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, retailPricePerUnit: Math.max(0, Number(e.target.value) || 0) } : x)))}
                            className={`${inputCls} py-1.5 text-xs font-mono text-right`}
                          />
                        </td>
                        <td className="p-2 text-right font-mono tabular-nums font-semibold">
                          {formatPKR(l.quantityPacks * l.purchasePricePerPack)}
                        </td>
                        <td className="p-2">
                          <button type="button" onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} className="text-[#60776c] hover:text-[#b91c1c]">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <div className="grid grid-cols-3 gap-2.5">
                <FieldLabel label="Discount (Rs.)">
                  <input type="number" min={0} value={overallDiscount} onChange={(e) => setOverallDiscount(e.target.value)} className={`${inputCls} font-mono text-right`} />
                </FieldLabel>
                <FieldLabel label="Tax (Rs.)">
                  <input type="number" min={0} value={overallTax} onChange={(e) => setOverallTax(e.target.value)} className={`${inputCls} font-mono text-right`} />
                </FieldLabel>
                <FieldLabel label="Paid Now (Rs.)">
                  <input type="number" min={0} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className={`${inputCls} font-mono text-right`} />
                </FieldLabel>
              </div>
              <div className="bg-[#f6f9f7] border border-[#dce5e0] rounded-md p-3 text-xs space-y-1">
                <div className="flex justify-between"><span>Subtotal</span><span className="font-mono tabular-nums">{formatPKR(totals.subtotal)}</span></div>
                <div className="flex justify-between font-bold text-sm"><span>Grand Total</span><span className="font-mono tabular-nums text-[#0f2a1f]">{formatPKR(totals.totalAmount)}</span></div>
                <div className="flex justify-between text-[#b45309] font-semibold"><span>Remaining Payable</span><span className="font-mono tabular-nums">{formatPKR(totals.remainingPayable)}</span></div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowNew(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" disabled={submitting} className={btnPrimary}>
                {submitting ? 'Confirming…' : 'Confirm Purchase & Update Stock'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Printable Purchase Invoice Modal */}
      {viewPurchase && (
        <Modal title={`Purchase Invoice ${viewPurchase.invoiceNumber}`} onClose={() => setViewPurchase(null)} size="lg">
          <div className="no-print flex justify-end mb-4">
            <button type="button" onClick={() => window.print()} className={btnPrimary}>
              <Printer className="w-4 h-4" /> Print Invoice
            </button>
          </div>
          <div id="printable-area" className="bg-white border border-[#dce5e0] rounded-md p-5 text-xs space-y-4">
            <div className="flex justify-between border-b border-[#dce5e0] pb-3">
              <div>
                <h4 className="text-base font-bold">AHMAD MEDICAL STORE — NAWAGAI</h4>
                <p className="text-[#4b6157]">Goods Received Note / Purchase Invoice</p>
              </div>
              <div className="text-right font-mono">
                <p className="font-bold">{viewPurchase.invoiceNumber}</p>
                <p>Date: {formatDatePK(viewPurchase.purchaseDate)}</p>
              </div>
            </div>
            <div className="flex justify-between">
              <div><span className="text-[#4b6157]">Supplier: </span><strong>{viewPurchase.supplierName}</strong></div>
              <div className="font-mono">Supplier Ref: {viewPurchase.supplierInvoiceNumber || '-'}</div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left">
                  <th className="py-2 px-3">Medicine</th>
                  <th className="py-2 px-2">Batch</th>
                  <th className="py-2 px-2">Expiry</th>
                  <th className="py-2 px-2 text-right">Packs</th>
                  <th className="py-2 px-2 text-right">Units In</th>
                  <th className="py-2 px-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {(viewPurchase.items ?? []).map((it: any) => (
                  <tr key={it.id}>
                    <td className="py-2 px-3 font-medium">{it.medicineName}</td>
                    <td className="py-2 px-2 font-mono">{it.batchNumber}</td>
                    <td className="py-2 px-2 font-mono">{formatDatePK(it.expiryDate)}</td>
                    <td className="py-2 px-2 text-right font-mono">{it.quantityPacks}</td>
                    <td className="py-2 px-2 text-right font-mono">{it.unitsAdded} {it.sellingUnit}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatPKR(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="text-right space-y-1 pt-2 border-t border-[#dce5e0]">
              <p>Total: <strong className="font-mono">{formatPKR(viewPurchase.totalAmount)}</strong></p>
              <p>Paid: <strong className="font-mono text-[#095c3e]">{formatPKR(viewPurchase.paidAmount)}</strong></p>
              <p>Balance Due: <strong className="font-mono text-[#b45309]">{formatPKR(Math.max(0, Number(viewPurchase.totalAmount) - Number(viewPurchase.paidAmount)))}</strong></p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
