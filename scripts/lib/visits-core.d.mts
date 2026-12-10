export declare const SQL_UPSERT_DAILY: string;
export declare const SQL_UPSERT_TOTAL: string;
export declare const SQL_SELECT_DAILY: string;
export declare const SQL_SELECT_TOTAL: string;

export declare function getShanghaiDate(date?: Date): string;
export declare function isLikelyBot(userAgent: string | null | undefined): boolean;
export declare function isAllowedVisitOrigin(
  originHeader: string | null,
  secFetchSite: string | null,
  expectedOrigin: string
): boolean;
export declare function normalizeCount(val: unknown): number;
