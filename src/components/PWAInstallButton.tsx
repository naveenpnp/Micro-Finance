import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'full' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl btn-gold-metallic px-5 text-sm font-bold whitespace-nowrap"
        >
          <Smartphone className="h-4 w-4" />
          Install App on Phone
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#D4A83A]/40 bg-[#1A1A20] px-3 text-xs font-semibold text-[#F0CB6B] hover:bg-[#D4A83A]/15 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          Install App
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#121216] border border-[#D4A83A]/35 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-5 w-5 text-[#D4A83A]" />
                <h3 className="text-base font-bold text-[#F3E8D0]">
                  Install on {isIOS ? 'iPhone / iPad' : 'Android Phone'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#8E8778] hover:bg-white/5 hover:text-[#F3E8D0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#C8BFA8]">
              {isIOS ? (
                <>
                  <p>1. Open this app URL in <strong>Safari</strong>.</p>
                  <p>2. Tap the <strong>Share</strong> button at the bottom of the screen.</p>
                  <p>3. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                </>
              ) : (
                <>
                  <p>1. Open this app URL directly in <strong>Google Chrome</strong> on your Android phone (outside preview frames).</p>
                  <p>2. Tap the <strong>three-dot menu (⋮)</strong> in the top-right corner.</p>
                  <p>3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> to launch full-screen offline like a native app.</p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl btn-gold-metallic text-sm font-bold"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-14 lg:top-4 right-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600/95 border border-amber-400/40 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Saving locally</span>
    </div>
  );
};
