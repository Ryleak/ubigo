import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { BaseEntitySchema, GeoSchema } from './common.js';

export const SeasonSchema = z.enum(['ilkbahar', 'yaz', 'sonbahar', 'kis']);

/** Konaklama biçimi: resmî kamp alanı, karavan alanı, tesissiz doğal kamp, glamping, bungalov. */
export const CampTypeSchema = z.enum([
  'resmi-kamp',
  'karavan',
  'dogal-kamp',
  'glamping',
  'bungalov',
]);
export type CampType = z.infer<typeof CampTypeSchema>;

/** Ücret seviyesi; tutar saklanmaz, çünkü tarifeler sık değişir. */
export const CampFeeSchema = z.enum(['ucretsiz', 'dusuk', 'orta', 'yuksek', 'bilinmiyor']);
export type CampFee = z.infer<typeof CampFeeSchema>;

/** Olanak durumu; kaynakta açıkça yazmıyorsa `bilinmiyor`. */
export const AmenityStatusSchema = z.enum(['var', 'yok', 'bilinmiyor']);
export type AmenityStatus = z.infer<typeof AmenityStatusSchema>;

export const CampReservationSchema = z.enum([
  'gerekmez',
  'onerilir',
  'zorunlu',
  'izin-gerekli',
  'bilinmiyor',
]);
export type CampReservation = z.infer<typeof CampReservationSchema>;

export const CampDogPolicySchema = z.enum(['uygun', 'tasmali', 'uygun-degil', 'bilinmiyor']);
export type CampDogPolicy = z.infer<typeof CampDogPolicySchema>;

export const CampInfoSchema = z.object({
  types: z.array(CampTypeSchema).min(1).max(5),
  fee: CampFeeSchema,
  amenities: z.object({
    water: AmenityStatusSchema,
    electricity: AmenityStatusSchema,
    shower: AmenityStatusSchema,
    wc: AmenityStatusSchema,
  }),
  reservation: CampReservationSchema,
  dogs: CampDogPolicySchema,
  operator: SafeTextSchema(100).optional(),
  notes: z.array(SafeTextSchema(180)).max(4).optional(),
});
export type CampInfo = z.infer<typeof CampInfoSchema>;

/** Resmî/ansiklopedik bilgi sayfası için izin verilen alan adları. */
export const OFFICIAL_INFO_HOSTS = ['gov.tr', 'bel.tr', 'goturkiye.com', 'wikipedia.org'] as const;

export const DaytripSchema = BaseEntitySchema.extend({
  kind: z.literal('daytrip'),
  region: SafeTextSchema(80),
  summary: SafeTextSchema(260),
  geo: GeoSchema,
  distanceKm: z.number().int().min(10).max(350),
  driveMin: z.number().int().min(15).max(300),
  bestSeasons: z.array(SeasonSchema).min(1).max(4),
  whatToEat: z.array(SafeTextSchema(100)).min(1).max(6),
  whatToDo: z.array(SafeTextSchema(120)).min(1).max(8),
  /** Geriye uyumlu ek: yalnız kamp/konaklama yapılabilen kayıtlarda bulunur. */
  camp: CampInfoSchema.optional(),
  links: z.object({
    googleMaps: SafeHttpsUrlSchema(['google.com', 'maps.google.com', 'maps.app.goo.gl']),
    trailUrl: SafeHttpsUrlSchema(['komoot.com', 'wikiloc.com', 'alltrails.com']).optional(),
    transitUrl: SafeHttpsUrlSchema(['rome2rio.com']).optional(),
    officialUrl: SafeHttpsUrlSchema(OFFICIAL_INFO_HOSTS).optional(),
  }),
});

export type Daytrip = z.infer<typeof DaytripSchema>;
export const DaytripListSchema = z.array(DaytripSchema);
