import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';
import { formatWatchlistEvidenceMetric } from './lib/format-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const distDir = path.join(rootDir, 'dist');

const errors = [];
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertFileExists(relPath) {
  const abs = path.join(distDir, relPath);
  if (!fs.existsSync(abs) || fs.statSync(abs).size === 0) {
    errors.push(`缺失或为空的构建产物: dist/${relPath}`);
    return null;
  }
  return abs;
}

function assertValidPng(relPath) {
  const abs = assertFileExists(relPath);
  if (!abs) return;
  const buf = fs.readFileSync(abs);
  if (buf.length < 100 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
    errors.push(`无效 PNG 图片: dist/${relPath}`);
  }
}

function assertHtmlSeo(relPath) {
  const abs = assertFileExists(relPath);
  if (!abs) return;
  const html = fs.readFileSync(abs, 'utf-8');
  const checks = [
    ['<title>', /<title>[^<]+<\/title>/],
    ['meta description', /<meta\s+name="description"\s+content="[^"]+"/],
    ['og:image', /<meta\s+property="og:image"\s+content="https?:\/\/[^"]+"/],
    ['twitter:card', /<meta\s+name="twitter:card"\s+content="[^"]+"/],
  ];
  for (const [label, re] of checks) {
    if (!re.test(html)) {
      errors.push(`dist/${relPath} 缺少 ${label}`);
    }
  }
}

const dsResult = validateAllData(dataDir);
if (!dsResult.ok) {
  console.error('数据校验失败，无法检查构建产物。');
  process.exit(1);
}
const { people, issues, watchlists } = dsResult.data;

// 1. Core 6 page classes + 404 + robots + sitemap
const staticPages = [
  'index.html',
  'methodology/index.html',
  'watchlist/index.html',
  'archive/index.html',
  'about/index.html',
  '404.html',
];
for (const page of staticPages) {
  assertHtmlSeo(page);
}
assertFileExists('robots.txt');
const sitemapAbs = assertFileExists('sitemap.xml');
const sitemapXml = sitemapAbs ? fs.readFileSync(sitemapAbs, 'utf-8') : '';

// 2. Default OG image
assertValidPng('og/default.png');

// 3. Per-person pages, OG cards, and sitemap entries
for (const p of people) {
  assertHtmlSeo(`people/${p.id}/index.html`);
  assertValidPng(`og/people/${p.id}.png`);
  if (sitemapXml && !sitemapXml.includes(`/people/${p.id}/`)) {
    errors.push(`dist/sitemap.xml 缺少人物路由 /people/${p.id}/`);
  }
}

// 4. Per-issue pages, OG cards, and sitemap entries
for (const issue of issues) {
  assertHtmlSeo(`issues/${issue.id}/index.html`);
  assertValidPng(`og/issues/${issue.id}.png`);
  if (sitemapXml && !sitemapXml.includes(`/issues/${issue.id}/`)) {
    errors.push(`dist/sitemap.xml 缺少月榜路由 /issues/${issue.id}/`);
  }
}

function assertWatchlistCards(relPath, watchlist) {
  const abs = path.join(distDir, relPath);
  if (!fs.existsSync(abs)) return;
  const html = fs.readFileSync(abs, 'utf-8');
  const cards = html.match(/<article class="wl-card[\s\S]*?<\/article>/g) ?? [];
  if (cards.length !== watchlist.candidates.length) {
    errors.push(
      `dist/${relPath} 候选人卡片数量 (${cards.length}) 与数据 (${watchlist.candidates.length}) 不一致`
    );
    return;
  }
  for (const c of watchlist.candidates) {
    const card = cards.find((block) => block.includes(c.recentEvidence.url));
    if (!card) {
      errors.push(`dist/${relPath} 缺少候选人 ${c.id} 的证据卡片 (${c.recentEvidence.url})`);
      continue;
    }
    const expectedMetric = formatWatchlistEvidenceMetric(c.recentEvidence);
    if (!card.includes(expectedMetric)) {
      errors.push(`dist/${relPath} 候选人 ${c.id} 卡片未渲染预期指标 "${expectedMetric}"`);
    }
    if (c.recentEvidence.bookmarks == null && c.recentEvidence.stars != null && card.includes('收藏 未获取')) {
      errors.push(`dist/${relPath} 候选人 ${c.id} 有 Stars 却仍显示 "收藏 未获取"`);
    }
  }
}

// 5. Per-watchlist pages, OG cards, metric rendering, and sitemap entries
for (const wl of watchlists) {
  assertHtmlSeo(`watchlist/${wl.id}/index.html`);
  assertValidPng(`og/watchlist/${wl.id}.png`);
  assertWatchlistCards(`watchlist/${wl.id}/index.html`, wl);
  if (sitemapXml && !sitemapXml.includes(`/watchlist/${wl.id}/`)) {
    errors.push(`dist/sitemap.xml 缺少周观察路由 /watchlist/${wl.id}/`);
  }
}
if (watchlists.length > 0) {
  assertWatchlistCards('watchlist/index.html', watchlists[watchlists.length - 1]);
}

if (errors.length > 0) {
  console.error(`\n[BUILD VERIFICATION FAILED] 发现 ${errors.length} 处构建产物问题:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `[BUILD VERIFICATION PASSED] 页面、SEO/OG Meta、Sitemap 与 ${1 + people.length + issues.length + watchlists.length} 张 PNG OG 卡片全部验证通过。`
);
