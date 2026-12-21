import { useState } from 'react';
import { Download, Share, PlusSquare, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'subtle';
  className?: string;
}

export function PWAInstallButton({
  variant = 'sidebar',
  className = '',
}: PWAInstallButtonProps) {
  const { showInstallOption, canPromptNatively, isIOS, isInstalling, promptInstall } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!showInstallOption) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptNatively) {
      await promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          disabled={isInstalling}
          className={`flex w-full items-center justify-center gap-2 rounded-md border border-[#dce5e0] bg-[#f6f9f7] px-3 py-2 text-xs font-medium text-[#0c3b2a] transition-colors hover:bg-[#effaf4] hover:border-[#0d7a52]/30 disabled:opacity-60 ${className}`}
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#0d7a52]" />
          <span>{isInstalling ? 'Installing...' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          disabled={isInstalling}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-900/15 bg-white px-3.5 py-2 text-xs font-medium text-[#0c3b2a] transition-colors hover:bg-emerald-50/70 disabled:opacity-60 ${className}`}
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#0d7a52]" />
          <span>{isInstalling ? 'Installing...' : 'Install AhmadMed App'}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-emerald-900/10 bg-white p-5 text-slate-900 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 id="ios-install-title" className="text-base font-semibold text-[#0c3b2a]">
                  Install on iPhone or iPad
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Add Ahmad Medical Store to your home screen for quick full-screen access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2.5 rounded-lg bg-[#f6f9f7] p-2.5">
                <Share className="mt-0.5 h-4 w-4 shrink-0 text-[#0d7a52]" />
                <span>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-lg bg-[#f6f9f7] p-2.5">
                <PlusSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#0d7a52]" />
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-lg bg-[#0d7a52] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0a6342]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
      <span>
        You are offline. Live billing, inventory updates, and database sync require an internet connection.
      </span>
    </div>
  );
}
