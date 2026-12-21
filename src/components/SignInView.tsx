import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, PackageCheck, ReceiptText, Landmark } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { PWAInstallButton } from './PWAWidgets';

export const SignInView: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#f6f9f7]">
      {/* Brand Panel (Left on desktop, below Sign-In on mobile) */}
      <div className="order-2 lg:order-1 lg:col-span-7 bg-[#0c3b2a] text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="relative z-10 hidden lg:flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-white/15 border border-white/25 flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white" aria-hidden="true">
              <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z" />
            </svg>
          </div>
          <span className="font-display font-bold text-lg tracking-tight">Ahmad Medical Store</span>
        </div>

        <div className="relative z-10 my-4 lg:my-12 max-w-xl">
          <p className="text-xs font-medium text-[#b2e4c9] mb-3">
            Nawagai, Bajaur, Pakistan
          </p>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight text-balance">
            Pharmacy Operations &amp; Barcode POS
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[#d8f2e3]/90 leading-relaxed max-w-lg">
            Daily medical store operations built around strict batch &amp; expiry control,
            immutable pharmaceutical supplier ledgers, FEFO counter billing, and accurate PKR profit accounting.
          </p>

          <div className="mt-8 lg:mt-10 grid sm:grid-cols-3 gap-6 pt-6 lg:pt-8 border-t border-white/15">
            <div>
              <PackageCheck className="w-5 h-5 text-[#b2e4c9] mb-2" />
              <p className="text-sm font-semibold">FEFO Batch Control</p>
              <p className="text-xs text-[#d8f2e3]/75 mt-1">Expired batches automatically blocked at checkout.</p>
            </div>
            <div>
              <Landmark className="w-5 h-5 text-[#b2e4c9] mb-2" />
              <p className="text-sm font-semibold">Supplier Ledgers</p>
              <p className="text-xs text-[#d8f2e3]/75 mt-1">Complete purchase, partial payment, and return history.</p>
            </div>
            <div>
              <ReceiptText className="w-5 h-5 text-[#b2e4c9] mb-2" />
              <p className="text-sm font-semibold">Thermal &amp; A4 Bills</p>
              <p className="text-xs text-[#d8f2e3]/75 mt-1">Instant 80mm, 58mm, and A4 invoice printing.</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-6 lg:mt-0 text-xs text-[#b2e4c9]/80 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Currency: PKR (Rs.)</span>
          <span aria-hidden="true">·</span>
          <span>Date Format: DD-MM-YYYY</span>
          <span aria-hidden="true">·</span>
          <span>Timezone: Asia/Karachi</span>
        </div>
      </div>

      {/* Sign-In Column (Right on desktop, first on mobile) */}
      <div className="order-1 lg:order-2 lg:col-span-5 flex items-center justify-center p-6 py-10 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-8 h-8 rounded-md bg-[#0d7a52] flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" aria-hidden="true">
                <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z" />
              </svg>
            </div>
            <div>
              <p className="font-display font-bold text-sm text-[#0f2a1f]">Ahmad Medical Store</p>
              <p className="text-[11px] text-[#4b6157]">Nawagai, Bajaur, Pakistan</p>
            </div>
          </div>

          <div className="mb-7">
            <h2 className="text-2xl font-bold text-[#0f2a1f] tracking-tight">Sign in to your store</h2>
            <p className="text-sm text-[#4b6157] mt-2">
              Use your authorized Google account to access inventory, supplier accounts, and counter billing.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md bg-[#0d7a52] text-white text-sm font-semibold hover:bg-[#095c3e] disabled:opacity-60 transition-colors"
          >
            {loading ? (
              <span>Signing in…</span>
            ) : (
              <>
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="mt-7 pt-6 border-t border-[#dce5e0] flex items-start gap-2.5 text-xs text-[#4b6157]">
            <ShieldCheck className="w-4 h-4 text-[#0d7a52] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Role-based access controls protect financial ledgers, purchase pricing, sales cancellations, and database backups. Every sensitive change is logged.
            </p>
          </div>

          <div className="mt-5">
            <PWAInstallButton variant="subtle" className="w-full" />
          </div>
        </div>
      </div>
    </div>
  );
};
