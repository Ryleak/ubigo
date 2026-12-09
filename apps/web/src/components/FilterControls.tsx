import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

export interface FilterChipProps {
  active: boolean;
  onClick: () => void;
  children: ComponentChildren;
  count?: number;
  ariaLabel?: string;
}

/** Tüm filtre çiplerinin tek görünümü: boşta çerçeveli, seçilince mürekkep dolgu. */
export function FilterChip({ active, onClick, children, count, ariaLabel }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
      class={`inline-flex h-10 shrink-0 items-center gap-1 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors ${
        active
          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-canvas)]'
          : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
      }`}
    >
      {children}
      {count !== undefined && <span> ({count.toLocaleString('tr-TR')})</span>}
    </button>
  );
}

/** Mobilde parmakla kayan, masaüstünde alt satıra saran çip sırası. */
export function FilterRail({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div
      role="group"
      aria-label={label}
      class="rail rail-fade -mx-4 items-center gap-2 px-4 sm:mx-0 sm:px-0"
    >
      {children}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface FilterSelectProps {
  id: string;
  /** Alanın üstünde görünen kısa ad: "Tür", "Salon", "Mevsim". */
  label: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  /** Bu değer dışındaki seçim "etkin" sayılır ve koyu çerçeve alır. */
  defaultValue?: string;
  class?: string;
}

/** Adı içinde yazan açılır seçim; telefonda işletim sisteminin kendi listesini açar. */
export function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
  defaultValue = 'tumu',
  class: className = '',
}: FilterSelectProps) {
  const active = value !== defaultValue;
  return (
    <div
      class={`relative h-12 min-w-0 rounded-xl border bg-[var(--color-surface)] transition-colors focus-within:border-[var(--color-ink)] ${
        active
          ? 'border-[var(--color-ink)]'
          : 'border-[var(--color-border)] hover:border-[var(--color-ink)]'
      } ${className}`}
    >
      <label
        for={id}
        class="pointer-events-none absolute top-1 left-3 text-xs text-[var(--color-muted)]"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}
        class={`h-full w-full cursor-pointer appearance-none truncate rounded-xl bg-transparent pt-4 pr-8 pl-3 text-base text-[var(--color-ink)] ${active ? 'font-medium' : ''}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} class="bg-[var(--color-surface)]">
            {o.label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        class="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
      >
        <path d="m5 8 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
  );
}

export interface FilterPanelProps {
  /** Her zaman görünen en önemli seçim. */
  primary: ComponentChildren;
  /** Mobilde "Filtreler" düğmesinin ardındaki seçimlerden kaçı etkin. */
  activeCount: number;
  children: ComponentChildren;
}

/** Mobilde ana seçim + "Filtreler" düğmesi; masaüstünde bütün seçimler açıkta. */
export function FilterPanel({ primary, activeCount, children }: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  return (
    <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
      {primary}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        class={`flex h-12 items-center justify-between gap-2 rounded-xl border px-3 text-base sm:hidden ${
          open || activeCount > 0
            ? 'border-[var(--color-ink)] font-medium text-[var(--color-ink)]'
            : 'border-[var(--color-border)] text-[var(--color-ink)]'
        }`}
      >
        Filtreler{activeCount > 0 ? ` (${activeCount})` : ''}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          class="h-5 w-5 shrink-0 text-[var(--color-muted)]"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        >
          {open ? <path d="m5 12 5-5 5 5" /> : <path d="M3 6h14M6 10h8M8.5 14h3" />}
        </svg>
      </button>
      <div class={open ? 'contents' : 'hidden sm:contents'}>{children}</div>
    </div>
  );
}

export interface ResultBarProps {
  count: number;
  /** Sayının ardından gelen metin: "etkinlik listeleniyor". */
  noun: string;
  hasFilter: boolean;
  onReset: () => void;
  note?: string;
  children?: ComponentChildren;
}

/** Filtrelerin altındaki sonuç satırı: kaç kayıt kaldı, tek dokunuşla temizle. */
export function ResultBar({ count, noun, hasFilter, onReset, note, children }: ResultBarProps) {
  return (
    <div class="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--color-border)] pb-2">
      <p role="status" aria-live="polite" class="text-sm text-[var(--color-muted)]">
        <strong class="text-base font-semibold text-[var(--color-ink)]">{count}</strong> {noun}
        {note}
      </p>
      {children}
      {hasFilter && (
        <button
          type="button"
          onClick={onReset}
          class="inline-flex min-h-10 items-center text-sm font-medium text-[var(--color-accent-ink)] hover:underline"
        >
          Filtreleri temizle
        </button>
      )}
    </div>
  );
}
