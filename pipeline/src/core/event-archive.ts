import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EventListSchema, type UbigoEvent } from '../schemas/index.js';

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export interface EventArchivePartition {
  active: UbigoEvent[];
  archivedByMonth: Map<string, UbigoEvent[]>;
  archivedCount: number;
}

/**
 * Splits active vs finished events based on the latest session timestamp.
 * Updates multi-session events' top-level `startsAt` to their next upcoming session.
 */
export function partitionEventsForArchive(
  events: readonly UbigoEvent[],
  now: Date,
): EventArchivePartition {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const active: UbigoEvent[] = [];
  const archivedByMonth = new Map<string, UbigoEvent[]>();
  let archivedCount = 0;

  for (const ev of events) {
    const sortedSessions = [...ev.sessions].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    );
    const lastSession = sortedSessions[sortedSessions.length - 1];
    const latestEndStr = lastSession?.endsAt ?? lastSession?.startsAt ?? ev.endsAt ?? ev.startsAt;
    const latestEndMs = Date.parse(latestEndStr);

    if (ev.status === 'past' || (!Number.isNaN(latestEndMs) && latestEndMs < nowMs)) {
      const monthKey = latestEndStr.slice(0, 7);
      const bucket = archivedByMonth.get(monthKey) ?? [];
      bucket.push({ ...ev, status: 'past', updatedAt: nowIso });
      archivedByMonth.set(monthKey, bucket);
      archivedCount += 1;
      continue;
    }

    const nextUpcoming = sortedSessions.find((s) => Date.parse(s.endsAt ?? s.startsAt) >= nowMs);
    if (nextUpcoming && nextUpcoming.startsAt !== ev.startsAt) {
      active.push({
        ...ev,
        startsAt: nextUpcoming.startsAt,
        ...(nextUpcoming.endsAt ? { endsAt: nextUpcoming.endsAt } : {}),
      });
    } else {
      active.push(ev);
    }
  }

  active.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return { active, archivedByMonth, archivedCount };
}

/**
 * Persists archived events into `data/<city>/events/archive/YYYY-MM.json`, merging with existing records.
 */
export async function mergeAndWriteArchiveMonths(
  cityDir: string,
  archivedByMonth: ReadonlyMap<string, readonly UbigoEvent[]>,
): Promise<void> {
  if (archivedByMonth.size === 0) return;
  const archiveDir = path.join(cityDir, 'events', 'archive');
  await mkdir(archiveDir, { recursive: true });

  for (const [month, items] of archivedByMonth.entries()) {
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const archiveFile = path.join(archiveDir, `${month}.json`);
    const existingArchive = (await fileExists(archiveFile))
      ? EventListSchema.parse(JSON.parse(await readFile(archiveFile, 'utf8')) as unknown)
      : [];
    const mergedMap = new Map(existingArchive.map((e) => [e.id, e]));
    for (const item of items) mergedMap.set(item.id, item);

    const sorted = [...mergedMap.values()].sort(
      (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
    );
    await writeFile(archiveFile, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
  }
}

const WITHDRAWN_AFTER_MS = 4 * 24 * 60 * 60 * 1000;

/**
 * Kaynağı hâlâ okunduğu halde 4 gündür listesinde görünmeyen gelecek etkinlik iptal edilmiş sayılır:
 * yayından çekilir, kayıt silinmeyip `stale` olarak aylık arşiv dosyasında kalır.
 * Elle eklenen kayıtlara ve kaynağın listelediği son tarihten sonrasına dokunulmaz.
 */
export function splitWithdrawnEvents(
  events: readonly UbigoEvent[],
  sourceHorizon: ReadonlyMap<string, number>,
  curatedIds: ReadonlySet<string>,
  now: Date,
): { kept: UbigoEvent[]; withdrawnByMonth: Map<string, UbigoEvent[]>; withdrawnCount: number } {
  const nowMs = now.getTime();
  const kept: UbigoEvent[] = [];
  const withdrawnByMonth = new Map<string, UbigoEvent[]>();
  let withdrawnCount = 0;

  for (const ev of events) {
    const startMs = Date.parse(ev.startsAt);
    const withdrawn =
      !ev.verified &&
      !curatedIds.has(ev.id) &&
      startMs > nowMs &&
      nowMs - Date.parse(ev.lastSeen) > WITHDRAWN_AFTER_MS &&
      ev.sources.every((s) => startMs <= (sourceHorizon.get(s.source) ?? 0));
    if (!withdrawn) {
      kept.push(ev);
      continue;
    }
    const month = ev.startsAt.slice(0, 7);
    const bucket = withdrawnByMonth.get(month) ?? [];
    bucket.push({ ...ev, status: 'stale', updatedAt: now.toISOString() });
    withdrawnByMonth.set(month, bucket);
    withdrawnCount += 1;
  }
  return { kept, withdrawnByMonth, withdrawnCount };
}
