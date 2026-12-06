import {
  formatNumber as formatNumberCore,
  formatNullableNumber as formatNullableNumberCore,
  formatWatchlistEvidenceMetric as formatWatchlistEvidenceMetricCore,
  padRank as padRankCore,
  formatScore as formatScoreCore,
  formatIssueCode as formatIssueCodeCore,
  formatDateCn as formatDateCnCore,
  formatDateEn as formatDateEnCore,
  computeRankDelta as computeRankDeltaCore,
  escapeXml as escapeXmlCore,
  wrapText as wrapTextCore,
  safeJsonLd as safeJsonLdCore,
} from '../../scripts/lib/format-core.mjs';

export interface WatchlistEvidenceMetricInput {
  bookmarks: number | null | undefined;
  stars?: number | null | undefined;
  metricLabel?: string;
}

export type RankDelta =
  | { kind: 'first'; label: '首期'; value: null }
  | { kind: 'new'; label: 'NEW'; value: null }
  | { kind: 'up'; label: string; value: number }
  | { kind: 'down'; label: string; value: number }
  | { kind: 'same'; label: '—'; value: 0 };

export const padRank = (rank: number): string => padRankCore(rank);
export const formatScore = (score: number): string => formatScoreCore(score);
export const formatNumber = (n: number, locale: 'zh' | 'en' = 'zh'): string => formatNumberCore(n, locale);
export const formatNullableNumber = (n: number | null | undefined, locale: 'zh' | 'en' = 'zh'): string =>
  formatNullableNumberCore(n, locale);
export const formatWatchlistEvidenceMetric = (ev: WatchlistEvidenceMetricInput, locale: 'zh' | 'en' = 'zh'): string =>
  formatWatchlistEvidenceMetricCore(ev, locale);
export const formatIssueCode = (issueId: string): string => formatIssueCodeCore(issueId);
export const formatDateCn = (dateStr: string): string => formatDateCnCore(dateStr);
export const formatDateEn = (dateStr: string): string => formatDateEnCore(dateStr);
export const computeRankDelta = (currentRank: number, previousRank: number | null): RankDelta =>
  computeRankDeltaCore(currentRank, previousRank) as RankDelta;
export const escapeXml = (str: string): string => escapeXmlCore(str);
export const wrapText = (text: string, maxUnits: number, maxLines: number): string[] =>
  wrapTextCore(text, maxUnits, maxLines);
export const safeJsonLd = (data: unknown): string => safeJsonLdCore(data);
