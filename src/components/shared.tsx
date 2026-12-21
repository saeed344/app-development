import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { X, Printer, CheckCircle2, AlertTriangle, AlertCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatDatePK, formatPKR, toSafeCsv } from '../utils/pharmacy';
import type { StoreSettings } from '../types/pharmacy';

export async function apiRequest<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, init);
  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof data === 'object' && data?.error ? String(data.error) : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const csv = toSafeCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const BarcodeSvg: React.FC<{ value: string; format?: 'CODE128' | 'EAN13'; height?: number; className?: string }> = ({
  value,
  format = 'CODE128',
  height = 46,
  className = '',
}) => {
  const ref = useRef<SVGSVGElement | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!ref.current || !value) return;
    setError(false);
    try {
      const targetFmt = format === 'EAN13' && /^\d{12,13}$/.test(value) ? 'EAN13' : 'CODE128';
      JsBarcode(ref.current, value, {
        format: targetFmt,
        height,
        width: 1.7,
        displayValue: true,
        fontSize: 12,
        font: 'IBM Plex Mono',
        margin: 4,
        background: '#ffffff',
        lineColor: '#0f2a1f',
      });
    } catch {
      setError(true);
    }
  }, [value, format, height]);

  if (error) {
    return <span className="font-mono text-xs text-slate-600">{value}</span>;
  }
  return <svg ref={ref} className={className} />;
};

export const Modal: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, size = 'md', children }) => {
  const maxW = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  }[size];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2219]/45 p-4 overflow-y-auto">
      <div className={`w-full ${maxW} bg-white border border-[#dce5e0] rounded-lg my-auto max-h-[92vh] flex flex-col`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#dce5e0]">
          <div>
            <h3 className="text-lg font-semibold text-[#0f2a1f]">{title}</h3>
            {subtitle && <p className="text-xs text-[#4b6157] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#4b6157] hover:text-[#0f2a1f] hover:bg-[#effaf4] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ToastBanner: React.FC<{
  message: string;
  type: 'success' | 'error' | 'warning';
  onDismiss: () => void;
}> = ({ message, type, onDismiss }) => {
  const styles = {
    success: 'bg-[#effaf4] border-[#b2e4c9] text-[#095c3e]',
    error: 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]',
    warning: 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]',
  }[type];
  const Icon = type === 'success' ? CheckCircle2 : type === 'error' ? AlertCircle : AlertTriangle;

  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-[60] flex items-center gap-3 px-4 py-3 rounded-lg border text-sm font-medium max-w-md ${styles}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss notification" className="opacity-70 hover:opacity-100">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const StatusText: React.FC<{ label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = ({ label, tone }) => {
  const cls = {
    ok: 'text-[#15803d]',
    warn: 'text-[#b45309]',
    danger: 'text-[#b91c1c]',
    neutral: 'text-[#4b6157]',
  }[tone];
  return <span className={`text-xs font-semibold ${cls} whitespace-nowrap`}>{label}</span>;
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="py-12 px-6 text-center bg-white border border-[#dce5e0] rounded-lg">
    <p className="text-sm font-semibold text-[#0f2a1f]">{title}</p>
    <p className="text-xs text-[#4b6157] mt-1 max-w-sm mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 px-4 py-2 bg-[#0d7a52] text-white text-xs font-semibold rounded-md hover:bg-[#095c3e] transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const FieldLabel: React.FC<{ label: string; required?: boolean; children: React.ReactNode }> = ({
  label,
  required,
  children,
}) => (
  <label className="block">
    <span className="block text-xs font-medium text-[#354c42] mb-1">
      {label} {required && <span className="text-[#b91c1c]">*</span>}
    </span>
    {children}
  </label>
);

export const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-[#cdd9d2] rounded-md text-[#0f2a1f] placeholder-[#7a8f85] focus:outline-none focus:ring-2 focus:ring-[#0d7a52]/25 focus:border-[#0d7a52]';

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0d7a52] rounded-md hover:bg-[#095c3e] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0';

export const btnSecondary =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0f2a1f] bg-white border border-[#cdd9d2] rounded-md hover:bg-[#effaf4] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0';

export interface PrintableSale {
  invoiceNumber: string;
  saleDate: string;
  customerName: string;
  cashierName?: string;
  paymentMethod: string;
  subtotal: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
  paidAmount: string | number;
  changeReturned: string | number;
  dueAmount: string | number;
  rxVerifiedBy?: string | null;
  items: Array<{
    medicineName: string;
    batchNumber: string;
    quantityUnits: number;
    unitSalePrice: string | number;
    discountAmount?: string | number;
    lineTotal: string | number;
  }>;
}

export const ReceiptPrintModal: React.FC<{
  sale: PrintableSale;
  settings: StoreSettings | null;
  onClose: () => void;
}> = ({ sale, settings, onClose }) => {
  const [format, setFormat] = useState<'80mm' | '58mm' | 'a4'>('80mm');
  const widthCls = format === '58mm' ? 'max-w-[260px]' : format === '80mm' ? 'max-w-[340px]' : 'max-w-2xl';
  const storeName = settings?.storeName ?? 'Ahmad Medical Store';
  const location = settings?.location ?? 'Nawagai, Pakistan';
  const phone = settings?.phone ?? '+92 345 9001234';
  const license = settings?.licenseNumber ?? 'KP-DTL-2024-0418';
  const footer = settings?.receiptFooter ?? 'Thank you for shopping at Ahmad Medical Store. Get well soon!';

  return (
    <Modal title={`Invoice ${sale.invoiceNumber}`} subtitle="Print thermal receipt (80mm / 58mm) or A4 invoice" onClose={onClose} size="lg">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-[#dce5e0]">
        <div className="flex items-center gap-1 p-1 bg-[#effaf4] rounded-md border border-[#d8f2e3]">
          {(['80mm', '58mm', 'a4'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormat(fmt)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                format === fmt ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157] hover:text-[#0f2a1f]'
              }`}
            >
              {fmt === 'a4' ? 'A4 Invoice' : `${fmt} Thermal`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => window.print()} className={btnPrimary}>
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
        </div>
      </div>

      <div id="printable-area" className={`mx-auto ${widthCls} bg-white border border-[#dce5e0] rounded-md p-5 text-[#0f2a1f]`}>
        <div className="text-center border-b border-dashed border-[#b8c7bf] pb-3">
          <h4 className={`font-bold tracking-tight ${format === 'a4' ? 'text-xl' : 'text-base'}`}>
            {storeName.toUpperCase()}
          </h4>
          <p className="text-xs text-[#4b6157]">{location}</p>
          <p className="text-[11px] font-mono text-[#4b6157]">Tel: {phone} · Lic: {license}</p>
        </div>

        <div className={`py-3 text-xs space-y-1 border-b border-dashed border-[#b8c7bf] ${format === 'a4' ? 'grid grid-cols-2 gap-2 space-y-0' : ''}`}>
          <div className="flex justify-between gap-2">
            <span className="text-[#4b6157]">Invoice:</span>
            <span className="font-mono font-semibold">{sale.invoiceNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#4b6157]">Date:</span>
            <span className="font-mono">{formatDatePK(sale.saleDate)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#4b6157]">Customer:</span>
            <span className="truncate font-medium">{sale.customerName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#4b6157]">Cashier:</span>
            <span>{sale.cashierName ?? 'Store Staff'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#4b6157]">Method:</span>
            <span>{sale.paymentMethod}</span>
          </div>
          {sale.rxVerifiedBy && (
            <div className="flex justify-between gap-2">
              <span className="text-[#4b6157]">Rx Verified:</span>
              <span>{sale.rxVerifiedBy}</span>
            </div>
          )}
        </div>

        <table className="w-full text-xs my-3">
          <thead>
            <tr className="border-b border-[#b8c7bf] text-left">
              <th className="py-1 font-semibold">Item / Batch</th>
              <th className="py-1 font-semibold text-right">Qty</th>
              <th className="py-1 font-semibold text-right">Rate</th>
              <th className="py-1 font-semibold text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dotted divide-[#dce5e0]">
            {sale.items.map((it, idx) => (
              <tr key={idx}>
                <td className="py-1.5 pr-2">
                  <div className="font-medium leading-tight">{it.medicineName}</div>
                  <div className="text-[10px] font-mono text-[#4b6157]">B: {it.batchNumber}</div>
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums">{it.quantityUnits}</td>
                <td className="py-1.5 text-right font-mono tabular-nums">{Number(it.unitSalePrice).toFixed(0)}</td>
                <td className="py-1.5 text-right font-mono tabular-nums font-medium">{Number(it.lineTotal).toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-dashed border-[#b8c7bf] pt-3 space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-[#4b6157]">Subtotal</span>
            <span className="font-mono tabular-nums">{formatPKR(sale.subtotal)}</span>
          </div>
          {Number(sale.discountAmount) > 0 && (
            <div className="flex justify-between">
              <span className="text-[#4b6157]">Discount</span>
              <span className="font-mono tabular-nums">-{formatPKR(sale.discountAmount)}</span>
            </div>
          )}
          {Number(sale.taxAmount) > 0 && (
            <div className="flex justify-between">
              <span className="text-[#4b6157]">Tax</span>
              <span className="font-mono tabular-nums">{formatPKR(sale.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-bold pt-1.5 border-t border-[#b8c7bf]">
            <span>Grand Total</span>
            <span className="font-mono tabular-nums">{formatPKR(sale.totalAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#4b6157]">Amount Paid</span>
            <span className="font-mono tabular-nums">{formatPKR(sale.paidAmount)}</span>
          </div>
          {Number(sale.changeReturned) > 0 && (
            <div className="flex justify-between">
              <span className="text-[#4b6157]">Change Returned</span>
              <span className="font-mono tabular-nums">{formatPKR(sale.changeReturned)}</span>
            </div>
          )}
          {Number(sale.dueAmount) > 0 && (
            <div className="flex justify-between font-semibold text-[#b91c1c]">
              <span>Remaining Due</span>
              <span className="font-mono tabular-nums">{formatPKR(sale.dueAmount)}</span>
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-dashed border-[#b8c7bf] text-center">
          <BarcodeSvg value={sale.invoiceNumber} height={30} className="mx-auto mb-1" />
          <p className="text-[11px] text-[#4b6157] mt-1">{footer}</p>
        </div>
      </div>
    </Modal>
  );
};
