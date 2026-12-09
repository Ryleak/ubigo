import { useState } from 'preact/hooks';
import { formatDistance, haversineKm } from '../../lib/geo';
import { ADD_BLOCK_OPTIONS, canMovePlanBlock } from '../../lib/plan-itinerary';
import {
  formatMinutesClock,
  type GeneratedPlan,
  type PlanBlock,
  type PlanBlockItem,
  type PlanSlotId,
} from '../../lib/planner';
import { isSafeHttpsUrl } from '../../lib/site';
import { BTN_ICON, BTN_SECONDARY, SELECT } from './styles';

const KIND_LABELS: Record<PlanBlockItem['kind'], string> = {
  p: 'Mekan',
  e: 'Etkinlik',
  m: 'Sinema',
};

/** "Değiştir" panelinde ilk açılışta gösterilen alternatif sayısı. */
const ALT_PREVIEW = 6;

export interface PlanTimelineProps {
  plan: GeneratedPlan;
  shortlistKeys: ReadonlySet<string>;
  onSwap: (blockIndex: number, alternativeId: string) => void;
  onMove: (blockIndex: number, dir: -1 | 1) => void;
  onRemove: (blockIndex: number) => void;
  onAdd: (day: number, slot: PlanSlotId) => void;
  onToggleShortlist: (item: PlanBlockItem) => void;
}

function IconArrow({ up }: { up: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
      <path
        d={up ? 'M10 15V5m0 0-4 4m4-4 4 4' : 'M10 5v10m0 0-4-4m4 4 4-4'}
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function IconClose() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
      <path
        d="M5 5l10 10M15 5 5 15"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
      />
    </svg>
  );
}

interface DayGroup {
  day: number;
  blocks: PlanBlock[];
}

function groupByDay(plan: GeneratedPlan): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const block of plan.blocks) {
    const day = block.day ?? 0;
    let group = groups.find((g) => g.day === day);
    if (!group) {
      group = { day, blocks: [] };
      groups.push(group);
    }
    group.blocks.push(block);
  }
  for (const info of plan.days ?? []) {
    if (!groups.some((g) => g.day === info.index)) groups.push({ day: info.index, blocks: [] });
  }
  return groups.sort((a, b) => a.day - b.day);
}

function AddBlockControl({ day, onAdd }: { day: number; onAdd: PlanTimelineProps['onAdd'] }) {
  const [slot, setSlot] = useState<PlanSlotId>(ADD_BLOCK_OPTIONS[0]?.slot ?? 'kahve');
  const selectId = `plan-blok-ekle-${day}`;
  return (
    <div class="flex flex-col gap-2 rounded-2xl border border-dashed border-[var(--color-border)] p-4 sm:flex-row sm:items-end">
      <div class="sm:w-64">
        <label for={selectId} class="block text-sm font-medium text-[var(--color-muted)]">
          Güne blok ekle
        </label>
        <select
          id={selectId}
          value={slot}
          onChange={(e) => setSlot((e.currentTarget as HTMLSelectElement).value as PlanSlotId)}
          class={`mt-1 ${SELECT}`}
        >
          {ADD_BLOCK_OPTIONS.map((opt) => (
            <option key={opt.slot} value={opt.slot}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <button type="button" class={BTN_SECONDARY} onClick={() => onAdd(day, slot)}>
        Ekle
      </button>
    </div>
  );
}

export default function PlanTimeline({
  plan,
  shortlistKeys,
  onSwap,
  onMove,
  onRemove,
  onAdd,
  onToggleShortlist,
}: PlanTimelineProps) {
  const [openAlt, setOpenAlt] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const selectedIds = new Set(plan.blocks.map((b) => b.selected.id));
  const groups = groupByDay(plan);
  const multi = groups.length > 1;

  return (
    <div class="space-y-8">
      {groups.map((group) => {
        const info = plan.days?.[group.day];
        return (
          <div key={group.day} class="space-y-3">
            {multi && info && (
              <div class="space-y-0.5 border-b border-[var(--color-border)] pb-2">
                <h3 class="text-lg font-semibold text-[var(--color-ink)]">
                  {info.dateLabel} · {info.neighborhoodLabel}
                </h3>
                <p class="text-sm text-[var(--color-muted)]">{info.theme}</p>
              </div>
            )}
            <ol
              class="space-y-3"
              aria-label={
                group.day === 0
                  ? 'Zaman çizelgeli plan durakları'
                  : `Zaman çizelgeli plan durakları, ${group.day + 1}. gün`
              }
            >
              {group.blocks.map((block) => {
                const item = block.selected;
                const n = block.index + 1;
                const altsOpen = openAlt === block.index;
                const alternatives = block.alternatives.filter((a) => !selectedIds.has(a.id));
                const showAll = expanded.has(block.index);
                const visibleAlts = showAll ? alternatives : alternatives.slice(0, ALT_PREVIEW);
                const prev = plan.blocks[block.index - 1];
                const prevGeo =
                  prev && (prev.day ?? 0) === (block.day ?? 0) ? prev.selected.geo : undefined;
                const inShortlist = shortlistKeys.has(`${item.kind}:${item.slug}`);
                const canUp = canMovePlanBlock(plan, block.index, -1);
                const canDown = canMovePlanBlock(plan, block.index, 1);

                return (
                  <li key={`${block.index}-${item.id}`} class="space-y-2">
                    {block.travelEstimate && (
                      <p class="flex items-center gap-2 pl-4 text-sm text-[var(--color-muted)]">
                        <span aria-hidden="true">↓</span>
                        <span>
                          Sonraki durağa {block.travelEstimate}
                          {block.travelTight ? ' · süre dar, erken çık' : ''}
                        </span>
                      </p>
                    )}

                    <article class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5">
                      <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div class="min-w-0 space-y-1.5">
                          <p class="text-sm text-[var(--color-muted)]">
                            <span class="font-semibold text-[var(--color-ink)]">
                              {formatMinutesClock(item.startMin)}–{formatMinutesClock(item.endMin)}
                            </span>{' '}
                            · {n}. {block.roleLabel}
                            {item.weather ? ` · ${item.weather.shortText}` : ''}
                          </p>
                          <h3 class="text-lg font-semibold text-[var(--color-ink)]">
                            <a href={item.detailPath} class="hover:underline">
                              {item.name}
                            </a>
                          </h3>
                          <p class="text-sm text-[var(--color-muted)]">
                            {KIND_LABELS[item.kind]} · {item.categoryLabel} · {item.subtitle}
                          </p>
                          <div class="flex flex-wrap items-center gap-2 text-xs font-medium">
                            <span class="rounded-full bg-[var(--color-surface-alt)] px-2.5 py-1 text-[var(--color-ink)]">
                              {item.priceLabel}
                            </span>
                            <span class="rounded-full bg-[var(--color-free-soft)] px-2.5 py-1 text-[var(--color-free-ink)]">
                              {item.openStatusLabel}
                            </span>
                          </div>
                          {item.hoursText && (
                            <p class="text-xs text-[var(--color-muted)]">
                              Çalışma saatleri: {item.hoursText}
                            </p>
                          )}
                        </div>

                        <div class="flex flex-wrap items-center gap-2 lg:max-w-sm lg:shrink-0 lg:justify-end">
                          {alternatives.length > 0 && (
                            <button
                              type="button"
                              aria-expanded={altsOpen}
                              onClick={() => setOpenAlt(altsOpen ? null : block.index)}
                              class={BTN_SECONDARY}
                            >
                              {altsOpen
                                ? 'Alternatifleri gizle'
                                : `Değiştir (${alternatives.length})`}
                            </button>
                          )}
                          <a
                            href={item.googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            class={BTN_SECONDARY}
                          >
                            Yol tarifi ↗
                          </a>
                          {item.externalUrl && isSafeHttpsUrl(item.externalUrl) && (
                            <a
                              href={item.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              class={BTN_SECONDARY}
                            >
                              {item.externalLabel ?? 'Detay ↗'}
                            </a>
                          )}
                          <button
                            type="button"
                            aria-pressed={inShortlist}
                            onClick={() => onToggleShortlist(item)}
                            class={BTN_SECONDARY}
                          >
                            {inShortlist ? 'Kısa listede ✓' : '+ Kısa liste'}
                          </button>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              class={BTN_ICON}
                              disabled={!canUp}
                              aria-label={`${n}. durağı yukarı taşı`}
                              onClick={() => onMove(block.index, -1)}
                            >
                              <IconArrow up />
                            </button>
                            <button
                              type="button"
                              class={BTN_ICON}
                              disabled={!canDown}
                              aria-label={`${n}. durağı aşağı taşı`}
                              onClick={() => onMove(block.index, 1)}
                            >
                              <IconArrow up={false} />
                            </button>
                            <button
                              type="button"
                              class={BTN_ICON}
                              disabled={plan.blocks.length <= 1}
                              aria-label={`${n}. durağı plandan çıkar`}
                              onClick={() => {
                                setOpenAlt(null);
                                onRemove(block.index);
                              }}
                            >
                              <IconClose />
                            </button>
                          </div>
                        </div>
                      </div>

                      {altsOpen && alternatives.length > 0 && (
                        <div
                          role="region"
                          aria-label={`${n}. durak alternatifleri`}
                          class="mt-4 space-y-3 border-t border-[var(--color-border)] pt-4"
                        >
                          <p class="text-sm text-[var(--color-muted)]">
                            Bu saat aralığına, bütçene ve tercihlerine uyan seçenekler. Mesafe bir
                            önceki duraktan.
                          </p>
                          <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {visibleAlts.map((alt) => {
                              const dist = prevGeo ? haversineKm(prevGeo, alt.geo) : undefined;
                              return (
                                <li
                                  key={alt.id}
                                  class="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-3"
                                >
                                  <div class="min-w-0 space-y-0.5">
                                    <p class="truncate text-sm font-semibold text-[var(--color-ink)]">
                                      {alt.name}
                                    </p>
                                    <p class="text-xs text-[var(--color-muted)]">
                                      {formatMinutesClock(alt.startMin)}–
                                      {formatMinutesClock(alt.endMin)} · {KIND_LABELS[alt.kind]} ·{' '}
                                      {alt.neighborhoodLabel} · {alt.priceLabel}
                                      {dist !== undefined ? ` · ${formatDistance(dist)}` : ''}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenAlt(null);
                                      onSwap(block.index, alt.id);
                                    }}
                                    class={BTN_SECONDARY}
                                  >
                                    Bunu Seç
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                          {alternatives.length > ALT_PREVIEW && (
                            <button
                              type="button"
                              class={BTN_SECONDARY}
                              aria-expanded={showAll}
                              onClick={() => {
                                const next = new Set(expanded);
                                if (showAll) next.delete(block.index);
                                else next.add(block.index);
                                setExpanded(next);
                              }}
                            >
                              {showAll
                                ? 'Daha az göster'
                                : `Tüm alternatifler (${alternatives.length})`}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </li>
                );
              })}
            </ol>
            <AddBlockControl day={group.day} onAdd={onAdd} />
          </div>
        );
      })}
    </div>
  );
}
