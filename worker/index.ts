import {
  SQL_SELECT_DAILY,
  SQL_SELECT_RECENT_DAYS,
  SQL_SELECT_TOP_EVENTS,
  SQL_SELECT_TOP_PAGES,
  SQL_SELECT_TOP_REFERRERS,
  SQL_SELECT_TOTAL,
  SQL_UPSERT_DAILY,
  SQL_UPSERT_EVENT_DAILY,
  SQL_UPSERT_PAGE_DAILY,
  SQL_UPSERT_REFERRER_DAILY,
  SQL_UPSERT_TOTAL,
  extractReferrerHost,
  getShanghaiDate,
  getShanghaiDateOffset,
  isAllowedVisitOrigin,
  isLikelyBot,
  normalizeAnalyticsPath,
  normalizeCount,
  normalizeEventPayload,
} from '../scripts/lib/visits-core.mjs';

interface WorkerEnv extends Env {
  ANALYTICS_READ_TOKEN?: string;
}

interface DailyRow {
  views: number;
}

interface TotalRow {
  total_views: number;
}

interface DayViewRow {
  day: string;
  views: number;
}

interface PageViewRow {
  path: string;
  views: number;
}

interface ReferrerRow {
  ref_host: string;
  views: number;
}

interface EventRow {
  event_name: string;
  target: string;
  count: number;
}

function jsonResponse(body: Record<string, unknown>, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extraHeaders,
    },
  });
}

function timingSafeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

async function parseOptionalJson(request: Request): Promise<Record<string, unknown>> {
  const ct = request.headers.get('Content-Type') ?? '';
  if (!ct.includes('application/json') && !ct.includes('text/plain')) {
    return {};
  }
  try {
    const text = await request.text();
    if (!text || text.length > 2048) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function readCounts(db: D1Database, day: string): Promise<{ today: number; total: number }> {
  const [dailyRes, totalRes] = await db.batch<DailyRow | TotalRow>([
    db.prepare(SQL_SELECT_DAILY).bind(day),
    db.prepare(SQL_SELECT_TOTAL),
  ]);
  const dailyRow = dailyRes.results[0] as DailyRow | undefined;
  const totalRow = totalRes.results[0] as TotalRow | undefined;
  return {
    today: normalizeCount(dailyRow?.views),
    total: normalizeCount(totalRow?.total_views),
  };
}

async function incrementCounts(db: D1Database, day: string, nowIso: string): Promise<{ today: number; total: number }> {
  const [dailyRes, totalRes] = await db.batch<DailyRow | TotalRow>([
    db.prepare(SQL_UPSERT_DAILY).bind(day, nowIso),
    db.prepare(SQL_UPSERT_TOTAL).bind(nowIso),
  ]);
  const dailyRow = dailyRes.results[0] as DailyRow | undefined;
  const totalRow = totalRes.results[0] as TotalRow | undefined;
  return {
    today: normalizeCount(dailyRow?.views),
    total: normalizeCount(totalRow?.total_views),
  };
}

async function recordPageTelemetry(
  db: D1Database,
  day: string,
  nowIso: string,
  pagePath: string | null,
  refHost: string
): Promise<void> {
  const stmts: D1PreparedStatement[] = [];
  if (pagePath) {
    stmts.push(db.prepare(SQL_UPSERT_PAGE_DAILY).bind(day, pagePath, nowIso));
  }
  if (refHost && refHost !== 'internal') {
    stmts.push(db.prepare(SQL_UPSERT_REFERRER_DAILY).bind(day, refHost, nowIso));
  }
  if (stmts.length === 0) return;
  try {
    await db.batch(stmts);
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'page telemetry write failed (non-fatal)',
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/visits') {
      const now = new Date();
      const day = getShanghaiDate(now);
      const nowIso = now.toISOString();

      if (request.method === 'GET') {
        try {
          const { today, total } = await readCounts(env.VISITS_DB, day);
          return jsonResponse({ day, today, total, counted: false });
        } catch (err) {
          console.error(
            JSON.stringify({
              message: 'visits query failed',
              method: 'GET',
              error: err instanceof Error ? err.message : String(err),
            })
          );
          return jsonResponse({ error: 'Service temporarily unavailable' }, 503);
        }
      }

      if (request.method === 'POST') {
        if (!isAllowedVisitOrigin(request.headers.get('Origin'), request.headers.get('Sec-Fetch-Site'), url.origin)) {
          return jsonResponse({ error: 'Forbidden origin' }, 403);
        }

        const payload = await parseOptionalJson(request);
        const countSiteVisit = payload.countSiteVisit !== false;
        const pagePath = normalizeAnalyticsPath(payload.path);
        const refHost = extractReferrerHost(payload.referrer, url.origin);

        try {
          if (isLikelyBot(request.headers.get('User-Agent'))) {
            const { today, total } = await readCounts(env.VISITS_DB, day);
            return jsonResponse({ day, today, total, counted: false });
          }

          const { today, total } = countSiteVisit
            ? await incrementCounts(env.VISITS_DB, day, nowIso)
            : await readCounts(env.VISITS_DB, day);

          if (pagePath || refHost !== 'internal') {
            await recordPageTelemetry(env.VISITS_DB, day, nowIso, pagePath, refHost);
          }

          return jsonResponse({ day, today, total, counted: countSiteVisit });
        } catch (err) {
          console.error(
            JSON.stringify({
              message: 'visits query failed',
              method: 'POST',
              error: err instanceof Error ? err.message : String(err),
            })
          );
          return jsonResponse({ error: 'Service temporarily unavailable' }, 503);
        }
      }

      return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'GET, POST' });
    }

    if (url.pathname === '/api/events') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'POST' });
      }
      if (!isAllowedVisitOrigin(request.headers.get('Origin'), request.headers.get('Sec-Fetch-Site'), url.origin)) {
        return jsonResponse({ error: 'Forbidden origin' }, 403);
      }
      if (isLikelyBot(request.headers.get('User-Agent'))) {
        return jsonResponse({ ok: true, recorded: false });
      }
      const raw = await parseOptionalJson(request);
      const normalized = normalizeEventPayload(raw);
      if (!normalized) {
        return jsonResponse({ error: 'Invalid event payload' }, 400);
      }
      const now = new Date();
      const day = getShanghaiDate(now);
      const nowIso = now.toISOString();
      try {
        await env.VISITS_DB.prepare(SQL_UPSERT_EVENT_DAILY)
          .bind(day, normalized.event, normalized.target, nowIso)
          .run();
        return jsonResponse({ ok: true, recorded: true });
      } catch (err) {
        console.error(
          JSON.stringify({
            message: 'event write failed',
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return jsonResponse({ ok: false, recorded: false }, 202);
      }
    }

    if (url.pathname === '/api/analytics/summary') {
      const token = env.ANALYTICS_READ_TOKEN?.trim();
      if (!token) {
        return jsonResponse({ error: 'Not Found' }, 404);
      }
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Method Not Allowed' }, 405, { Allow: 'GET' });
      }
      const auth = request.headers.get('Authorization') ?? '';
      const provided = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!provided || !timingSafeEquals(provided, token)) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const now = new Date();
      const daysParam = Number(url.searchParams.get('days') || '7');
      const days = Math.max(1, Math.min(90, Number.isFinite(daysParam) ? Math.floor(daysParam) : 7));
      const sinceDay = getShanghaiDateOffset(days, now);
      const today = getShanghaiDate(now);

      try {
        const [totalRes, daysRes, pagesRes, refsRes, eventsRes] = await env.VISITS_DB.batch<
          TotalRow | DayViewRow | PageViewRow | ReferrerRow | EventRow
        >([
          env.VISITS_DB.prepare(SQL_SELECT_TOTAL),
          env.VISITS_DB.prepare(SQL_SELECT_RECENT_DAYS).bind(sinceDay),
          env.VISITS_DB.prepare(SQL_SELECT_TOP_PAGES).bind(sinceDay),
          env.VISITS_DB.prepare(SQL_SELECT_TOP_REFERRERS).bind(sinceDay),
          env.VISITS_DB.prepare(SQL_SELECT_TOP_EVENTS).bind(sinceDay),
        ]);
        const totalRow = totalRes.results[0] as TotalRow | undefined;
        return jsonResponse({
          windowDays: days,
          sinceDay,
          today,
          totalVisits: normalizeCount(totalRow?.total_views),
          dailyVisits: daysRes.results,
          topPages: pagesRes.results,
          topReferrers: refsRes.results,
          topEvents: eventsRes.results,
        });
      } catch (err) {
        console.error(
          JSON.stringify({
            message: 'analytics summary query failed',
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return jsonResponse({ error: 'Service temporarily unavailable' }, 503);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
