import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { CategoryIdSchema, CitySlugSchema, IsoDateTimeSchema, SlugSchema } from './common.js';

export const CommunitySubmissionKindSchema = z.enum(['mekan-onerisi', 'hata-bildirimi']);
export type CommunitySubmissionKind = z.infer<typeof CommunitySubmissionKindSchema>;

export const ModerationStatusSchema = z.enum([
  'pending',
  'approved',
  'published',
  'rejected',
  'spam',
]);
export type ModerationStatus = z.infer<typeof ModerationStatusSchema>;

export const SpamReasonCodeSchema = z.enum([
  'xss-or-html',
  'unsafe-url',
  'advertisement-spam',
  'duplicate-or-incomplete',
  'off-topic',
]);
export type SpamReasonCode = z.infer<typeof SpamReasonCodeSchema>;

export const ModerationRecordSchema = z.object({
  id: SlugSchema,
  issueNumber: z.number().int().positive(),
  kind: CommunitySubmissionKindSchema,
  title: SafeTextSchema(140),
  city: CitySlugSchema,
  category: CategoryIdSchema.optional(),
  neighborhood: SlugSchema.optional(),
  targetSlug: SlugSchema.optional(),
  status: ModerationStatusSchema,
  submittedAt: IsoDateTimeSchema,
  reviewedAt: IsoDateTimeSchema.optional(),
  publishedAt: IsoDateTimeSchema.optional(),
  turnaroundHours: z.number().min(0).max(8760).optional(),
  rejectionReason: SpamReasonCodeSchema.optional(),
  sourceUrl: SafeHttpsUrlSchema(['github.com']).optional(),
});
export type ModerationRecord = z.infer<typeof ModerationRecordSchema>;

export const CommunityMetricsSummarySchema = z.object({
  totalSubmissions: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
  approvedCount: z.number().int().nonnegative(),
  publishedCount: z.number().int().nonnegative(),
  rejectedSpamCount: z.number().int().nonnegative(),
  avgHoursToPublish: z.number().min(0).nullable(),
  medianHoursToPublish: z.number().min(0).nullable(),
  slaCompliancePercent: z.number().min(0).max(100).nullable(),
});
export type CommunityMetricsSummary = z.infer<typeof CommunityMetricsSummarySchema>;

export const CommunitySpamBreakdownSchema = z.object({
  xssOrHtml: z.number().int().nonnegative(),
  unsafeUrl: z.number().int().nonnegative(),
  advertisementSpam: z.number().int().nonnegative(),
  duplicateOrIncomplete: z.number().int().nonnegative(),
});
export type CommunitySpamBreakdown = z.infer<typeof CommunitySpamBreakdownSchema>;

export const CommunityMetricsSchema = z.object({
  city: CitySlugSchema,
  updatedAt: IsoDateTimeSchema,
  slaTargetHours: z.number().int().positive().default(48),
  summary: CommunityMetricsSummarySchema,
  spamBreakdown: CommunitySpamBreakdownSchema,
  records: z.array(ModerationRecordSchema).max(200),
});
export type CommunityMetrics = z.infer<typeof CommunityMetricsSchema>;
