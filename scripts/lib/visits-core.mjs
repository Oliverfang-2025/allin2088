const BOT_UA_RE =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|headlesschrome|lighthouse|pagespeed|curl|wget|python-requests|go-http-client|axios|node-fetch|uptimerobot|pingdom|ahrefs|semrush|mj12bot|dotbot|bytespider|gptbot|claudebot|perplexitybot|oai-searchbot|googleother|yandex|baiduspider|sogou|360spider|yisouspider/i;

export const SQL_UPSERT_DAILY =
  'INSERT INTO daily_visits (day, views, updated_at) VALUES (?1, 1, ?2) ON CONFLICT(day) DO UPDATE SET views = views + 1, updated_at = excluded.updated_at RETURNING views';

export const SQL_UPSERT_TOTAL =
  'INSERT INTO visit_totals (id, total_views, updated_at) VALUES (1, 1, ?1) ON CONFLICT(id) DO UPDATE SET total_views = total_views + 1, updated_at = excluded.updated_at RETURNING total_views';

export const SQL_SELECT_DAILY = 'SELECT views FROM daily_visits WHERE day = ?1';

export const SQL_SELECT_TOTAL = 'SELECT total_views FROM visit_totals WHERE id = 1';

/**
 * Returns Asia/Shanghai (UTC+8) calendar date as YYYY-MM-DD.
 * @param {Date} [date]
 */
export function getShanghaiDate(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  return shifted.toISOString().slice(0, 10);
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
