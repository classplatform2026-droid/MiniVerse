import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'neutral';
  onConfirm: () => void;
}

const ConfirmContext = createContext<((options: ConfirmOptions) => void) | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);

  const confirmAction = useCallback((next: ConfirmOptions) => {
    setOptions(next);
  }, []);

  const close = useCallback(() => {
    setOptions(null);
  }, []);

  useEffect(() => {
    if (!options) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOptions(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [options]);

  const handleConfirm = () => {
    if (!options) return;
    const fn = options.onConfirm;
    setOptions(null);
    fn();
  };

  return (
    <ConfirmContext.Provider value={confirmAction}>
      {children}
      {options && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] overflow-y-auto overscroll-contain"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mv-confirm-title"
        >
          <div className="min-h-full flex items-center justify-center p-3 sm:p-4">
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-auto w-full max-w-[310px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-[#11141c] border border-white/[0.1] p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] animate-fade-in-up"
            >
            <h2 id="mv-confirm-title" className="text-[15px] font-semibold text-white">
              {options.title}
            </h2>
            {options.description && (
              <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                {options.description}
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={close}
                className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                {options.cancelLabel ?? 'Stay'}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`h-10 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  options.tone === 'neutral'
                    ? 'mv-btn-primary'
                    : 'bg-rose-500/90 hover:bg-rose-500 text-white'
                }`}
              >
                {options.confirmLabel ?? 'Leave'}
              </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}
