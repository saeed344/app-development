import React, { useEffect, useState } from 'react';
import { Plus, BookOpen, Download, Printer, Banknote } from 'lucide-react';
import { formatDatePK, formatPKR, getTodayKarachi } from '../utils/pharmacy';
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
import type { Supplier } from '../types/pharmacy';

interface Props {
  suppliers: Supplier[];
  initialTab?: 'directory' | 'ledger';
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
  canManage: boolean;
  canPay: boolean;
}

export const SuppliersView: React.FC<Props> = ({
  suppliers,
  initialTab = 'directory',
  onRefresh,
  onToast,
  canManage,
  canPay,
}) => {
  const [selectedSupId, setSelectedSupId] = useState<number | null>(
    initialTab === 'ledger' && suppliers[0] ? suppliers[0].id : null,
  );
  const [ledgerData, setLedgerData] = useState<any | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showPay, setShowPay] = useState(false);

  const [supForm, setSupForm] = useState({
    companyName: '',
    distributorName: '',
    contactPerson: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    ntn: '',
    openingBalance: '0',
    paymentTerms: 'Net 30 Days',
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    amount: '',
    entryType: 'payment' as 'payment' | 'advance' | 'debit_adjustment' | 'credit_adjustment',
    entryDate: getTodayKarachi(),
    paymentMethod: 'Cash',
    referenceNumber: '',
    description: '',
  });

  const loadLedger = async (id: number, from = dateFrom, to = dateTo) => {
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const data = await apiRequest(`/api/suppliers/${id}/ledger?${qs.toString()}`);
      setLedgerData(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load supplier ledger', 'error');
    }
  };

  useEffect(() => {
    if (initialTab === 'ledger' && !selectedSupId && suppliers[0]) {
      setSelectedSupId(suppliers[0].id);
    }
  }, [initialTab, suppliers, selectedSupId]);

  useEffect(() => {
    if (selectedSupId) {
      void loadLedger(selectedSupId);
    } else {
      setLedgerData(null);
    }
  }, [selectedSupId]);

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          ...supForm,
          openingBalance: Number(supForm.openingBalance) || 0,
        }),
      });
      setShowAdd(false);
      setSupForm({
        companyName: '',
        distributorName: '',
        contactPerson: '',
        phone: '',
        whatsapp: '',
        email: '',
        address: '',
        ntn: '',
        openingBalance: '0',
        paymentTerms: 'Net 30 Days',
        notes: '',
      });
      onRefresh();
      onToast('Pharmaceutical supplier added', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add supplier', 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupId) return;
    try {
      await apiRequest(`/api/suppliers/${selectedSupId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          amount: Number(payForm.amount),
        }),
      });
      setShowPay(false);
      setPayForm({
        amount: '',
        entryType: 'payment',
        entryDate: getTodayKarachi(),
        paymentMethod: 'Cash',
        referenceNumber: '',
        description: '',
      });
      await loadLedger(selectedSupId);
      onRefresh();
      onToast('Supplier ledger entry recorded permanently', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record payment', 'error');
    }
  };

  const totalPayables = suppliers.reduce((s, x) => s + (x.outstandingBalance ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4">
          <p className="text-xs text-[#4b6157]">Total Pharma Companies / Suppliers</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0f2a1f] mt-1">{suppliers.length}</p>
        </div>
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4">
          <p className="text-xs text-[#4b6157]">Total Purchases Billed</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0f2a1f] mt-1">
            {formatPKR(suppliers.reduce((s, x) => s + (x.totalPurchases ?? 0), 0))}
          </p>
        </div>
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4">
          <p className="text-xs text-[#4b6157]">Total Outstanding Payable</p>
          <p className={`text-xl font-bold font-mono tabular-nums mt-1 ${totalPayables > 0 ? 'text-[#b45309]' : 'text-[#095c3e]'}`}>
            {formatPKR(totalPayables)}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Supplier List */}
        <div className={`${selectedSupId ? 'lg:col-span-5' : 'lg:col-span-12'} bg-white border border-[#dce5e0] rounded-lg overflow-hidden`}>
          <div className="px-4 py-3.5 border-b border-[#dce5e0] flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0f2a1f]">Pharmaceutical Companies &amp; Distributors</h3>
            {canManage && (
              <button type="button" onClick={() => setShowAdd(true)} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add Company
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                  <th className="py-2.5 px-4 font-medium">Company / Contact</th>
                  {!selectedSupId && <th className="py-2.5 px-3 font-medium">Phone · Terms</th>}
                  {!selectedSupId && <th className="py-2.5 px-3 font-medium text-right">Purchases</th>}
                  {!selectedSupId && <th className="py-2.5 px-3 font-medium text-right">Paid</th>}
                  <th className="py-2.5 px-4 font-medium text-right">Outstanding</th>
                  <th className="py-2.5 px-4 font-medium text-right">Ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {suppliers.map((s) => {
                  const bal = s.outstandingBalance ?? 0;
                  const active = selectedSupId === s.id;
                  return (
                    <tr key={s.id} className={active ? 'bg-[#effaf4]' : 'hover:bg-[#f9fcfa]'}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0f2a1f]">{s.companyName}</div>
                        <div className="text-[#4b6157]">{s.distributorName || s.contactPerson || '-'}</div>
                      </td>
                      {!selectedSupId && (
                        <td className="py-3 px-3 text-[#4b6157]">
                          <div className="font-mono">{s.phone}</div>
                          <div>{s.paymentTerms}</div>
                        </td>
                      )}
                      {!selectedSupId && (
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPKR(s.totalPurchases ?? 0)}</td>
                      )}
                      {!selectedSupId && (
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#095c3e]">{formatPKR(s.totalPayments ?? 0)}</td>
                      )}
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        <StatusText label={formatPKR(bal)} tone={bal > 0 ? 'warn' : 'ok'} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSupId(s.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0d7a52] hover:underline"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Company Immutable Ledger Statement */}
        {selectedSupId && ledgerData && (
          <div className="lg:col-span-7 bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
            <div id="printable-area">
              <div className="px-5 py-4 border-b border-[#dce5e0] flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#0f2a1f]">{ledgerData.supplier.companyName}</h3>
                  <p className="text-xs text-[#4b6157]">
                    {ledgerData.supplier.distributorName} · {ledgerData.supplier.phone} · NTN: {ledgerData.supplier.ntn || '-'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#4b6157]">Computed Balance Due</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#b45309]">
                    {formatPKR(ledgerData.outstandingBalance)}
                  </p>
                </div>
              </div>

              <div className="no-print px-5 py-3 bg-[#f9fcfa] border-b border-[#dce5e0] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={`${inputCls} py-1.5 text-xs w-auto`} />
                  <span className="text-xs text-[#4b6157]">to</span>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${inputCls} py-1.5 text-xs w-auto`} />
                  <button type="button" onClick={() => loadLedger(selectedSupId, dateFrom, dateTo)} className={`${btnSecondary} py-1.5 text-xs`}>
                    Filter
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `ledger_${ledgerData.supplier.companyName.replace(/\s+/g, '_')}.csv`,
                        ['Date', 'Type', 'Reference', 'Description', 'Credit (Billed)', 'Debit (Paid/Return)', 'Running Balance'],
                        ledgerData.entries.map((e: any) => [
                          formatDatePK(e.entryDate),
                          e.entryType,
                          e.referenceNumber,
                          e.description,
                          e.credit,
                          e.debit,
                          e.runningBalance,
                        ]),
                      )
                    }
                    className={`${btnSecondary} py-1.5 text-xs`}
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button type="button" onClick={() => window.print()} className={`${btnSecondary} py-1.5 text-xs`}>
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                  {canPay && (
                    <button type="button" onClick={() => setShowPay(true)} className={`${btnPrimary} py-1.5 text-xs`}>
                      <Banknote className="w-3.5 h-3.5" /> Record Payment
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                      <th className="py-2.5 px-4 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium">Reference / Details</th>
                      <th className="py-2.5 px-3 font-medium text-right">Billed (Cr)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Paid/Ret (Dr)</th>
                      <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef3f0]">
                    {ledgerData.entries.length === 0 ? (
                      <tr><td colSpan={5} className="py-8 text-center text-[#4b6157]">No ledger transactions found.</td></tr>
                    ) : (
                      ledgerData.entries.map((entry: any) => (
                        <tr key={entry.id} className="hover:bg-[#f9fcfa]">
                          <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">{formatDatePK(entry.entryDate)}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-semibold text-[#0f2a1f]">
                              {entry.referenceNumber} · <span className="font-sans font-normal capitalize text-[#4b6157]">{entry.entryType.replace('_', ' ')}</span>
                            </div>
                            <div className="text-[#4b6157]">{entry.description}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {Number(entry.credit) > 0 ? formatPKR(entry.credit) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#095c3e]">
                            {Number(entry.debit) > 0 ? formatPKR(entry.debit) : '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0f2a1f]">
                            {formatPKR(entry.runningBalance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#f6f9f7] border-t border-[#dce5e0] font-semibold">
                      <td colSpan={2} className="py-2.5 px-4 text-right text-[#4b6157]">Ledger Totals</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(ledgerData.totalCredit)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#095c3e]">{formatPKR(ledgerData.totalDebit)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#b45309]">{formatPKR(ledgerData.outstandingBalance)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add Supplier Modal */}
      {showAdd && (
        <Modal title="Add Pharmaceutical Company / Supplier" onClose={() => setShowAdd(false)} size="lg">
          <form onSubmit={handleAddSupplier} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3.5">
              <FieldLabel label="Company Name" required>
                <input required value={supForm.companyName} onChange={(e) => setSupForm({ ...supForm, companyName: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Distributor Name">
                <input value={supForm.distributorName} onChange={(e) => setSupForm({ ...supForm, distributorName: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Contact Person">
                <input value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Phone Number" required>
                <input required value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className={inputCls} placeholder="+92 300 0000000" />
              </FieldLabel>
              <FieldLabel label="WhatsApp Number">
                <input value={supForm.whatsapp} onChange={(e) => setSupForm({ ...supForm, whatsapp: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Email">
                <input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="NTN / Registration #">
                <input value={supForm.ntn} onChange={(e) => setSupForm({ ...supForm, ntn: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Opening Balance (Rs.)">
                <input type="number" min={0} step="0.01" value={supForm.openingBalance} onChange={(e) => setSupForm({ ...supForm, openingBalance: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Payment Terms">
                <input value={supForm.paymentTerms} onChange={(e) => setSupForm({ ...supForm, paymentTerms: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Address">
                <input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className={inputCls} />
              </FieldLabel>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Supplier</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Record Supplier Payment / Adjustment Modal */}
      {showPay && ledgerData && (
        <Modal
          title={`Record Entry — ${ledgerData.supplier.companyName}`}
          subtitle="Ledger entries are immutable and update running balance automatically"
          onClose={() => setShowPay(false)}
          size="md"
        >
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3.5">
              <FieldLabel label="Entry Type" required>
                <select value={payForm.entryType} onChange={(e) => setPayForm({ ...payForm, entryType: e.target.value as any })} className={inputCls}>
                  <option value="payment">Payment (reduces payable)</option>
                  <option value="advance">Advance Payment</option>
                  <option value="debit_adjustment">Debit Adjustment (reduces payable)</option>
                  <option value="credit_adjustment">Credit Adjustment (increases payable)</option>
                </select>
              </FieldLabel>
              <FieldLabel label="Amount (Rs.)" required>
                <input required type="number" min={1} step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Date">
                <input type="date" value={payForm.entryDate} onChange={(e) => setPayForm({ ...payForm, entryDate: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Payment Method">
                <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className={inputCls}>
                  <option>Cash</option>
                  <option>Bank Transfer</option>
                  <option>Cheque</option>
                  <option>EasyPaisa</option>
                  <option>JazzCash</option>
                </select>
              </FieldLabel>
            </div>
            <FieldLabel label="Reference / Slip #">
              <input value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} className={`${inputCls} font-mono`} placeholder="Optional" />
            </FieldLabel>
            <FieldLabel label="Description / Note" required>
              <input required value={payForm.description} onChange={(e) => setPayForm({ ...payForm, description: e.target.value })} className={inputCls} placeholder="e.g., Installment payment to distributor" />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowPay(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Post to Ledger</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
