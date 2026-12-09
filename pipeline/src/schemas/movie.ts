import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { BaseEntitySchema, IsoDateTimeSchema, SlugSchema } from './common.js';

export const MovieShowtimeSchema = z.object({
  cinemaId: SlugSchema,
  cinemaName: SafeTextSchema(100),
  startsAt: IsoDateTimeSchema,
  format: z.enum(['2D', '3D', 'IMAX', '4DX', 'Gold']).default('2D'),
  language: z.enum(['TR-Altyazi', 'TR-Dublaj', 'Orijinal']).default('TR-Altyazi'),
  ticketUrl: SafeHttpsUrlSchema().optional(),
});

export const MovieSchema = BaseEntitySchema.extend({
  kind: z.literal('movie'),
  tmdbId: z.number().int().positive(),
  originalTitle: SafeTextSchema(180),
  releaseDateTR: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  genres: z.array(SafeTextSchema(40)).min(1).max(6),
  runtimeMin: z.number().int().positive().max(600).optional(),
  posterUrl: SafeHttpsUrlSchema(['image.tmdb.org']).optional(),
  tmdbRating: z.number().min(0).max(10).optional(),
  overview: SafeTextSchema(400).optional(),
  isNewThisWeek: z.boolean().default(false),
  isIndependent: z.boolean().default(false),
  showtimes: z.array(MovieShowtimeSchema).default([]),
});

export type Movie = z.infer<typeof MovieSchema>;
export const MovieListSchema = z.array(MovieSchema);
