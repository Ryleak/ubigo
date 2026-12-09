import type { Place } from '../schemas/index.js';

export type AnomalyCode =
  | 'EMPTY_DATASET'
  | 'COUNT_DROP_EXCEEDED'
  | 'SOURCE_DROP_EXCEEDED'
  | 'VALIDATION_FAILURE_SPIKE'
  | 'FIELD_COMPLETENESS_COLLAPSE';

export interface AnomalyViolation {
  code: AnomalyCode;
  message: string;
  observed: number;
  threshold: number;
}

export interface SourceRunMetric {
  source: string;
  status: 'ok' | 'not-modified' | 'skipped' | 'error';
  rawCount: number;
  validCount: number;
  skippedCount: number;
  previousItemCount?: number;
}

export interface FieldCoverage {
  total: number;
  validNameRatio: number;
  validGeoRatio: number;
  addressRatio: number;
  openingHoursRatio: number;
  subcategoriesRatio: number;
}

export interface AnomalyGateInput {
  previousPlaces: readonly Place[];
  nextPlaces: readonly Place[];
  sourceRuns: readonly SourceRunMetric[];
  maxDropRatio?: number;
  maxValidationFailureRatio?: number;
}

export interface AnomalyReport {
  passed: boolean;
  violations: AnomalyViolation[];
  previousActiveCount: number;
  nextActiveCount: number;
  coverage: {
    previous: FieldCoverage;
    next: FieldCoverage;
  };
  markdownSummary: string;
}

export function computeFieldCoverage(places: readonly Place[]): FieldCoverage {
  const total = places.length;
  if (total === 0) {
    return {
      total: 0,
      validNameRatio: 0,
      validGeoRatio: 0,
      addressRatio: 0,
      openingHoursRatio: 0,
      subcategoriesRatio: 0,
    };
  }

  let names = 0;
  let geos = 0;
  let addresses = 0;
  let hours = 0;
  let subcats = 0;

  for (const p of places) {
    if (p.name.trim().length > 1) names += 1;
    if (Number.isFinite(p.geo.lat) && Number.isFinite(p.geo.lng)) geos += 1;
    if (p.address.trim().length > 3) addresses += 1;
    if (p.openingHours && p.openingHours.trim().length > 0) hours += 1;
    if (p.subcategories.length > 0) subcats += 1;
  }

  return {
    total,
    validNameRatio: names / total,
    validGeoRatio: geos / total,
    addressRatio: addresses / total,
    openingHoursRatio: hours / total,
    subcategoriesRatio: subcats / total,
  };
}

/**
 * Evaluates pipeline output before publishing:
 * - Halts if dataset is empty
 * - Halts if active count drops > 40% compared to previous run (total or per-source)
 * - Halts if Zod/XSS validation rejection rate exceeds 30%
 * - Halts if required/expected field completeness collapses
 */
export function evaluateAnomalyGate(input: AnomalyGateInput): AnomalyReport {
  const maxDropRatio = input.maxDropRatio ?? 0.4;
  const maxFailureRatio = input.maxValidationFailureRatio ?? 0.3;

  const prevActive = input.previousPlaces.filter((p) => p.status === 'active');
  const nextActive = input.nextPlaces.filter((p) => p.status === 'active');

  const prevCoverage = computeFieldCoverage(prevActive);
  const nextCoverage = computeFieldCoverage(nextActive);
  const violations: AnomalyViolation[] = [];

  if (nextActive.length === 0) {
    violations.push({
      code: 'EMPTY_DATASET',
      message: 'Aktif mekan sayısı 0 — boş veri seti yayını durduruldu.',
      observed: 0,
      threshold: 1,
    });
  }

  if (prevActive.length > 0) {
    const dropRatio = (prevActive.length - nextActive.length) / prevActive.length;
    if (dropRatio > maxDropRatio) {
      violations.push({
        code: 'COUNT_DROP_EXCEEDED',
        message: `Aktif mekan sayısı %${Math.round(dropRatio * 100)} azaldı (${prevActive.length} -> ${nextActive.length}; sınır %${Math.round(maxDropRatio * 100)}).`,
        observed: Number(dropRatio.toFixed(3)),
        threshold: maxDropRatio,
      });
    }
  }

  for (const run of input.sourceRuns) {
    if (run.status === 'ok' && run.rawCount >= 5) {
      const failureRatio = run.skippedCount / run.rawCount;
      if (failureRatio > maxFailureRatio) {
        violations.push({
          code: 'VALIDATION_FAILURE_SPIKE',
          message: `[${run.source}] gelen kayıtların %${Math.round(failureRatio * 100)} kadarı şema/XSS doğrulamasından geçemedi (${run.skippedCount}/${run.rawCount}).`,
          observed: Number(failureRatio.toFixed(3)),
          threshold: maxFailureRatio,
        });
      }
    }

    if (run.status === 'ok' && run.previousItemCount !== undefined && run.previousItemCount >= 10) {
      const sourceDrop = (run.previousItemCount - run.validCount) / run.previousItemCount;
      if (sourceDrop > maxDropRatio) {
        violations.push({
          code: 'SOURCE_DROP_EXCEEDED',
          message: `[${run.source}] kayıt sayısı %${Math.round(sourceDrop * 100)} azaldı (${run.previousItemCount} -> ${run.validCount}; sınır %${Math.round(maxDropRatio * 100)}).`,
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
        message: `Ad doluluk oranı çöktü: %${Math.round(nextCoverage.validNameRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validNameRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.validGeoRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Konum (geo) doluluk oranı çöktü: %${Math.round(nextCoverage.validGeoRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validGeoRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.addressRatio < 0.75) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Adres doluluk oranı çöktü: %${Math.round(nextCoverage.addressRatio * 100)} (< %75).`,
        observed: Number(nextCoverage.addressRatio.toFixed(3)),
        threshold: 0.75,
      });
    }
    if (nextCoverage.subcategoriesRatio < 0.9) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Alt tür doluluk oranı çöktü: %${Math.round(nextCoverage.subcategoriesRatio * 100)} (< %90).`,
        observed: Number(nextCoverage.subcategoriesRatio.toFixed(3)),
        threshold: 0.9,
      });
    }
    // Çalışma saati karşılaştırması yalnız iki çalıştırmada da bulunan kayıtlar üzerinden yapılır;
    // böylece saat bilgisi seyrek yeni kaynak kayıtlarının eklenmesi "çöküş" sayılmaz.
    const nextIds = new Set(nextActive.map((p) => p.id));
    const prevIds = new Set(prevActive.map((p) => p.id));
    const prevShared = computeFieldCoverage(prevActive.filter((p) => nextIds.has(p.id)));
    const nextShared = computeFieldCoverage(nextActive.filter((p) => prevIds.has(p.id)));
    if (
      prevShared.total >= 10 &&
      prevShared.openingHoursRatio >= 0.3 &&
      nextShared.openingHoursRatio < prevShared.openingHoursRatio * 0.5
    ) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Çalışma saati doluluğu yarıdan fazla düştü: %${Math.round(prevShared.openingHoursRatio * 100)} -> %${Math.round(nextShared.openingHoursRatio * 100)}.`,
        observed: Number(nextShared.openingHoursRatio.toFixed(3)),
        threshold: Number((prevShared.openingHoursRatio * 0.5).toFixed(3)),
      });
    }
  }

  const passed = violations.length === 0;
  const lines = [
    passed ? '## ✓ Anomali Kapısı Geçti' : '## ✗ Anomali Kapısı DURDURULDU',
    `- Önceki aktif mekan: ${prevActive.length}`,
    `- Yeni aktif mekan: ${nextActive.length}`,
    `- Doluluk (ad/geo/adres/saat): %${Math.round(nextCoverage.validNameRatio * 100)} / %${Math.round(nextCoverage.validGeoRatio * 100)} / %${Math.round(nextCoverage.addressRatio * 100)} / %${Math.round(nextCoverage.openingHoursRatio * 100)}`,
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

/**
 * Tek kaynağın bozulması (site yenilenmesi, boş sayfa) bütün akışı durdurmasın diye kaynak bazında
 * karantina nedeni. Karantinadaki kaynağın yeni kayıtları alınmaz, eldeki kayıtları korunur ve
 * kaynak `error` işaretlenir; günlük sağlık kontrolü bunu bildirir.
 */
export function sourceQuarantineReason(
  run: SourceRunMetric,
  maxFailureRatio = 0.3,
): string | undefined {
  if (run.status !== 'ok') return undefined;
  if (run.rawCount >= 4 && run.skippedCount / run.rawCount > maxFailureRatio) {
    return `Kayıtların ${run.skippedCount}/${run.rawCount} kadarı doğrulamadan geçmedi; kaynak karantinada.`;
  }
  if ((run.previousItemCount ?? 0) >= 5 && run.validCount === 0) {
    return `Kaynak ${run.previousItemCount} kayıttan 0 kayda düştü; sayfa yapısı değişmiş olabilir.`;
  }
  return undefined;
}
