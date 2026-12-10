import {
  SQL_SELECT_DAILY,
  SQL_SELECT_TOTAL,
  SQL_UPSERT_DAILY,
  SQL_UPSERT_TOTAL,
  getShanghaiDate,
  isAllowedVisitOrigin,
  isLikelyBot,
  normalizeCount,
} from '../scripts/lib/visits-core.mjs';

interface DailyRow {
  views: number;
}

interface TotalRow {
  total_views: number;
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

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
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

        try {
          if (isLikelyBot(request.headers.get('User-Agent'))) {
            const { today, total } = await readCounts(env.VISITS_DB, day);
            return jsonResponse({ day, today, total, counted: false });
          }

          const { today, total } = await incrementCounts(env.VISITS_DB, day, nowIso);
          return jsonResponse({ day, today, total, counted: true });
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

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
