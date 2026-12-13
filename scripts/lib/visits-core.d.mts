export declare const ALLOWED_EVENT_NAMES: Set<string>;
export declare const SQL_UPSERT_DAILY: string;
export declare const SQL_UPSERT_TOTAL: string;
export declare const SQL_SELECT_DAILY: string;
export declare const SQL_SELECT_TOTAL: string;
export declare const SQL_UPSERT_PAGE_DAILY: string;
export declare const SQL_UPSERT_REFERRER_DAILY: string;
export declare const SQL_UPSERT_EVENT_DAILY: string;
export declare const SQL_SELECT_RECENT_DAYS: string;
export declare const SQL_SELECT_TOP_PAGES: string;
export declare const SQL_SELECT_TOP_REFERRERS: string;
export declare const SQL_SELECT_TOP_EVENTS: string;

export declare function getShanghaiDate(date?: Date): string;
export declare function getShanghaiDateOffset(days: number, date?: Date): string;
export declare function isLikelyBot(userAgent: string | null | undefined): boolean;
export declare function isAllowedVisitOrigin(
  originHeader: string | null,
  secFetchSite: string | null,
  expectedOrigin: string
): boolean;
export declare function normalizeCount(val: unknown): number;
export declare function normalizeAnalyticsPath(rawPath: unknown): string | null;
export declare function extractReferrerHost(rawReferrer: unknown, siteOrigin: string): string;
export declare function normalizeEventPayload(payload: unknown): { event: string; target: string } | null;
