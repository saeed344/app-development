import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, Search, Trash2, Plus, Minus, PauseCircle, PlayCircle, ShieldAlert, CheckCircle2 } from 'lucide-react';
import {
  computeSaleTotals,
  formatDatePK,
  formatPKR,
  getTodayKarachi,
  isBatchExpired,
  selectFefoBatches,
} from '../utils/pharmacy';
import {
  apiRequest,
  btnPrimary,
  btnSecondary,
  inputCls,
  ReceiptPrintModal,
  type PrintableSale,
} from './shared';
import type { Customer, Medicine, StoreSettings } from '../types/pharmacy';

interface CartItem {
  key: string;
  medicineId: number;
  name: string;
  genericName: string;
  sellingUnit: string;
  prescriptionRequired: boolean;
  batchId?: number;
  batchLabel: string;
  expiryDate: string;
  maxValidQty: number;
  quantityUnits: number;
  unitSalePrice: number;
  discountAmount: number;
}

interface Props {
  medicines: Medicine[];
  customers: Customer[];
  settings: StoreSettings | null;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}

export const PosView: React.FC<Props> = ({ medicines, customers, settings, onRefresh, onToast }) => {
  const today = getTodayKarachi();
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const [scanCode, setScanCode] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'Bank Transfer' | 'EasyPaisa' | 'JazzCash' | 'Credit'>('Cash');
  const [overallDiscount, setOverallDiscount] = useState<string>('0');
  const [taxPercent, setTaxPercent] = useState<string>(settings?.defaultTaxPercent ?? '0');
  const [amountReceived, setAmountReceived] = useState<string>('');
  const [rxVerified, setRxVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState<PrintableSale | null>(null);
  const [heldSales, setHeldSales] = useState<any[]>([]);
  const [showHeld, setShowHeld] = useState(false);

  useEffect(() => {
    scanInputRef.current?.focus();
    void loadHeldSales();
  }, []);

  const loadHeldSales = async () => {
    try {
      const res = await apiRequest<{ sales: any[] }>('/api/sales');
      setHeldSales(res.sales.filter((s) => s.status === 'held'));
    } catch {
      // silent
    }
  };

  const addMedicineToCart = (med: Medicine, specificBatchId?: number) => {
    const validBatches = (med.batches ?? [])
      .filter((b) => b.quantityUnits > 0 && !isBatchExpired(b.expiryDate, today))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    if (validBatches.length === 0) {
      const hasExpired = (med.batches ?? []).some((b) => b.quantityUnits > 0 && isBatchExpired(b.expiryDate, today));
      onToast(
        hasExpired
          ? `Cannot sell ${med.name}: only expired stock remains. Expired medicines are blocked.`
          : `${med.name} is out of stock.`,
        'error',
      );
      return;
    }

    const totalValidQty = validBatches.reduce((s, b) => s + b.quantityUnits, 0);
    const chosen = specificBatchId ? validBatches.find((b) => b.id === specificBatchId) ?? validBatches[0] : validBatches[0];

    const key = specificBatchId ? `${med.id}:${chosen.id}` : `${med.id}:fefo`;
    setCart((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        const nextQty = existing.quantityUnits + 1;
        if (nextQty > (specificBatchId ? chosen.quantityUnits : totalValidQty)) {
          onToast(`Only ${specificBatchId ? chosen.quantityUnits : totalValidQty} valid ${med.sellingUnit}(s) available for ${med.name}.`, 'warning');
          return prev;
        }
        return prev.map((it) => (it.key === key ? { ...it, quantityUnits: nextQty } : it));
      }

      const fefo = selectFefoBatches(
        validBatches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          purchasePrice: Number(b.purchasePrice),
          retailPrice: Number(b.retailPrice),
          quantityUnits: b.quantityUnits,
        })),
        1,
        today,
      );
      const firstAlloc = fefo.allocations[0];
      return [
        ...prev,
        {
          key,
          medicineId: med.id,
          name: med.name,
          genericName: med.genericName,
          sellingUnit: med.sellingUnit,
          prescriptionRequired: med.prescriptionRequired,
          batchId: specificBatchId ? chosen.id : undefined,
          batchLabel: specificBatchId ? chosen.batchNumber : `${firstAlloc?.batchNumber ?? chosen.batchNumber} (FEFO)`,
          expiryDate: specificBatchId ? chosen.expiryDate : firstAlloc?.expiryDate ?? chosen.expiryDate,
          maxValidQty: specificBatchId ? chosen.quantityUnits : totalValidQty,
          quantityUnits: 1,
          unitSalePrice: Number(specificBatchId ? chosen.retailPrice : firstAlloc?.unitSalePrice ?? chosen.retailPrice),
          discountAmount: 0,
        },
      ];
    });
  };

  // USB Barcode Scanner (keyboard wedge submits with Enter)
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanCode.trim();
    if (!code) return;
    const match = medicines.find(
      (m) => m.barcode.toLowerCase() === code.toLowerCase() || m.code.toLowerCase() === code.toLowerCase(),
    );
    if (match) {
      addMedicineToCart(match);
      setScanCode('');
      onToast(`Added ${match.name} to cart`, 'success');
    } else {
      onToast(`No medicine found for barcode "${code}".`, 'warning');
    }
    scanInputRef.current?.focus();
  };

  const filteredMeds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medicines
      .filter((m) => m.status === 'active')
      .filter((m) => {
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.genericName.toLowerCase().includes(q) ||
          m.brandName.toLowerCase().includes(q) ||
          m.barcode.toLowerCase().includes(q)
        );
      })
      .slice(0, 24);
  }, [medicines, searchQuery]);

  const hasRxItem = cart.some((it) => it.prescriptionRequired);
  const requireRx = settings?.requireRxConfirmation ?? true;

  const totals = useMemo(() => {
    const disc = Number(overallDiscount) || 0;
    const tax = Number(taxPercent) || 0;
    const rec = amountReceived === '' ? 0 : Number(amountReceived) || 0;
    return computeSaleTotals(
      cart.map((it) => ({
        quantityUnits: it.quantityUnits,
        unitSalePrice: it.unitSalePrice,
        discountAmount: it.discountAmount,
      })),
      disc,
      tax,
      rec,
      !!selectedCustomerId && (settings?.allowCreditSales ?? true),
    );
  }, [cart, overallDiscount, taxPercent, amountReceived, selectedCustomerId, settings]);

  const handleCheckout = async (status: 'completed' | 'held') => {
    if (cart.length === 0) {
      onToast('Add at least one medicine to the cart first.', 'warning');
      return;
    }
    if (status === 'completed' && hasRxItem && requireRx && !rxVerified) {
      onToast('Please confirm prescription verification for Rx-required medicines before completing the sale.', 'warning');
      return;
    }
    const receivedVal =
      status === 'held'
        ? 0
        : amountReceived === ''
          ? paymentMethod === 'Credit'
            ? 0
            : totals.grandTotal
          : Number(amountReceived) || 0;

    if (status === 'completed' && receivedVal < totals.grandTotal && !selectedCustomerId) {
      onToast('Select a registered customer to allow a credit balance, or enter the full amount received.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ sale: PrintableSale }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          overallDiscount: Number(overallDiscount) || 0,
          taxPercent: Number(taxPercent) || 0,
          amountReceived: receivedVal,
          paymentMethod,
          status,
          rxVerified,
          items: cart.map((it) => ({
            medicineId: it.medicineId,
            batchId: it.batchId,
            quantityUnits: it.quantityUnits,
            unitSalePrice: it.unitSalePrice,
            discountAmount: it.discountAmount,
          })),
        }),
      });
      setCart([]);
      setOverallDiscount('0');
      setAmountReceived('');
      setRxVerified(false);
      setSelectedCustomerId('');
      onRefresh();
      await loadHeldSales();
      if (status === 'completed') {
        setReceiptSale(res.sale);
        onToast(`Sale ${res.sale.invoiceNumber} completed`, 'success');
      } else {
        onToast(`Sale held as ${res.sale.invoiceNumber}`, 'success');
      }
      scanInputRef.current?.focus();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResumeHeld = async (held: any) => {
    const restored: CartItem[] = (held.items ?? []).map((it: any) => {
      const med = medicines.find((m) => m.id === it.medicineId);
      return {
        key: `${it.medicineId}:${it.batchId}`,
        medicineId: it.medicineId,
        name: it.medicineName,
        genericName: med?.genericName ?? '',
        sellingUnit: med?.sellingUnit ?? 'Unit',
        prescriptionRequired: med?.prescriptionRequired ?? false,
        batchId: it.batchId,
        batchLabel: it.batchNumber,
        expiryDate: med?.nearestExpiry ?? today,
        maxValidQty: med?.validStock ?? 100,
        quantityUnits: it.quantityUnits,
        unitSalePrice: Number(it.unitSalePrice),
        discountAmount: Number(it.discountAmount ?? 0),
      };
    });
    setCart(restored);
    setSelectedCustomerId(held.customerId ?? '');
    try {
      await apiRequest(`/api/sales/${held.id}/held`, { method: 'DELETE' });
      await loadHeldSales();
    } catch {
      // ignore
    }
    setShowHeld(false);
    onToast(`Resumed ${held.invoiceNumber}`, 'success');
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      {/* Left: Barcode Scanner & Product Selection */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4 space-y-3">
          <form onSubmit={handleBarcodeSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-[#0d7a52] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={scanInputRef}
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Scan barcode with USB scanner or type code & press Enter…"
                aria-label="Scan medicine barcode"
                className={`${inputCls} pl-9 font-mono`}
              />
            </div>
            <button type="submit" className={btnPrimary}>
              Scan / Add
            </button>
          </form>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#60776c] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by medicine name, generic formula, brand…"
                aria-label="Search medicines"
                className={`${inputCls} pl-9`}
              />
            </div>
            {heldSales.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHeld((v) => !v)}
                className={btnSecondary}
              >
                <PlayCircle className="w-4 h-4 text-[#0d7a52]" />
                Held ({heldSales.length})
              </button>
            )}
          </div>

          {showHeld && heldSales.length > 0 && (
            <div className="pt-2 border-t border-[#dce5e0] space-y-1.5">
              {heldSales.map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs bg-[#f6f9f7] px-3 py-2 rounded-md border border-[#dce5e0]">
                  <div>
                    <span className="font-mono font-semibold text-[#0f2a1f]">{h.invoiceNumber}</span>
                    <span className="text-[#4b6157] ml-2">{h.customerName} · {h.items?.length ?? 0} items · {formatPKR(h.totalAmount)}</span>
                  </div>
                  <button type="button" onClick={() => handleResumeHeld(h)} className="text-[#0d7a52] font-semibold hover:underline">
                    Resume
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Fast Tap / Select Medicine Grid */}
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#dce5e0] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Available Medicines (FEFO Sorted)</h3>
            <span className="text-xs text-[#4b6157]">{filteredMeds.length} items</span>
          </div>
          <div className="divide-y divide-[#eef3f0] max-h-[540px] overflow-y-auto">
            {filteredMeds.map((m) => {
              const validQty = m.validStock ?? 0;
              const expiredQty = m.expiredStock ?? 0;
              const out = validQty <= 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addMedicineToCart(m)}
                  disabled={out}
                  className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#effaf4]/70 disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#0f2a1f] truncate">{m.name}</span>
                      {m.prescriptionRequired && (
                        <span className="text-[11px] font-semibold text-[#b45309]">Rx</span>
                      )}
                    </div>
                    <p className="text-xs text-[#4b6157] truncate">
                      {m.genericName} · {m.rackLocation || 'Shelf -'} ·{' '}
                      <span className="font-mono">{m.barcode}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-sm font-semibold text-[#095c3e]">
                      {formatPKR(m.retailPrice ?? 0)}
                    </p>
                    <p className="text-[11px] text-[#4b6157] font-mono tabular-nums">
                      {out ? (
                        <span className="text-[#b91c1c] font-semibold">Out of stock</span>
                      ) : (
                        <>
                          {validQty} {m.sellingUnit} · Exp {formatDatePK(m.nearestExpiry)}
                        </>
                      )}
                      {expiredQty > 0 && <span className="text-[#b91c1c]"> · {expiredQty} exp</span>}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Cart & Payment Terminal */}
      <div className="lg:col-span-5 bg-white border border-[#dce5e0] rounded-lg overflow-hidden sticky top-4">
        <div className="px-4 py-3.5 border-b border-[#dce5e0] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Current Sale Cart</h3>
            <p className="text-[11px] text-[#4b6157]">{cart.reduce((s, i) => s + i.quantityUnits, 0)} unit(s) · FEFO batch selection</p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-medium text-[#b91c1c] hover:underline"
            >
              Clear cart
            </button>
          )}
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-[#eef3f0]">
          {cart.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-[#4b6157]">
              Scan a barcode or select a medicine on the left to begin billing.
            </div>
          ) : (
            cart.map((it) => (
              <div key={it.key} className="px-4 py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0f2a1f] truncate">
                      {it.name} {it.prescriptionRequired && <span className="text-[#b45309] text-[11px] font-semibold">Rx</span>}
                    </p>
                    <p className="text-[11px] font-mono text-[#4b6157]">
                      Batch {it.batchLabel} · Exp {formatDatePK(it.expiryDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${it.name}`}
                    onClick={() => setCart((prev) => prev.filter((c) => c.key !== it.key))}
                    className="p-1 text-[#60776c] hover:text-[#b91c1c]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center border border-[#cdd9d2] rounded-md overflow-hidden">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${it.name}`}
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c) => (c.key === it.key ? { ...c, quantityUnits: Math.max(1, c.quantityUnits - 1) } : c)),
                        )
                      }
                      className="px-2 py-1 hover:bg-[#effaf4]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={it.maxValidQty}
                      value={it.quantityUnits}
                      aria-label={`Quantity of ${it.name}`}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(it.maxValidQty, Number.parseInt(e.target.value, 10) || 1));
                        setCart((prev) => prev.map((c) => (c.key === it.key ? { ...c, quantityUnits: val } : c)));
                      }}
                      className="w-12 text-center text-xs font-mono tabular-nums py-1 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${it.name}`}
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c) =>
                            c.key === it.key
                              ? { ...c, quantityUnits: Math.min(it.maxValidQty, c.quantityUnits + 1) }
                              : c,
                          ),
                        )
                      }
                      className="px-2 py-1 hover:bg-[#effaf4]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#4b6157]">Disc:</span>
                    <input
                      type="number"
                      min={0}
                      value={it.discountAmount}
                      aria-label={`Discount for ${it.name}`}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setCart((prev) => prev.map((c) => (c.key === it.key ? { ...c, discountAmount: val } : c)));
                      }}
                      className="w-14 px-1.5 py-1 border border-[#cdd9d2] rounded text-right font-mono tabular-nums"
                    />
                  </div>

                  <div className="text-right font-mono tabular-nums text-xs font-semibold text-[#0f2a1f] min-w-[72px]">
                    {formatPKR(it.quantityUnits * it.unitSalePrice - it.discountAmount)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Billing Controls */}
        <div className="p-4 border-t border-[#dce5e0] bg-[#f9fcfa] space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#4b6157] mb-1">Customer</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value ? Number(e.target.value) : '')}
                className={inputCls}
              >
                <option value="">Walk-in Cash Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4b6157] mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className={inputCls}
              >
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="EasyPaisa">EasyPaisa</option>
                <option value="JazzCash">JazzCash</option>
                <option value="Credit">Credit Account</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#4b6157] mb-1">Invoice Disc (Rs.)</label>
              <input
                type="number"
                min={0}
                value={overallDiscount}
                onChange={(e) => setOverallDiscount(e.target.value)}
                className={`${inputCls} font-mono tabular-nums text-right`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4b6157] mb-1">Tax (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={taxPercent}
                onChange={(e) => setTaxPercent(e.target.value)}
                className={`${inputCls} font-mono tabular-nums text-right`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4b6157] mb-1">Received (Rs.)</label>
              <input
                type="number"
                min={0}
                placeholder={String(totals.grandTotal)}
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                className={`${inputCls} font-mono tabular-nums text-right`}
              />
            </div>
          </div>

          {hasRxItem && requireRx && (
            <label className="flex items-start gap-2.5 p-2.5 rounded-md bg-[#fffbeb] border border-[#fde68a] text-xs text-[#92400e] cursor-pointer">
              <input
                type="checkbox"
                checked={rxVerified}
                onChange={(e) => setRxVerified(e.target.checked)}
                className="mt-0.5 accent-[#0d7a52]"
              />
              <span>
                <ShieldAlert className="w-3.5 h-3.5 inline mr-1" />
                I confirm a valid prescription was verified for the Rx-required medicine(s) in this cart.
              </span>
            </label>
          )}

          <div className="pt-2 border-t border-[#dce5e0] space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-[#4b6157]">Subtotal</span>
              <span className="font-mono tabular-nums">{formatPKR(totals.subtotal)}</span>
            </div>
            {totals.totalDiscount > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4b6157]">Total Discount</span>
                <span className="font-mono tabular-nums text-[#095c3e]">-{formatPKR(totals.totalDiscount)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4b6157]">Tax</span>
                <span className="font-mono tabular-nums">{formatPKR(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-[#0f2a1f] pt-1.5 border-t border-[#dce5e0]">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums text-[#095c3e]">{formatPKR(totals.grandTotal)}</span>
            </div>
            {amountReceived !== '' && Number(amountReceived) >= totals.grandTotal && (
              <div className="flex justify-between font-semibold text-[#095c3e]">
                <span>Change Returned</span>
                <span className="font-mono tabular-nums">{formatPKR(totals.changeReturned)}</span>
              </div>
            )}
            {amountReceived !== '' && Number(amountReceived) < totals.grandTotal && (
              <div className="flex justify-between font-semibold text-[#b91c1c]">
                <span>Credit Due</span>
                <span className="font-mono tabular-nums">{formatPKR(totals.grandTotal - Number(amountReceived))}</span>
              </div>
            )}
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleCheckout('held')}
              disabled={submitting || cart.length === 0}
              className={`${btnSecondary} flex-1`}
            >
              <PauseCircle className="w-4 h-4" />
              Hold
            </button>
            <button
              type="button"
              onClick={() => handleCheckout('completed')}
              disabled={submitting || cart.length === 0}
              className={`${btnPrimary} flex-[2]`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Completing…' : 'Complete Sale'}
            </button>
          </div>
        </div>
      </div>

      {receiptSale && (
        <ReceiptPrintModal sale={receiptSale} settings={settings} onClose={() => setReceiptSale(null)} />
      )}
    </div>
  );
};
