const BOT_UA_RE =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|headlesschrome|lighthouse|pagespeed|curl|wget|python-requests|go-http-client|axios|node-fetch|uptimerobot|pingdom|ahrefs|semrush|mj12bot|dotbot|bytespider|gptbot|claudebot|perplexitybot|oai-searchbot|googleother|yandex|baiduspider|sogou|360spider|yisouspider/i;

const VALID_ROUTE_RE =
  /^\/(?:en\/)?(?:(?:models|prompts|submit|people|topics|issues|watchlist|digest|archive|methodology|about)(?:\/[a-z0-9._-]{1,80})?\/)?$/;

const VALID_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

export const ALLOWED_EVENT_NAMES = new Set([
  'copy_prompt',
  'copy_badge',
  'copy_share_link',
  'copy_brief',
  'model_compare',
  'outbound_click',
  'rss_click',
  'access_mode_switch',
  'submit_nomination',
]);

export const SQL_UPSERT_DAILY =
  'INSERT INTO daily_visits (day, views, updated_at) VALUES (?1, 1, ?2) ON CONFLICT(day) DO UPDATE SET views = views + 1, updated_at = excluded.updated_at RETURNING views';

export const SQL_UPSERT_TOTAL =
  'INSERT INTO visit_totals (id, total_views, updated_at) VALUES (1, 1, ?1) ON CONFLICT(id) DO UPDATE SET total_views = total_views + 1, updated_at = excluded.updated_at RETURNING total_views';

export const SQL_SELECT_DAILY = 'SELECT views FROM daily_visits WHERE day = ?1';

export const SQL_SELECT_TOTAL = 'SELECT total_views FROM visit_totals WHERE id = 1';

export const SQL_UPSERT_PAGE_DAILY =
  'INSERT INTO page_daily_views (day, path, views, updated_at) VALUES (?1, ?2, 1, ?3) ON CONFLICT(day, path) DO UPDATE SET views = views + 1, updated_at = excluded.updated_at';

export const SQL_UPSERT_REFERRER_DAILY =
  'INSERT INTO referrer_daily_hits (day, ref_host, views, updated_at) VALUES (?1, ?2, 1, ?3) ON CONFLICT(day, ref_host) DO UPDATE SET views = views + 1, updated_at = excluded.updated_at';

export const SQL_UPSERT_EVENT_DAILY =
  'INSERT INTO event_daily_counts (day, event_name, target, count, updated_at) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT(day, event_name, target) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at';

export const SQL_SELECT_RECENT_DAYS =
  'SELECT day, views FROM daily_visits WHERE day >= ?1 ORDER BY day DESC LIMIT 90';

export const SQL_SELECT_TOP_PAGES =
  'SELECT path, SUM(views) AS views FROM page_daily_views WHERE day >= ?1 GROUP BY path ORDER BY views DESC, path ASC LIMIT 30';

export const SQL_SELECT_TOP_REFERRERS =
  'SELECT ref_host, SUM(views) AS views FROM referrer_daily_hits WHERE day >= ?1 GROUP BY ref_host ORDER BY views DESC, ref_host ASC LIMIT 25';

export const SQL_SELECT_TOP_EVENTS =
  'SELECT event_name, target, SUM(count) AS count FROM event_daily_counts WHERE day >= ?1 GROUP BY event_name, target ORDER BY count DESC, event_name ASC LIMIT 30';

/**
 * Returns Asia/Shanghai (UTC+8) calendar date as YYYY-MM-DD.
 * @param {Date} [date]
 */
export function getShanghaiDate(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Returns Asia/Shanghai YYYY-MM-DD date N days before the given date (inclusive window start).
 * @param {number} days
 * @param {Date} [date]
 */
export function getShanghaiDateOffset(days, date = new Date()) {
  const clamped = Math.max(1, Math.min(90, Math.floor(Number(days) || 7)));
  const start = new Date(date.getTime() - (clamped - 1) * 86_400_000);
  return getShanghaiDate(start);
}

/**
 * Detects bots, crawlers, headless browsers, and CLI monitors from User-Agent.
 * @param {string | null | undefined} userAgent
 */
export function isLikelyBot(userAgent) {
  if (!userAgent || !userAgent.trim()) return true;
  return BOT_UA_RE.test(userAgent);
}

/**
 * Allows same-origin browser calls and direct non-browser requests without cross-site headers.
 * @param {string | null} originHeader
 * @param {string | null} secFetchSite
 * @param {string} expectedOrigin
 */
export function isAllowedVisitOrigin(originHeader, secFetchSite, expectedOrigin) {
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  if (originHeader && originHeader !== expectedOrigin) {
    return false;
  }
  return true;
}

/**
 * Safely coerces a database numeric value to a non-negative integer.
 * @param {unknown} val
 */
export function normalizeCount(val) {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/**
 * Normalizes a pathname against an explicit allowlist of valid site routes so
 * attackers cannot pollute D1 with unbounded high-cardinality paths.
 * @param {unknown} rawPath
 * @returns {string | null}
 */
export function normalizeAnalyticsPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  let clean = rawPath.trim().split('#')[0].split('?')[0];
  if (!clean || clean.length > 120) return null;
  if (!clean.startsWith('/')) clean = `/${clean}`;
  clean = clean.replace(/\/{2,}/g, '/');
  if (clean !== '/' && !clean.endsWith('/')) clean = `${clean}/`;
  const lower = clean.toLowerCase();
  if (!VALID_ROUTE_RE.test(lower)) return null;
  return lower;
}

/**
 * Extracts normalized referrer host ('direct', 'internal', or external domain).
 * @param {unknown} rawReferrer
 * @param {string} siteOrigin
 * @returns {string}
 */
export function extractReferrerHost(rawReferrer, siteOrigin) {
  if (typeof rawReferrer !== 'string' || !rawReferrer.trim()) return 'direct';
  try {
    const parsed = new URL(rawReferrer.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'direct';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host.length > 80 || !VALID_HOST_RE.test(host)) return 'direct';
    const siteHost = new URL(siteOrigin).hostname.toLowerCase().replace(/^www\./, '');
    if (host === siteHost) return 'internal';
    return host;
  } catch {
    return 'direct';
  }
}

/**
 * Validates and sanitizes an incoming client telemetry event payload.
 * @param {unknown} payload
 * @returns {{ event: string; target: string } | null}
 */
export function normalizeEventPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const rawEvent = /** @type {Record<string, unknown>} */ (payload).event;
  if (typeof rawEvent !== 'string' || !ALLOWED_EVENT_NAMES.has(rawEvent)) return null;
  const rawTarget = /** @type {Record<string, unknown>} */ (payload).target;
  const cleanedTarget =
    typeof rawTarget === 'string'
      ? rawTarget
          .trim()
          .replace(/[^a-zA-Z0-9._:/@,-]/g, '')
          .slice(0, 96)
      : '';
  return {
    event: rawEvent,
    target: cleanedTarget || 'unknown',
  };
}
