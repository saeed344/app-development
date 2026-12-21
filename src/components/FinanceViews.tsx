import React, { useEffect, useState } from 'react';
import { Plus, BookOpen, Banknote } from 'lucide-react';
import { formatDatePK, formatPKR, getTodayKarachi } from '../utils/pharmacy';
import { apiRequest, btnPrimary, btnSecondary, FieldLabel, inputCls, Modal, StatusText } from './shared';
import type { Customer } from '../types/pharmacy';

export const CustomersView: React.FC<{
  customers: Customer[];
  initialLedgerMode?: boolean;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ customers, initialLedgerMode = false, onRefresh, onToast }) => {
  const [selectedId, setSelectedId] = useState<number | null>(
    initialLedgerMode && customers[0] ? customers[0].id : null,
  );
  const [ledger, setLedger] = useState<any | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', address: '', patientRef: '', notes: '' });
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');

  const loadLedger = async (id: number) => {
    try {
      const data = await apiRequest(`/api/customers/${id}/ledger`);
      setLedger(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load customer ledger', 'error');
    }
  };

  useEffect(() => {
    if (selectedId) void loadLedger(selectedId);
    else setLedger(null);
  }, [selectedId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/customers', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ fullName: '', phone: '', address: '', patientRef: '', notes: '' });
      onRefresh();
      onToast('Customer added', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save customer', 'error');
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await apiRequest(`/api/customers/${selectedId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          paymentMethod: payMethod,
          description: 'Receivable balance payment',
        }),
      });
      setShowPay(false);
      setPayAmount('');
      await loadLedger(selectedId);
      onRefresh();
      onToast('Customer payment recorded', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Payment failed', 'error');
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      <div className={`${selectedId ? 'lg:col-span-5' : 'lg:col-span-12'} bg-white border border-[#dce5e0] rounded-lg overflow-hidden`}>
        <div className="px-4 py-3.5 border-b border-[#dce5e0] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0f2a1f]">Registered Customers</h3>
          <button type="button" onClick={() => setShowAdd(true)} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-2.5 px-4 font-medium">Customer</th>
              {!selectedId && <th className="py-2.5 px-3 font-medium">Phone · Address</th>}
              <th className="py-2.5 px-3 font-medium text-right">Receivable</th>
              <th className="py-2.5 px-4 font-medium text-right">Account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {customers.map((c) => {
              const bal = c.receivableBalance ?? 0;
              return (
                <tr key={c.id} className={selectedId === c.id ? 'bg-[#effaf4]' : 'hover:bg-[#f9fcfa]'}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#0f2a1f]">{c.fullName}</div>
                    <div className="text-[#4b6157] font-mono">{c.patientRef || '-'}</div>
                  </td>
                  {!selectedId && (
                    <td className="py-3 px-3 text-[#4b6157]">{c.phone || '-'} · {c.address || '-'}</td>
                  )}
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    <StatusText label={formatPKR(bal)} tone={bal > 0 ? 'warn' : 'ok'} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => setSelectedId(c.id)} className="inline-flex items-center gap-1 text-[#0d7a52] font-semibold hover:underline">
                      <BookOpen className="w-3.5 h-3.5" /> Statement
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedId && ledger && (
        <div className="lg:col-span-7 bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#dce5e0] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0f2a1f]">{ledger.customer.fullName}</h3>
              <p className="text-xs text-[#4b6157]">{ledger.customer.phone || '-'} · {ledger.customer.address || '-'}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[11px] text-[#4b6157]">Balance Receivable</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#b45309]">{formatPKR(ledger.receivableBalance)}</p>
              </div>
              <button type="button" onClick={() => setShowPay(true)} className={btnPrimary}>
                <Banknote className="w-4 h-4" /> Receive Payment
              </button>
            </div>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Reference / Details</th>
                <th className="py-2.5 px-3 font-medium text-right">Billed (Dr)</th>
                <th className="py-2.5 px-3 font-medium text-right">Paid (Cr)</th>
                <th className="py-2.5 px-4 font-medium text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {ledger.entries.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-[#4b6157]">No credit transactions recorded.</td></tr>
              ) : (
                ledger.entries.map((e: any) => (
                  <tr key={e.id}>
                    <td className="py-2.5 px-4 font-mono">{formatDatePK(e.entryDate)}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-semibold">{e.referenceNumber}</span> · {e.description}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{Number(e.debit) > 0 ? formatPKR(e.debit) : '-'}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#095c3e]">{Number(e.credit) > 0 ? formatPKR(e.credit) : '-'}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatPKR(e.runningBalance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <Modal title="Add Registered Customer" onClose={() => setShowAdd(false)}>
          <form onSubmit={handleAdd} className="space-y-3.5">
            <FieldLabel label="Full Name" required>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
            </FieldLabel>
            <div className="grid grid-cols-2 gap-3">
              <FieldLabel label="Phone">
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="+92 3XX XXXXXXX" />
              </FieldLabel>
              <FieldLabel label="Patient Reference">
                <input value={form.patientRef} onChange={(e) => setForm({ ...form, patientRef: e.target.value })} className={inputCls} />
              </FieldLabel>
            </div>
            <FieldLabel label="Address">
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Customer</button>
            </div>
          </form>
        </Modal>
      )}

      {showPay && ledger && (
        <Modal title={`Receive Payment — ${ledger.customer.fullName}`} onClose={() => setShowPay(false)} size="sm">
          <form onSubmit={handlePay} className="space-y-3.5">
            <FieldLabel label="Amount (Rs.)" required>
              <input required type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono`} />
            </FieldLabel>
            <FieldLabel label="Method">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={inputCls}>
                <option>Cash</option>
                <option>Bank Transfer</option>
                <option>EasyPaisa</option>
                <option>JazzCash</option>
              </select>
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowPay(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Record Payment</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export const ExpensesView: React.FC<{
  canEdit: boolean;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ canEdit, onRefresh, onToast }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [category, setCategory] = useState('electricity');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [expenseDate, setExpenseDate] = useState(getTodayKarachi());

  const load = async () => {
    try {
      const res = await apiRequest<{ expenses: any[] }>('/api/expenses');
      setRows(res.expenses);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load expenses', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ category, description, amount: Number(amount), paymentMethod, expenseDate }),
      });
      setDescription('');
      setAmount('');
      await load();
      onRefresh();
      onToast('Expense recorded and deducted from cash book.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save expense', 'error');
    }
  };

  const total = rows.reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="space-y-4">
      {canEdit && (
        <form onSubmit={handleAdd} className="bg-white border border-[#dce5e0] rounded-lg p-4 grid sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-2">
            <FieldLabel label="Date">
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputCls} />
            </FieldLabel>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel label="Category">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                <option value="rent">Rent</option>
                <option value="electricity">Electricity</option>
                <option value="salary">Staff Salary</option>
                <option value="transport">Transport</option>
                <option value="utilities">Utilities</option>
                <option value="maintenance">Maintenance</option>
                <option value="other">Other</option>
              </select>
            </FieldLabel>
          </div>
          <div className="sm:col-span-4">
            <FieldLabel label="Description" required>
              <input required value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} placeholder="e.g., Shop utility bill" />
            </FieldLabel>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel label="Amount (Rs.)" required>
              <input required type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono`} />
            </FieldLabel>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className={`${btnPrimary} w-full`}>Record Expense</button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#dce5e0] flex justify-between items-center">
          <h3 className="text-sm font-semibold text-[#0f2a1f]">Expense Ledger</h3>
          <span className="text-xs font-mono font-bold text-[#b91c1c]">Total: {formatPKR(total)}</span>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-2.5 px-4 font-medium">Date</th>
              <th className="py-2.5 px-3 font-medium">Category</th>
              <th className="py-2.5 px-3 font-medium">Description</th>
              <th className="py-2.5 px-3 font-medium">Method</th>
              <th className="py-2.5 px-4 font-medium text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5 px-4 font-mono">{formatDatePK(r.expenseDate)}</td>
                <td className="py-2.5 px-3 capitalize text-[#4b6157]">{r.category}</td>
                <td className="py-2.5 px-3 font-medium text-[#0f2a1f]">{r.description}</td>
                <td className="py-2.5 px-3 text-[#4b6157]">{r.paymentMethod}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#b91c1c]">{formatPKR(r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CashBookView: React.FC<{
  canEdit: boolean;
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
}> = ({ canEdit, onRefresh, onToast }) => {
  const [data, setData] = useState<{ transactions: any[]; closingBalance: number; totalIn: number; totalOut: number } | null>(null);
  const [showEntry, setShowEntry] = useState(false);
  const [txnType, setTxnType] = useState<'opening' | 'bank_deposit' | 'bank_withdrawal' | 'adjustment'>('bank_deposit');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const load = async () => {
    try {
      const res = await apiRequest<any>('/api/cash');
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load cash book', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const direction = txnType === 'bank_deposit' ? 'out' : 'in';
    try {
      await apiRequest('/api/cash', {
        method: 'POST',
        body: JSON.stringify({ txnType, direction, amount: Number(amount), description, paymentMethod: 'Cash' }),
      });
      setShowEntry(false);
      setAmount('');
      setDescription('');
      await load();
      onRefresh();
      onToast('Cash book entry saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Entry failed', 'error');
    }
  };

  if (!data) return <div className="p-8 text-sm text-[#4b6157]">Loading cash book…</div>;

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4">
          <p className="text-xs text-[#4b6157]">Total Cash In</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#095c3e] mt-1">{formatPKR(data.totalIn)}</p>
        </div>
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4">
          <p className="text-xs text-[#4b6157]">Total Cash Out</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#b91c1c] mt-1">{formatPKR(data.totalOut)}</p>
        </div>
        <div className="bg-white border border-[#dce5e0] rounded-lg p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#4b6157]">Closing Cash Balance</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#0f2a1f] mt-1">{formatPKR(data.closingBalance)}</p>
          </div>
          {canEdit && (
            <button type="button" onClick={() => setShowEntry(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Entry
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-2.5 px-4 font-medium">Date</th>
              <th className="py-2.5 px-3 font-medium">Description / Ref</th>
              <th className="py-2.5 px-3 font-medium">Method</th>
              <th className="py-2.5 px-3 font-medium text-right">In (+)</th>
              <th className="py-2.5 px-3 font-medium text-right">Out (-)</th>
              <th className="py-2.5 px-4 font-medium text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {data.transactions.map((t) => (
              <tr key={t.id}>
                <td className="py-2.5 px-4 font-mono">{formatDatePK(t.txnDate)}</td>
                <td className="py-2.5 px-3">
                  <div className="font-medium text-[#0f2a1f]">{t.description}</div>
                  <div className="font-mono text-[#4b6157]">{t.referenceNumber} · {t.txnType.replace(/_/g, ' ')}</div>
                </td>
                <td className="py-2.5 px-3 text-[#4b6157]">{t.paymentMethod}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#095c3e]">{t.direction === 'in' ? formatPKR(t.amount) : '-'}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#b91c1c]">{t.direction === 'out' ? formatPKR(t.amount) : '-'}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatPKR(t.runningBalance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showEntry && (
        <Modal title="Record Cash / Bank Transaction" onClose={() => setShowEntry(false)} size="sm">
          <form onSubmit={handleAdd} className="space-y-3.5">
            <FieldLabel label="Transaction Type">
              <select value={txnType} onChange={(e) => setTxnType(e.target.value as any)} className={inputCls}>
                <option value="bank_deposit">Bank Deposit (Cash Out)</option>
                <option value="bank_withdrawal">Bank Withdrawal (Cash In)</option>
                <option value="opening">Opening Balance Addition (Cash In)</option>
                <option value="adjustment">Cash Adjustment (Cash In)</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Amount (Rs.)" required>
              <input required type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono`} />
            </FieldLabel>
            <FieldLabel label="Description" required>
              <input required value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowEntry(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save Entry</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
