import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

export interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}

export default function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Filtre penceresini kapat"
        onClick={onClose}
        class="fixed inset-0 bg-black/50 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bottom-sheet-title"
        class="relative z-10 max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl sm:rounded-3xl"
      >
        <div class="mb-4 flex items-center justify-between gap-4">
          <h2 id="bottom-sheet-title" class="text-lg font-semibold text-[var(--color-ink)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            class="inline-flex min-h-10 items-center rounded-full border border-[var(--color-border)] px-3.5 text-sm font-semibold text-[var(--color-ink)] hover:border-[var(--color-ink)]"
          >
            Kapat
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
