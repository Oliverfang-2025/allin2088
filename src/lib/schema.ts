import type { z } from 'zod';
import {
  topicDefSchema,
  siteSchema,
  personSchema,
  evidenceSchema,
  reproductionSchema,
  promptSnippetSchema,
  oliverNoteSchema,
  issueSchema,
  issueEntrySchema,
  watchlistSchema,
  watchlistCandidateSchema,
  validateAllData,
  round1,
  hasCompletePersonEn,
  hasCompleteIssueEn,
  hasCompleteWatchlistEn,
  resolvePersonTopicSlugs,
} from '../../scripts/lib/validate-core.mjs';

export {
  topicDefSchema,
  siteSchema,
  personSchema,
  evidenceSchema,
  reproductionSchema,
  promptSnippetSchema,
  oliverNoteSchema,
  issueSchema,
  issueEntrySchema,
  watchlistSchema,
  watchlistCandidateSchema,
  validateAllData,
  round1,
  hasCompletePersonEn,
  hasCompleteIssueEn,
  hasCompleteWatchlistEn,
  resolvePersonTopicSlugs,
};

export type TopicDef = z.infer<typeof topicDefSchema>;
export type SiteConfig = z.infer<typeof siteSchema>;
export type Evidence = z.infer<typeof evidenceSchema>;
export type Reproduction = z.infer<typeof reproductionSchema>;
export type PromptSnippet = z.infer<typeof promptSnippetSchema>;
export type OliverNote = z.infer<typeof oliverNoteSchema>;
export type Person = z.infer<typeof personSchema>;
export type IssueEntry = z.infer<typeof issueEntrySchema>;
export type MonthlyIssue = z.infer<typeof issueSchema>;
export type WatchlistCandidate = z.infer<typeof watchlistCandidateSchema>;
export type WeeklyWatchlist = z.infer<typeof watchlistSchema>;
