export interface SearchFieldProps {
  id: string;
  /** Ekran okuyucu etiketi. */
  label: string;
  value: string;
  onInput: (value: string) => void;
  placeholder?: string;
  class?: string;
}

/** Liste sayfalarının ortak arama kutusu (büyüteç simgeli, 80 karakter sınırlı). */
export default function SearchField({
  id,
  label,
  value,
  onInput,
  placeholder,
  class: className = '',
}: SearchFieldProps) {
  return (
    <div class={`relative ${className}`} role="search">
      <label for={id} class="sr-only">
        {label}
      </label>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        class="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[var(--color-muted)]"
      >
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" stroke-linecap="round" />
      </svg>
      <input
        id={id}
        type="search"
        value={value}
        onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value.slice(0, 80))}
        placeholder={placeholder}
        autocomplete="off"
        class="h-12 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3.5 pl-10 text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-ink)] focus:outline-none"
      />
    </div>
  );
}
