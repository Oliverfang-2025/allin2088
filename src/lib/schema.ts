import type { z } from 'zod';
import {
  accessTierSchema,
  topicDefSchema,
  siteSchema,
  personSchema,
  evidenceSchema,
  reproductionSchema,
  promptSnippetSchema,
  oliverNoteSchema,
  issueCorrectionSchema,
  issueSchema,
  issueEntrySchema,
  RUBRIC_V1_THRESHOLDS,
  compareIssueEntries,
  watchlistSchema,
  watchlistCandidateSchema,
  modelEntrySchema,
  recentModelReleaseSchema,
  modelsLeaderboardSchema,
  digestCategorySchema,
  digestSourceSchema,
  digestItemSchema,
  digestSchema,
  validateAllData,
  round1,
  hasCompletePersonEn,
  hasCompleteIssueEn,
  hasCompleteWatchlistEn,
  hasCompleteDigestItemEn,
  resolvePersonTopicSlugs,
} from '../../scripts/lib/validate-core.mjs';

export {
  accessTierSchema,
  topicDefSchema,
  siteSchema,
  personSchema,
  evidenceSchema,
  reproductionSchema,
  promptSnippetSchema,
  oliverNoteSchema,
  issueCorrectionSchema,
  issueSchema,
  issueEntrySchema,
  RUBRIC_V1_THRESHOLDS,
  compareIssueEntries,
  watchlistSchema,
  watchlistCandidateSchema,
  modelEntrySchema,
  recentModelReleaseSchema,
  modelsLeaderboardSchema,
  digestCategorySchema,
  digestSourceSchema,
  digestItemSchema,
  digestSchema,
  validateAllData,
  round1,
  hasCompletePersonEn,
  hasCompleteIssueEn,
  hasCompleteWatchlistEn,
  hasCompleteDigestItemEn,
  resolvePersonTopicSlugs,
};

export type AccessTier = z.infer<typeof accessTierSchema>;
export type TopicDef = z.infer<typeof topicDefSchema>;
export type SiteConfig = z.infer<typeof siteSchema>;
export type Evidence = z.infer<typeof evidenceSchema>;
export type Reproduction = z.infer<typeof reproductionSchema>;
export type PromptSnippet = z.infer<typeof promptSnippetSchema>;
export type OliverNote = z.infer<typeof oliverNoteSchema>;
export type Person = z.infer<typeof personSchema>;
export type IssueCorrection = z.infer<typeof issueCorrectionSchema>;
export type IssueEntry = z.infer<typeof issueEntrySchema>;
export type MonthlyIssue = z.infer<typeof issueSchema>;
export type WatchlistCandidate = z.infer<typeof watchlistCandidateSchema>;
export type WeeklyWatchlist = z.infer<typeof watchlistSchema>;
export type ModelEntry = z.infer<typeof modelEntrySchema>;
export type RecentModelRelease = z.infer<typeof recentModelReleaseSchema>;
export type ModelsLeaderboard = z.infer<typeof modelsLeaderboardSchema>;
export type DigestCategory = z.infer<typeof digestCategorySchema>;
export type DigestSource = z.infer<typeof digestSourceSchema>;
export type DigestItem = z.infer<typeof digestItemSchema>;
export type DailyDigest = z.infer<typeof digestSchema>;
