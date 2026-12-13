import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getShanghaiDateOffset } from './lib/visits-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const wranglerBin = path.join(rootDir, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

const args = process.argv.slice(2);
const isRemote = args.includes('--remote');
const daysArg = args.find((a) => a.startsWith('--days='));
const days = Math.max(1, Math.min(90, Number(daysArg?.split('=')[1] ?? '7') || 7));
const sinceDay = getShanghaiDateOffset(days);

function queryD1(sql) {
  const raw = execFileSync(
    process.execPath,
    [wranglerBin, 'd1', 'execute', 'allin2088-visits-db', isRemote ? '--remote' : '--local', '--json', '--command', sql],
    { encoding: 'utf-8', cwd: rootDir, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const parsed = JSON.parse(raw);
  return parsed?.[0]?.results ?? [];
}

try {
  const safeSince = sinceDay.replace(/[^0-9-]/g, '');
  const total = queryD1('SELECT total_views FROM visit_totals WHERE id = 1;');
  const daily = queryD1(`SELECT day, views FROM daily_visits WHERE day >= '${safeSince}' ORDER BY day DESC LIMIT 90;`);
  const pages = queryD1(
    `SELECT path, SUM(views) AS views FROM page_daily_views WHERE day >= '${safeSince}' GROUP BY path ORDER BY views DESC, path ASC LIMIT 25;`
  );
  const refs = queryD1(
    `SELECT ref_host, SUM(views) AS views FROM referrer_daily_hits WHERE day >= '${safeSince}' GROUP BY ref_host ORDER BY views DESC, ref_host ASC LIMIT 20;`
  );
  const events = queryD1(
    `SELECT event_name, target, SUM(count) AS count FROM event_daily_counts WHERE day >= '${safeSince}' GROUP BY event_name, target ORDER BY count DESC, event_name ASC LIMIT 25;`
  );

  console.log(`\n# allin2088 Growth Analytics Report (${isRemote ? 'REMOTE' : 'LOCAL'} · Last ${days}d since ${safeSince})\n`);
  console.log(`- Total Site Visits: ${total?.[0]?.total_views ?? 0}`);
  console.log(`- Active Days in Window: ${daily.length}\n`);

  console.log('## Daily Visits');
  if (daily.length === 0) console.log('_No rows yet._');
  else for (const r of daily) console.log(`- ${r.day}: ${r.views}`);

  console.log('\n## Top Pages');
  if (pages.length === 0) console.log('_No rows yet._');
  else for (const r of pages) console.log(`- ${r.path}: ${r.views}`);

  console.log('\n## Top Referrers');
  if (refs.length === 0) console.log('_No rows yet._');
  else for (const r of refs) console.log(`- ${r.ref_host}: ${r.views}`);

  console.log('\n## Top Conversion / Engagement Events');
  if (events.length === 0) console.log('_No rows yet._');
  else for (const r of events) console.log(`- ${r.event_name} [${r.target}]: ${r.count}`);
  console.log('');
} catch (err) {
  console.error('[ANALYTICS REPORT FAILED]', err instanceof Error ? err.message : String(err));
  console.error('Tip: Run `npm run db:migrate:local` (or `--remote`) first to ensure 0002_analytics.sql is applied.');
  process.exit(1);
}
