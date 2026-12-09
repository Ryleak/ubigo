/** Plan sihirbazı bileşenlerinde ortak sınıflar (docs/DESIGN.md: seçili = mürekkep dolgu, ikincil = çerçeveli). */
export const CHIP_BASE =
  'min-h-10 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:outline-2';
export const CHIP_ON = 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]';
export const CHIP_OFF =
  'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]';
export const BTN_SECONDARY =
  'inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-50';
export const BTN_ICON =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-40';
export const BTN_PRIMARY =
  'inline-flex h-11 items-center justify-center rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-60';
export const LINK_TEXT = 'text-sm font-medium text-[var(--color-accent-ink)] hover:underline';
export const SELECT =
  'min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-base text-[var(--color-ink)]';
