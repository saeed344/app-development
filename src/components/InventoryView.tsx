import React, { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, Download } from 'lucide-react';
import {
  classifyExpiryStatus,
  daysUntilExpiry,
  formatDatePK,
  formatPKR,
  getTodayKarachi,
  parseExpiryThresholds,
} from '../utils/pharmacy';
import {
  apiRequest,
  btnPrimary,
  btnSecondary,
  downloadCsv,
  FieldLabel,
  inputCls,
  Modal,
  StatusText,
} from './shared';
import type { Medicine, StoreSettings } from '../types/pharmacy';

export const InventoryView: React.FC<{
  medicines: Medicine[];
  settings: StoreSettings | null;
  mode: 'inventory' | 'expiry';
  canAdjust: boolean;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ medicines, settings, mode, canAdjust, onRefresh, onToast }) => {
  const today = getTodayKarachi();
  const thresholds = parseExpiryThresholds(settings?.expiryAlertDays);
  const [tab, setTab] = useState<'batches' | 'movements'>('batches');
  const [expiryFilter, setExpiryFilter] = useState<string>('all_alerts');
  const [movements, setMovements] = useState<any[]>([]);
  const [adjustBatch, setAdjustBatch] = useState<any | null>(null);
  const [adjType, setAdjType] = useState<'adjustment_in' | 'adjustment_out' | 'damaged' | 'expired'>('damaged');
  const [adjQty, setAdjQty] = useState('1');
  const [adjReason, setAdjReason] = useState('');

  useEffect(() => {
    if (mode === 'inventory' && tab === 'movements') {
      void apiRequest<{ movements: any[] }>('/api/stock-movements')
        .then((res) => setMovements(res.movements))
        .catch(() => {});
    }
  }, [mode, tab]);

  const allBatches = useMemo(() => {
    return medicines
      .flatMap((m) =>
        (m.batches ?? []).map((b) => {
          const status = classifyExpiryStatus(b.expiryDate, today, thresholds);
          return {
            ...b,
            medicineName: m.name,
            genericName: m.genericName,
            sellingUnit: m.sellingUnit,
            minStockLevel: m.minStockLevel,
            rackLocation: m.rackLocation,
            status,
            daysLeft: daysUntilExpiry(b.expiryDate, today),
            value: b.quantityUnits * Number(b.purchasePrice),
          };
        }),
      )
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [medicines, today, thresholds]);

  const filteredBatches = useMemo(() => {
    if (mode === 'inventory') return allBatches;
    return allBatches.filter((b) => {
      if (b.quantityUnits <= 0) return false;
      if (expiryFilter === 'all_alerts') return b.status !== 'valid';
      if (expiryFilter === 'expired') return b.status === 'expired';
      if (expiryFilter === '30') return b.daysLeft > 0 && b.daysLeft <= 30;
      if (expiryFilter === '60') return b.daysLeft > 0 && b.daysLeft <= 60;
      if (expiryFilter === '90') return b.daysLeft > 0 && b.daysLeft <= 90;
      if (expiryFilter === '180') return b.daysLeft > 0 && b.daysLeft <= 180;
      return true;
    });
  }, [allBatches, mode, expiryFilter]);

  const totalValuation = allBatches
    .filter((b) => b.status !== 'expired')
    .reduce((s, b) => s + b.value, 0);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    try {
      await apiRequest('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          batchId: adjustBatch.id,
          adjustmentType: adjType,
          quantityUnits: Number(adjQty),
          reason: adjReason,
        }),
      });
      setAdjustBatch(null);
      setAdjReason('');
      onRefresh();
      onToast('Stock adjustment logged and batch updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Adjustment failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {mode === 'inventory' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#effaf4] border border-[#d8f2e3] rounded-md">
            <button
              type="button"
              onClick={() => setTab('batches')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${tab === 'batches' ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157]'}`}
            >
              Batch-Wise Stock ({allBatches.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${tab === 'movements' ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157]'}`}
            >
              Stock Movement History
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#4b6157]">
              Active Stock Value: <strong className="font-mono text-[#0f2a1f]">{formatPKR(totalValuation)}</strong>
            </span>
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'ahmad_medical_inventory.csv',
                  ['Medicine', 'Batch', 'Expiry', 'Qty', 'Cost', 'Value', 'Status'],
                  filteredBatches.map((b) => [
                    b.medicineName,
                    b.batchNumber,
                    formatDatePK(b.expiryDate),
                    b.quantityUnits,
                    b.purchasePrice,
                    b.value,
                    b.status,
                  ]),
                )
              }
              className={btnSecondary}
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#effaf4] border border-[#d8f2e3] rounded-md w-fit">
          {[
            ['all_alerts', 'All Alerts'],
            ['expired', 'Expired'],
            ['30', '≤ 30 Days'],
            ['60', '≤ 60 Days'],
            ['90', '≤ 90 Days'],
            ['180', '≤ 180 Days'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setExpiryFilter(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${expiryFilter === k ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157]'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {mode === 'inventory' && tab === 'movements' ? (
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                  <th className="py-3 px-4 font-medium">Medicine · Batch</th>
                  <th className="py-3 px-3 font-medium">Movement</th>
                  <th className="py-3 px-3 font-medium text-right">Change</th>
                  <th className="py-3 px-3 font-medium text-right">After</th>
                  <th className="py-3 px-4 font-medium">Reference / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {movements.map((mv) => (
                  <tr key={mv.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#0f2a1f]">{mv.medicineName}</div>
                      <div className="font-mono text-[#4b6157]">{mv.batchNumber}</div>
                    </td>
                    <td className="py-2.5 px-3 capitalize text-[#4b6157]">{mv.movementType.replace('_', ' ')}</td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${mv.quantityChange > 0 ? 'text-[#095c3e]' : 'text-[#b91c1c]'}`}>
                      {mv.quantityChange > 0 ? `+${mv.quantityChange}` : mv.quantityChange}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{mv.balanceAfter}</td>
                    <td className="py-2.5 px-4 text-[#4b6157]">
                      <span className="font-mono text-[#0f2a1f]">{mv.referenceNumber}</span> · {mv.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                  <th className="py-3 px-4 font-medium">Medicine</th>
                  <th className="py-3 px-3 font-medium">Batch #</th>
                  <th className="py-3 px-3 font-medium">Expiry</th>
                  <th className="py-3 px-3 font-medium text-right">Qty</th>
                  <th className="py-3 px-3 font-medium text-right">Cost Value</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  {canAdjust && <th className="py-3 px-4 font-medium text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {filteredBatches.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-[#4b6157]">No batches match this filter.</td></tr>
                ) : (
                  filteredBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-[#f9fcfa]">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#0f2a1f]">{b.medicineName}</div>
                        <div className="text-[#4b6157]">{b.genericName} · Rack {b.rackLocation || '-'}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#354c42]">{b.batchNumber}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{formatDatePK(b.expiryDate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {b.quantityUnits} {b.sellingUnit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(b.value)}</td>
                      <td className="py-2.5 px-3">
                        <StatusText
                          label={
                            b.status === 'expired'
                              ? `Expired (${Math.abs(b.daysLeft)}d ago)`
                              : b.status === 'valid'
                                ? 'Valid'
                                : `${b.daysLeft}d remaining`
                          }
                          tone={b.status === 'expired' ? 'danger' : b.status === 'valid' ? 'ok' : 'warn'}
                        />
                      </td>
                      {canAdjust && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setAdjustBatch(b)}
                            className="inline-flex items-center gap-1 text-[#0d7a52] font-semibold hover:underline"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adjustBatch && (
        <Modal
          title={`Adjust Stock — ${adjustBatch.medicineName}`}
          subtitle={`Batch ${adjustBatch.batchNumber} · Current Qty: ${adjustBatch.quantityUnits}`}
          onClose={() => setAdjustBatch(null)}
          size="sm"
        >
          <form onSubmit={handleAdjust} className="space-y-4">
            <FieldLabel label="Adjustment Type">
              <select value={adjType} onChange={(e) => setAdjType(e.target.value as any)} className={inputCls}>
                <option value="damaged">Damaged Write-Off (-)</option>
                <option value="expired">Expired Removal (-)</option>
                <option value="adjustment_out">Manual Reduction (-)</option>
                <option value="adjustment_in">Manual Addition (+)</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Quantity Units" required>
              <input required type="number" min={1} value={adjQty} onChange={(e) => setAdjQty(e.target.value)} className={`${inputCls} font-mono`} />
            </FieldLabel>
            <FieldLabel label="Reason" required>
              <input required value={adjReason} onChange={(e) => setAdjReason(e.target.value)} className={inputCls} placeholder="e.g., Broken bottles or expired disposal" />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setAdjustBatch(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Adjustment</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
