import { useState } from 'preact/hooks';
import type { ResolvedShortlistEntry, ShortlistCandidate } from '../../lib/planner';
import { shareOrCopyUrl } from '../../lib/share';
import { BTN_SECONDARY, CHIP_BASE, CHIP_OFF, CHIP_ON } from './styles';

export interface PlanShortlistProps {
  title: string;
  onTitleChange: (title: string) => void;
  entries: readonly ResolvedShortlistEntry[];
  shared: boolean;
  shareUrl: string;
  whatsappUrl: string;
  onFillFromPlan: () => void;
  onRemove: (item: ShortlistCandidate) => void;
  onStatus: (message: string) => void;
}

/** Arkadaş grubu oylaması: 2–8 seçenekli kısa liste, `?k=` bağlantısı ve WhatsApp paylaşımı. */
export default function PlanShortlist({
  title,
  onTitleChange,
  entries,
  shared,
  shareUrl,
  whatsappUrl,
  onFillFromPlan,
  onRemove,
  onStatus,
}: PlanShortlistProps) {
  const [votedKey, setVotedKey] = useState('');

  return (
    <section
      aria-labelledby="kisa-liste-baslik"
      class="space-y-4 border-t border-[var(--color-border)] pt-6"
    >
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div class="space-y-1">
          {shared && (
            <p class="text-sm font-medium text-[var(--color-accent-ink)]">Paylaşılan Kısa Liste</p>
          )}
          <h2 id="kisa-liste-baslik" class="text-xl font-semibold text-[var(--color-ink)]">
            {shared ? title : 'Kısa liste ve grup oylaması'}
          </h2>
          <p class="max-w-xl text-sm text-[var(--color-muted)]">
            2–8 seçeneği kısa listeye ekle, bağlantıyı gruba at; üyelik olmadan oylayın.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onFillFromPlan} class={BTN_SECONDARY}>
            Plandan Doldur
          </button>
          {entries.length >= 2 && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const res = await shareOrCopyUrl(
                    title,
                    `${entries.length} seçenekli Ubigo kısa listesi`,
                    shareUrl,
                  );
                  if (res.message) onStatus(res.message);
                }}
                class={BTN_SECONDARY}
              >
                Bağlantıyı kopyala
              </button>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" class={BTN_SECONDARY}>
                WhatsApp’ta Oyla ↗
              </a>
            </>
          )}
        </div>
      </div>

      <div class="max-w-md">
        <label for="kisa-liste-ad" class="block text-sm font-medium text-[var(--color-muted)]">
          Kısa liste başlığı
        </label>
        <input
          id="kisa-liste-ad"
          type="text"
          maxLength={60}
          value={title}
          onInput={(e) => onTitleChange((e.currentTarget as HTMLInputElement).value)}
          class="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-base text-[var(--color-ink)]"
        />
      </div>

      {entries.length === 0 ? (
        <p class="rounded-xl bg-[var(--color-surface-alt)] p-4 text-sm text-[var(--color-muted)]">
          Plandaki duraklardan “+ Kısa liste”ye basarak en az 2 seçenek ekle.
        </p>
      ) : (
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry, idx) => {
            const key = `${entry.kind}:${entry.slug}`;
            const voted = votedKey === key;
            return (
              <li
                key={key}
                class={`flex h-full flex-col gap-3 rounded-2xl border p-4 ${
                  voted ? 'border-[var(--color-ink)]' : 'border-[var(--color-border)]'
                } bg-[var(--color-surface)]`}
              >
                <div class="space-y-1">
                  <p class="text-sm text-[var(--color-muted)]">
                    {idx + 1}. seçenek · {entry.neighborhoodLabel} · {entry.priceLabel}
                  </p>
                  <h3 class="text-lg font-semibold text-[var(--color-ink)]">
                    <a href={entry.detailPath} class="hover:underline">
                      {entry.name}
                    </a>
                  </h3>
                  <p class="text-sm text-[var(--color-muted)]">{entry.subtitle}</p>
                </div>
                <div class="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-3">
                  <button
                    type="button"
                    aria-pressed={voted}
                    onClick={() => {
                      setVotedKey(voted ? '' : key);
                      onStatus(voted ? 'Oyun kaldırıldı.' : `Oyun: ${entry.name}`);
                    }}
                    class={`${CHIP_BASE} ${voted ? CHIP_ON : CHIP_OFF}`}
                  >
                    {voted ? 'Oyum Bu ✓' : 'Bunu Seç'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove({ kind: entry.kind, slug: entry.slug })}
                    class="min-h-10 px-2 text-sm font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  >
                    Çıkar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
