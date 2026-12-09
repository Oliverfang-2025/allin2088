import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

export function extractSitemapUrls(xml) {
  const urls = [];
  const seen = new Set();
  for (const m of String(xml ?? '').matchAll(/<loc>([^<]+)<\/loc>/gi)) {
    const raw = m[1].trim();
    if (!raw || seen.has(raw)) continue;
    try {
      const u = new URL(raw);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        seen.add(raw);
        urls.push(raw);
      }
    } catch {
      // ignore invalid URL
    }
  }
  return urls;
}

export function buildIndexNowPayload(site, urls) {
  const key = site?.seo?.indexNowKey?.trim() ?? '';
  if (!key) throw new Error('data/site.json 缺少 seo.indexNowKey');
  const origin = new URL(site.domain).origin;
  const host = new URL(origin).host;
  const cleanUrls = urls
    .filter((u) => {
      try {
        return new URL(u).host === host;
      } catch {
        return false;
      }
    })
    .slice(0, 10000);
  return {
    host,
    key,
    keyLocation: `${origin}/${key}.txt`,
    urlList: cleanUrls,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const strict = args.includes('--strict');

  const sitePath = path.join(rootDir, 'data', 'site.json');
  const sitemapPath = path.join(rootDir, 'dist', 'sitemap.xml');

  if (!fs.existsSync(sitePath)) {
    console.warn('[INDEXNOW SKIP] 缺少 data/site.json');
    process.exit(strict ? 1 : 0);
  }
  const site = JSON.parse(fs.readFileSync(sitePath, 'utf-8'));
  const key = site?.seo?.indexNowKey?.trim();
  if (!key) {
    console.log('[INDEXNOW SKIP] data/site.json 未配置 seo.indexNowKey，跳过主动推送。');
    process.exit(0);
  }
  if (!fs.existsSync(sitemapPath)) {
    console.warn('[INDEXNOW SKIP] 缺少 dist/sitemap.xml，请先运行 npm run build。');
    process.exit(strict ? 1 : 0);
  }

  const urls = extractSitemapUrls(fs.readFileSync(sitemapPath, 'utf-8'));
  if (urls.length === 0) {
    console.warn('[INDEXNOW SKIP] dist/sitemap.xml 中未提取到有效 URL。');
    process.exit(strict ? 1 : 0);
  }

  const payload = buildIndexNowPayload(site, urls);

  if (dryRun) {
    console.log(
      `[INDEXNOW DRY-RUN] host=${payload.host} | keyLocation=${payload.keyLocation} | urls=${payload.urlList.length}`
    );
    console.log(JSON.stringify({ ...payload, urlList: payload.urlList.slice(0, 5) }, null, 2));
    process.exit(0);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (res.status === 200 || res.status === 202) {
      console.log(
        `[INDEXNOW OK] HTTP ${res.status} — 已向 IndexNow 推送 ${payload.urlList.length} 条规范 URL（keyLocation=${payload.keyLocation}）。`
      );
      process.exit(0);
    }
    const text = (await res.text().catch(() => '')).slice(0, 240);
    console.warn(`[INDEXNOW WARN] HTTP ${res.status}: ${text || 'non-2xx response'}`);
    process.exit(strict ? 1 : 0);
  } catch (err) {
    console.warn(`[INDEXNOW WARN] 请求失败: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(strict ? 1 : 0);
  } finally {
    clearTimeout(timer);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
