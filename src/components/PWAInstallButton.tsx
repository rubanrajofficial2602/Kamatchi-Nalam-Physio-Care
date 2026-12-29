import { useState } from 'react';
import { Download, ExternalLink, Laptop, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'floating' | 'inline';
  label?: string;
}

const RELEASES_URL =
  'https://github.com/rubanrajofficial2602/Kamatchi-Nalam-Physio-Care/releases/latest';

export function PWAInstallButton({
  variant = 'navbar',
  label = 'Install App',
}: PWAInstallButtonProps) {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem('kn_pwa_prompt_dismissed') === '1';
  });

  if (isInstalled) return null;
  if (variant === 'floating' && dismissed) return null;

  const handleClick = async () => {
    if (canPromptInstall) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
      return;
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setDismissed(true);
    window.sessionStorage.setItem('kn_pwa_prompt_dismissed', '1');
  };

  return (
    <>
      {variant === 'floating' ? (
        <div className="no-print fixed bottom-4 left-4 z-40 inline-flex items-center rounded-xl bg-[#23084E] text-white shadow-lg shadow-[#23084E]/25 border border-[#5B21B6]/50 overflow-hidden">
          <button
            type="button"
            onClick={() => void handleClick()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold hover:bg-[#3B0764] transition-colors whitespace-nowrap"
          >
            <Laptop className="w-4 h-4 text-purple-200" />
            <span>{label}</span>
          </button>
          <button
            type="button"
            aria-label="Hide install button"
            onClick={handleDismiss}
            className="px-2 py-2.5 text-purple-200 hover:text-white hover:bg-[#3B0764] border-l border-white/15 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : variant === 'inline' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#23084E] bg-[#F3EEFC] border border-[#D5C7F2] hover:bg-[#EAE1FA] rounded-xl transition-colors min-h-[44px]"
        >
          <Download className="w-4 h-4 text-[#5B21B6]" />
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Install as Desktop App (No antivirus warnings)"
          className="hidden xl:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#23084E] bg-[#F3EEFC] border border-[#D5C7F2] hover:border-[#5B21B6] hover:bg-[#EAE1FA] rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          <Laptop className="w-3.5 h-3.5 text-[#5B21B6]" />
          <span>{label}</span>
        </button>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#170F26]/60 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#E5DDF5] shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="pwa-install-guide-title"
                  className="font-display text-lg font-bold text-[#23084E]"
                >
                  Install Kamatchi Nalam App
                </h2>
                <p className="text-xs text-[#4D3F68] mt-1">
                  Works on every Windows PC (32-bit &amp; 64-bit) with zero antivirus warnings.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-[#4D3F68] hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-4 space-y-2 text-xs text-[#170F26]">
                <p className="font-semibold text-[#23084E] flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-[#5B21B6]" />
                  iPhone / iPad (Safari)
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[#4D3F68]">
                  <li>Tap the <strong>Share</strong> icon in Safari.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> to open as a standalone app.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-[#4D3F68]">
                <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-4 space-y-1.5">
                  <p className="font-semibold text-[#23084E]">
                    Option 1 — Instant Install (Zero Antivirus Warning)
                  </p>
                  <p>
                    In <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>, click the{' '}
                    <strong>Install icon</strong> on the right side of the address bar (or menu{' '}
                    <strong>⋮ → Save and share / Apps → Install</strong>).
                  </p>
                </div>

                <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-4 space-y-2">
                  <p className="font-semibold text-[#23084E]">
                    Option 2 — Windows Support Files (Launchers, ZIP, 32-bit &amp; 64-bit)
                  </p>
                  <p>
                    Download the <strong>No-Install .bat Launcher</strong>, unpacked{' '}
                    <strong>.zip</strong>, or <strong>Setup.exe</strong> (32-bit / 64-bit) from GitHub Releases.
                  </p>
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#23084E] text-white font-semibold hover:bg-[#3B0764] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Open Windows Downloads</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#23084E] border border-[#D5C7F2] hover:bg-[#F3EEFC]"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
