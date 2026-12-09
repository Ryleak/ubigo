import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { IsoDateTimeSchema, SlugSchema } from './common.js';

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD bekleniyor');

/**
 * Şehirdeki sinema salonu rehberi kaydı (`data/{city}/movies/halls.json`).
 * Seans verisi olmayan salonlar da burada listelenir; kullanıcı resmi program sayfasına yönlendirilir.
 */
export const CinemaHallKindSchema = z.enum([
  'avm-zinciri',
  'bagimsiz',
  'kampus',
  'kultur-merkezi',
  'kultur-enstitusu',
  'acik-hava',
]);
export type CinemaHallKind = z.infer<typeof CinemaHallKindSchema>;

export const CinemaHallDataStatusSchema = z.enum([
  /** Seanslar izinli kaynaktan otomatik çekiliyor. */
  'otomatik',
  /** Program elle izleniyor; seans kaydı yalnızca doğrulanmış duyurudan girilir. */
  'elle',
  /** Seans verisi yok; yalnızca resmi sayfaya bağlantı verilir. */
  'baglanti',
]);
export type CinemaHallDataStatus = z.infer<typeof CinemaHallDataStatusSchema>;

export const CinemaHallDirectoryEntrySchema = z.object({
  id: SlugSchema,
  city: SlugSchema,
  name: SafeTextSchema(120),
  chain: SafeTextSchema(60).optional(),
  kind: CinemaHallKindSchema,
  district: SafeTextSchema(60),
  areaLabel: SafeTextSchema(80),
  /** `neighborhoods.json` içindeki semt; şehrin semt listesinde yoksa boş bırakılır. */
  neighborhood: SlugSchema.optional(),
  /** Ubigo mekan kaydı varsa (`data/{city}/places`). */
  placeId: SlugSchema.optional(),
  /** Film seanslarında kullanılan `cinemaId` (collector eşleşmesi). */
  cinemaId: SlugSchema.optional(),
  screens: z.number().int().positive().max(40).optional(),
  isIndependent: z.boolean(),
  /** Salonun resmi sitesi; doğrulanmış resmi site yoksa boş bırakılır. */
  website: SafeHttpsUrlSchema().optional(),
  programUrl: SafeHttpsUrlSchema().optional(),
  dataStatus: CinemaHallDataStatusSchema,
  /** Kaynak / izin notu (kısa, kendi cümlemiz). */
  note: SafeTextSchema(240).optional(),
  verifiedAt: IsoDateSchema,
});
export type CinemaHallDirectoryEntry = z.infer<typeof CinemaHallDirectoryEntrySchema>;
export const CinemaHallDirectorySchema = z.array(CinemaHallDirectoryEntrySchema).max(120);

/**
 * Film festivali / film haftası kaydı (`data/{city}/movies/festivals.json`).
 * Tarihi henüz açıklanmamış yinelenen festivaller `status: 'duyurulmadi'` ve `usualPeriod` ile tutulur.
 */
export const CinemaFestivalStatusSchema = z.enum([
  'devam-ediyor',
  'yaklasan',
  'sona-erdi',
  'duyurulmadi',
]);
export type CinemaFestivalStatus = z.infer<typeof CinemaFestivalStatusSchema>;

export const CinemaFestivalSchema = z
  .object({
    id: SlugSchema,
    city: SlugSchema,
    name: SafeTextSchema(140),
    edition: z.number().int().positive().max(200).optional(),
    organizer: SafeTextSchema(140).optional(),
    startDate: IsoDateSchema.optional(),
    endDate: IsoDateSchema.optional(),
    /** Yıllık olağan dönem, ör. "Kasım" ya da "Mayıs–Haziran". */
    usualPeriod: SafeTextSchema(60),
    venues: z.array(SafeTextSchema(100)).max(12).default([]),
    /** Gösterimlerin yapıldığı salonların `cinemaId` değerleri (film kayıtlarıyla eşleşme). */
    cinemaIds: z.array(SlugSchema).max(12).default([]),
    summary: SafeTextSchema(300),
    isFree: z.boolean().optional(),
    /** Resmi gösterim programı (yalnız olgusal alanlar). */
    program: z
      .array(
        z.object({
          startsAt: IsoDateTimeSchema,
          title: SafeTextSchema(140),
          runtimeMin: z.number().int().positive().max(600).optional(),
        }),
      )
      .max(200)
      .optional(),
    website: SafeHttpsUrlSchema(),
    programUrl: SafeHttpsUrlSchema().optional(),
    status: CinemaFestivalStatusSchema,
    sourceUrl: SafeHttpsUrlSchema(),
    verifiedAt: IsoDateSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .refine((f) => !f.startDate || !f.endDate || f.startDate <= f.endDate, {
    message: 'startDate, endDate değerinden sonra olamaz',
  })
  .refine((f) => f.status === 'duyurulmadi' || (f.startDate && f.endDate), {
    message: 'Tarihi açıklanmış festivalde startDate ve endDate zorunludur',
  });
export type CinemaFestival = z.infer<typeof CinemaFestivalSchema>;
export const CinemaFestivalListSchema = z.array(CinemaFestivalSchema).max(80);

/** Festival durumunu verilen güne (`YYYY-MM-DD`, İstanbul) göre hesaplar. */
export function computeFestivalStatus(
  festival: Pick<CinemaFestival, 'startDate' | 'endDate' | 'status'>,
  todayKey: string,
): CinemaFestivalStatus {
  if (!festival.startDate || !festival.endDate) return 'duyurulmadi';
  if (todayKey < festival.startDate) return 'yaklasan';
  if (todayKey > festival.endDate) return 'sona-erdi';
  return 'devam-ediyor';
}
