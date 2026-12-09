import type { UbigoEvent } from '../schemas/index.js';
import type { AnomalyViolation, SourceRunMetric } from './anomaly.js';

export interface EventFieldCoverage {
  total: number;
  validNameRatio: number;
  validStartsAtRatio: number;
  validVenueRatio: number;
  validTicketsRatio: number;
}

export interface EventAnomalyGateInput {
  previousEvents: readonly UbigoEvent[];
  nextEvents: readonly UbigoEvent[];
  sourceRuns: readonly SourceRunMetric[];
  maxDropRatio?: number;
  maxValidationFailureRatio?: number;
}

export interface EventAnomalyReport {
  passed: boolean;
  violations: AnomalyViolation[];
  previousActiveCount: number;
  nextActiveCount: number;
  coverage: {
    previous: EventFieldCoverage;
    next: EventFieldCoverage;
  };
  markdownSummary: string;
}

export function computeEventFieldCoverage(events: readonly UbigoEvent[]): EventFieldCoverage {
  const total = events.length;
  if (total === 0) {
    return {
      total: 0,
      validNameRatio: 0,
      validStartsAtRatio: 0,
      validVenueRatio: 0,
      validTicketsRatio: 0,
    };
  }

  let names = 0;
  let starts = 0;
  let venues = 0;
  let tickets = 0;

  for (const ev of events) {
    if (ev.name.trim().length > 1) names += 1;
    if (!Number.isNaN(Date.parse(ev.startsAt))) starts += 1;
    if (ev.venue.name.trim().length > 1) venues += 1;
    if (ev.tickets.length > 0) tickets += 1;
  }

  return {
    total,
    validNameRatio: names / total,
    validStartsAtRatio: starts / total,
    validVenueRatio: venues / total,
    validTicketsRatio: tickets / total,
  };
}

/**
 * Evaluates event pipeline output before publishing:
 * - Halts if dataset is empty
 * - Halts if active event count drops > 40% vs previous run
 * - Halts if any source drops > 40% (when previous >= 5) or fails validation > 30%
 * - Halts if core field completeness collapses
 */
export function evaluateEventAnomalyGate(input: EventAnomalyGateInput): EventAnomalyReport {
  const maxDropRatio = input.maxDropRatio ?? 0.4;
  const maxFailureRatio = input.maxValidationFailureRatio ?? 0.3;

  const prevActive = input.previousEvents.filter((e) => e.status === 'active');
  const nextActive = input.nextEvents.filter((e) => e.status === 'active');

  const prevCoverage = computeEventFieldCoverage(prevActive);
  const nextCoverage = computeEventFieldCoverage(nextActive);
  const violations: AnomalyViolation[] = [];

  if (nextActive.length === 0) {
    violations.push({
      code: 'EMPTY_DATASET',
      message: 'Aktif etkinlik sayısı 0 — boş etkinlik verisi yayını durduruldu.',
      observed: 0,
      threshold: 1,
    });
  }

  if (prevActive.length > 0) {
    const dropRatio = (prevActive.length - nextActive.length) / prevActive.length;
    if (dropRatio > maxDropRatio) {
      violations.push({
        code: 'COUNT_DROP_EXCEEDED',
        message: `Aktif etkinlik sayısı %${Math.round(dropRatio * 100)} azaldı (${prevActive.length} -> ${nextActive.length}; sınır %${Math.round(maxDropRatio * 100)}).`,
        observed: Number(dropRatio.toFixed(3)),
        threshold: maxDropRatio,
      });
    }
  }

  for (const run of input.sourceRuns) {
    if (run.status === 'ok' && run.rawCount >= 4) {
      const failureRatio = run.skippedCount / run.rawCount;
      if (failureRatio > maxFailureRatio) {
        violations.push({
          code: 'VALIDATION_FAILURE_SPIKE',
          message: `[${run.source}] gelen etkinliklerin %${Math.round(failureRatio * 100)} kadarı şema/XSS doğrulamasından geçemedi (${run.skippedCount}/${run.rawCount}).`,
          observed: Number(failureRatio.toFixed(3)),
          threshold: maxFailureRatio,
        });
      }
    }

    if (run.status === 'ok' && run.previousItemCount !== undefined && run.previousItemCount >= 5) {
      const sourceDrop = (run.previousItemCount - run.validCount) / run.previousItemCount;
      if (sourceDrop > maxDropRatio) {
        violations.push({
          code: 'SOURCE_DROP_EXCEEDED',
          message: `[${run.source}] etkinlik sayısı %${Math.round(sourceDrop * 100)} azaldı (${run.previousItemCount} -> ${run.validCount}; sınır %${Math.round(maxDropRatio * 100)}).`,
          observed: Number(sourceDrop.toFixed(3)),
          threshold: maxDropRatio,
        });
      }
    }
  }

  if (nextActive.length > 0) {
    if (nextCoverage.validNameRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Etkinlik adı doluluk oranı çöktü: %${Math.round(nextCoverage.validNameRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validNameRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.validStartsAtRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Başlangıç saati doluluk oranı çöktü: %${Math.round(nextCoverage.validStartsAtRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validStartsAtRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.validVenueRatio < 0.9) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Mekan adı doluluk oranı çöktü: %${Math.round(nextCoverage.validVenueRatio * 100)} (< %90).`,
        observed: Number(nextCoverage.validVenueRatio.toFixed(3)),
        threshold: 0.9,
      });
    }
    if (nextCoverage.validTicketsRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Bilet/kaynak linki doluluk oranı çöktü: %${Math.round(nextCoverage.validTicketsRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validTicketsRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
  }

  const passed = violations.length === 0;
  const lines = [
    passed ? '## ✓ Etkinlik Anomali Kapısı Geçti' : '## ✗ Etkinlik Anomali Kapısı DURDURULDU',
    `- Önceki aktif etkinlik: ${prevActive.length}`,
    `- Yeni aktif etkinlik: ${nextActive.length}`,
    `- Doluluk (ad/tarih/mekan/bilet): %${Math.round(nextCoverage.validNameRatio * 100)} / %${Math.round(nextCoverage.validStartsAtRatio * 100)} / %${Math.round(nextCoverage.validVenueRatio * 100)} / %${Math.round(nextCoverage.validTicketsRatio * 100)}`,
  ];
  if (violations.length > 0) {
    lines.push('### İhlaller');
    for (const v of violations) {
      lines.push(`- **${v.code}:** ${v.message}`);
    }
  }

  return {
    passed,
    violations,
    previousActiveCount: prevActive.length,
    nextActiveCount: nextActive.length,
    coverage: {
      previous: prevCoverage,
      next: nextCoverage,
    },
    markdownSummary: lines.join('\n'),
  };
}
