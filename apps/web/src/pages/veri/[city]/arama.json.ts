import type { APIRoute, GetStaticPaths } from 'astro';
import { getCityBundle, getEnabledCities } from '../../../lib/data';
import { EVENT_TYPE_LABELS, formatEventDateParts, getIstanbulDateKey } from '../../../lib/events';
import type { RawSearchTuple } from '../../../lib/global-search';
import { GUIDES, toGuideCard } from '../../../lib/guides';
import { CATEGORY_LABELS, MOOD_LABELS } from '../../../lib/labels';
import { liveEvents } from '../../../lib/live';

export const getStaticPaths: GetStaticPaths = () =>
  getEnabledCities().map((city) => ({ params: { city: city.slug } }));

export const GET: APIRoute = ({ params }) => {
  const citySlug = params.city ?? 'ankara';
  const bundle = getCityBundle(citySlug);
  const now = new Date();
  const rows: RawSearchTuple[] = [];

  // 1. Rehberler
  if (citySlug === 'ankara') {
    for (const guide of GUIDES) {
      const card = toGuideCard(guide, now);
      rows.push([
        'g',
        card.slug,
        card.title,
        card.meta,
        `${card.lede} ${card.keywords}`.slice(0, 220),
      ]);
    }
  }

  // 2. Aktif etkinlikler ve atölyeler (workshop, konser, tiyatro, stand-up…)
  for (const ev of liveEvents(bundle.events, now)) {
    const typeLabel = EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType;
    const d = formatEventDateParts(ev.startsAt, ev.allDay);
    const when = ev.allDay ? 'Gün boyu' : `${d.day} ${d.month} ${d.time}`;
    const meta = `${typeLabel} · ${when} · ${ev.venue.name}`;
    const kw = [
      ev.eventType === 'atolye' ? 'workshop atolye' : '',
      ev.venue.name,
      ev.venue.district,
      ev.tags.map((t) => MOOD_LABELS[t] ?? t).join(' '),
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 220);
    const activeDays = ev.allDay
      ? ['*']
      : [...new Set(ev.sessions.map((s) => getIstanbulDateKey(s.startsAt)).filter(Boolean))].slice(
          0,
          14,
        );
    rows.push(['e', ev.slug, ev.name, meta, kw, ev.venue.neighborhood ?? '', activeDays]);
  }

  // 3. Kürasyon / öne çıkan mekanlar (kafeler, çalışma mekanları, restoranlar, aktiviteler…)
  for (const p of bundle.places) {
    const catLabel = CATEGORY_LABELS[p.category] ?? p.category;
    const sub0 = p.subcategories[0] ?? catLabel;
    const meta = `${sub0} · ${p.neighborhoodLabel}`;
    const kw = [
      catLabel,
      p.subcategories.join(' '),
      p.district,
      p.tags.map((t) => MOOD_LABELS[t] ?? t).join(' '),
      p.features?.workFriendly ? 'calisma ders laptop wifi' : '',
      p.highlights?.dishes?.slice(0, 4).join(' ') ?? '',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 220);
    rows.push(['p', p.slug, p.name, meta, kw, p.neighborhood]);
  }

  // 4. Vizyondaki filmler
  for (const m of bundle.movies) {
    rows.push([
      'm',
      m.slug,
      m.name,
      `Sinema · ${m.genres.slice(0, 2).join(', ')}`,
      m.genres.join(' '),
    ]);
  }

  // 5. Hazır rotalar
  for (const r of bundle.routes) {
    rows.push(['r', r.slug, r.name, `Rota · ${r.stops.length} durak`, r.subtitle.slice(0, 180)]);
  }

  return new Response(JSON.stringify(rows), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
