import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { BaseEntitySchema, GeoSchema, IsoDateTimeSchema, SlugSchema } from './common.js';

export const EventTypeSchema = z.enum([
  'tiyatro',
  'opera-bale',
  'klasik-muzik',
  'konser',
  'parti',
  'stand-up',
  'festival',
  'sergi',
  'atolye',
  'dans-gecesi',
  'soylesi',
  'spor',
  'cocuk',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export const TicketLinkSchema = z.object({
  provider: SafeTextSchema(40),
  url: SafeHttpsUrlSchema(),
  priceMin: z.number().nonnegative().optional(),
  priceMax: z.number().nonnegative().optional(),
  soldOut: z.boolean().default(false),
  lowStock: z.boolean().optional(),
});

export const EventSessionSchema = z.object({
  startsAt: IsoDateTimeSchema,
  endsAt: IsoDateTimeSchema.optional(),
  hall: SafeTextSchema(80).optional(),
  soldOut: z.boolean().default(false),
  /** Yalnız bu tarihin bilet sayfaları; çok tarihli etkinlikte her gün kendi biletini gösterir. */
  ticketUrls: z.array(SafeHttpsUrlSchema()).max(8).optional(),
  /** Seansın bir kaynakta en son görüldüğü an; kaynaktan kalkan tarih buna göre düşer. */
  lastSeen: IsoDateTimeSchema.optional(),
});

export const EventSchema = BaseEntitySchema.extend({
  kind: z.literal('event'),
  eventType: EventTypeSchema,
  summary: SafeTextSchema(260).optional(),
  startsAt: IsoDateTimeSchema,
  endsAt: IsoDateTimeSchema.optional(),
  /** Kaynak saat vermiyorsa (sergi, çok günlü atölye/pazar) true; saat uydurulmaz. */
  allDay: z.boolean().optional(),
  announcedAt: IsoDateTimeSchema.optional(),
  sessions: z.array(EventSessionSchema).min(1).max(60),
  venue: z.object({
    name: SafeTextSchema(120),
    placeId: SlugSchema.optional(),
    district: SafeTextSchema(60),
    neighborhood: SlugSchema.optional(),
    geo: GeoSchema.optional(),
  }),
  isFree: z.boolean().default(false),
  priceMin: z.number().nonnegative().optional(),
  priceMax: z.number().nonnegative().optional(),
  currency: z.literal('TRY').default('TRY'),
  lowStock: z.boolean().optional(),
  tickets: z.array(TicketLinkSchema).min(1).max(24),
});

export type UbigoEvent = z.infer<typeof EventSchema>;
export const EventListSchema = z.array(EventSchema);
