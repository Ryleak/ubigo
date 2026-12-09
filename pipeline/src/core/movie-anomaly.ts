import type { Movie } from '../schemas/index.js';
import type { AnomalyViolation, SourceRunMetric } from './anomaly.js';

export interface MovieFieldCoverage {
  total: number;
  validTitleRatio: number;
  validReleaseDateRatio: number;
  validGenresRatio: number;
  validPosterOrOverviewRatio: number;
}

export interface MovieAnomalyGateInput {
  previousMovies: readonly Movie[];
  nextMovies: readonly Movie[];
  sourceRuns: readonly SourceRunMetric[];
  maxDropRatio?: number;
  maxValidationFailureRatio?: number;
}

export interface MovieAnomalyReport {
  passed: boolean;
  violations: AnomalyViolation[];
  previousActiveCount: number;
  nextActiveCount: number;
  coverage: {
    previous: MovieFieldCoverage;
    next: MovieFieldCoverage;
  };
  markdownSummary: string;
}

export function computeMovieFieldCoverage(movies: readonly Movie[]): MovieFieldCoverage {
  const total = movies.length;
  if (total === 0) {
    return {
      total: 0,
      validTitleRatio: 0,
      validReleaseDateRatio: 0,
      validGenresRatio: 0,
      validPosterOrOverviewRatio: 0,
    };
  }

  let titles = 0;
  let dates = 0;
  let genres = 0;
  let metaRich = 0;

  for (const m of movies) {
    if (m.name.trim().length > 0) titles += 1;
    if (/^\d{4}-\d{2}-\d{2}$/.test(m.releaseDateTR)) dates += 1;
    if (m.genres.length > 0) genres += 1;
    if (Boolean(m.posterUrl) || Boolean(m.overview)) metaRich += 1;
  }

  return {
    total,
    validTitleRatio: titles / total,
    validReleaseDateRatio: dates / total,
    validGenresRatio: genres / total,
    validPosterOrOverviewRatio: metaRich / total,
  };
}

/**
 * Evaluates cinema pipeline output before publishing:
 * - Halts if active movie dataset is empty
 * - Halts if active count drops > 40% vs previous run
 * - Halts if any source drops > 40% (previous >= 5) or validation failure spike > 30%
 * - Halts if core field completeness collapses
 */
export function evaluateMovieAnomalyGate(input: MovieAnomalyGateInput): MovieAnomalyReport {
  const maxDropRatio = input.maxDropRatio ?? 0.4;
  const maxFailureRatio = input.maxValidationFailureRatio ?? 0.3;

  const prevActive = input.previousMovies.filter((m) => m.status === 'active');
  const nextActive = input.nextMovies.filter((m) => m.status === 'active');

  const prevCoverage = computeMovieFieldCoverage(prevActive);
  const nextCoverage = computeMovieFieldCoverage(nextActive);
  const violations: AnomalyViolation[] = [];

  if (nextActive.length === 0) {
    violations.push({
      code: 'EMPTY_DATASET',
      message: 'Aktif film sayısı 0 — boş sinema verisi yayını durduruldu.',
      observed: 0,
      threshold: 1,
    });
  }

  if (prevActive.length > 0) {
    const dropRatio = (prevActive.length - nextActive.length) / prevActive.length;
    if (dropRatio > maxDropRatio) {
      violations.push({
        code: 'COUNT_DROP_EXCEEDED',
        message: `Aktif film sayısı %${Math.round(dropRatio * 100)} azaldı (${prevActive.length} -> ${nextActive.length}; sınır %${Math.round(maxDropRatio * 100)}).`,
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
          message: `[${run.source}] gelen filmlerin %${Math.round(failureRatio * 100)} kadarı şema/XSS doğrulamasından geçemedi (${run.skippedCount}/${run.rawCount}).`,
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
          message: `[${run.source}] film sayısı %${Math.round(sourceDrop * 100)} azaldı (${run.previousItemCount} -> ${run.validCount}; sınır %${Math.round(maxDropRatio * 100)}).`,
          observed: Number(sourceDrop.toFixed(3)),
          threshold: maxDropRatio,
        });
      }
    }
  }

  if (nextActive.length > 0) {
    if (nextCoverage.validTitleRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Film adı doluluk oranı çöktü: %${Math.round(nextCoverage.validTitleRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validTitleRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.validReleaseDateRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Vizyon tarihi doluluk oranı çöktü: %${Math.round(nextCoverage.validReleaseDateRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validReleaseDateRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
    if (nextCoverage.validGenresRatio < 0.95) {
      violations.push({
        code: 'FIELD_COMPLETENESS_COLLAPSE',
        message: `Tür alanı doluluk oranı çöktü: %${Math.round(nextCoverage.validGenresRatio * 100)} (< %95).`,
        observed: Number(nextCoverage.validGenresRatio.toFixed(3)),
        threshold: 0.95,
      });
    }
  }

  const passed = violations.length === 0;
  const lines = [
    passed ? '## ✓ Sinema Anomali Kapısı Geçti' : '## ✗ Sinema Anomali Kapısı DURDURULDU',
    `- Önceki aktif film: ${prevActive.length}`,
    `- Yeni aktif film: ${nextActive.length}`,
    `- Doluluk (ad/vizyon/tür/özet-poster): %${Math.round(nextCoverage.validTitleRatio * 100)} / %${Math.round(nextCoverage.validReleaseDateRatio * 100)} / %${Math.round(nextCoverage.validGenresRatio * 100)} / %${Math.round(nextCoverage.validPosterOrOverviewRatio * 100)}`,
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
