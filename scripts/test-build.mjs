import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasCompleteDigestItemEn,
  hasCompleteIssueEn,
  hasCompletePersonEn,
  hasCompleteWatchlistEn,
  resolvePersonTopicSlugs,
  validateAllData,
} from './lib/validate-core.mjs';
import { formatWatchlistEvidenceMetric } from './lib/format-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(rootDir, 'data');
const distDir = path.join(rootDir, 'dist');
const errors = [];
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const XML_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/;

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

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
    return;
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== 1200 || h !== 630) {
    errors.push(`OG PNG 尺寸不符合 1200×630: dist/${relPath} (${w}×${h})`);
  }
}

function relToUrlPath(rel) {
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel}`;
}

function urlPathToRel(urlPath) {
  const clean = urlPath.split('#')[0].split('?')[0];
  if (clean === '/') return 'index.html';
  if (clean.endsWith('/')) return `${clean.slice(1)}index.html`;
  return clean.slice(1);
}

function extractMetaContent(html, attrName, attrVal) {
  const re1 = new RegExp(`<meta\\b[^>]*${attrName}="${attrVal}"[^>]*content="([^"]*)"`, 'i');
  const re2 = new RegExp(`<meta\\b[^>]*content="([^"]*)"[^>]*${attrName}="${attrVal}"`, 'i');
  const m = html.match(re1) ?? html.match(re2);
  return m ? decodeHtmlEntities(m[1]) : null;
}

function extractHreflangs(html) {
  const map = new Map();
  for (const m of html.matchAll(/<link\b[^>]*rel="alternate"[^>]*>/gi)) {
    const tag = m[0];
    const langMatch = tag.match(/\bhreflang="([^"]+)"/i);
    const hrefMatch = tag.match(/\bhref="([^"]+)"/i);
    if (langMatch && hrefMatch) map.set(langMatch[1], hrefMatch[1]);
  }
  return map;
}

function assertWatchlistCards(relPath, watchlist, locale = 'zh') {
  const abs = path.join(distDir, relPath);
  if (!fs.existsSync(abs)) return;
  const html = fs.readFileSync(abs, 'utf-8');
  const cards = html.match(/<article class="wl-card[\s\S]*?<\/article>/g) ?? [];
  if (cards.length !== watchlist.candidates.length) {
    errors.push(`dist/${relPath} 候选人卡片数量 (${cards.length}) 与数据 (${watchlist.candidates.length}) 不一致`);
    return;
  }
  for (const c of watchlist.candidates) {
    const card = cards.find((block) => block.includes(`data-candidate-id="${c.id}"`));
    if (!card) {
      errors.push(`dist/${relPath} 缺少候选人 ${c.id} 的证据卡片`);
      continue;
    }
    const metricLabel = locale === 'en'
      ? (c.i18n?.en?.recentEvidenceMetricLabel ?? c.recentEvidence.metricLabel)
      : c.recentEvidence.metricLabel;
    const expected = formatWatchlistEvidenceMetric({ ...c.recentEvidence, metricLabel }, locale);
    if (!card.includes(expected)) {
      errors.push(`dist/${relPath} 候选人 ${c.id} 卡片未渲染预期指标 "${expected}"`);
    }
    if (c.recentEvidence.bookmarks == null && c.recentEvidence.stars != null && (card.includes('收藏 未获取') || card.includes('Bookmarks N/A'))) {
      errors.push(`dist/${relPath} 候选人 ${c.id} 有 Stars 却仍显示未获取`);
    }
  }
}

function assertRssFeed(relPath) {
  const abs = assertFileExists(relPath);
  if (!abs) return;
  const xml = fs.readFileSync(abs, 'utf-8');
  if (!xml.includes('<rss') || !xml.includes('<channel>')) {
    errors.push(`dist/${relPath} 不是合法的 RSS 2.0 XML`);
  }
  if (XML_CTRL_RE.test(xml)) {
    errors.push(`dist/${relPath} 包含非法 XML 控制字符`);
  }
}

const dsResult = validateAllData(dataDir);
if (!dsResult.ok) {
  console.error('数据校验失败，无法检查构建产物。');
  process.exit(1);
}
const { site, people, issues, watchlists, models, digest } = dsResult.data;
const origin = site.domain.replace(/\/$/, '');
const topics = site.topics ?? [];

// 1. Verify required static files, GEO files, and RSS feeds
const robotsAbs = assertFileExists('robots.txt');
if (robotsAbs) {
  const robotsTxt = fs.readFileSync(robotsAbs, 'utf-8');
  if (!/^Disallow:\s*\/api\/\s*$/m.test(robotsTxt)) {
    errors.push('dist/robots.txt 缺少 Disallow: /api/');
  }
}
assertFileExists('_headers');
assertFileExists('llms.txt');
assertFileExists('llms-full.txt');
assertRssFeed('rss.xml');
assertRssFeed('en/rss.xml');
assertRssFeed('digest/rss.xml');
assertRssFeed('en/digest/rss.xml');
assertFileExists('digest/daily.json');
assertFileExists('digest/brief.txt');
const sitemapAbs = assertFileExists('sitemap.xml');
const sitemapXml = sitemapAbs ? fs.readFileSync(sitemapAbs, 'utf-8') : '';

if (site.seo?.indexNowKey) {
  const keyFile = `${site.seo.indexNowKey}.txt`;
  const keyAbs = assertFileExists(keyFile);
  if (keyAbs && fs.readFileSync(keyAbs, 'utf-8').trim() !== site.seo.indexNowKey) {
    errors.push(`dist/${keyFile} 内容与 data/site.json [seo.indexNowKey] 不一致`);
  }
}

// 2. Verify OG PNG artifacts (zh + en + topics + models + digest)
const ogFiles = [
  'og/default.png', 'og/en/default.png',
  'og/models.png', 'og/en/models.png',
  'og/models-compare.png', 'og/en/models-compare.png',
  'og/prompts.png', 'og/en/prompts.png',
  'og/submit.png', 'og/en/submit.png',
  'og/digest.png', 'og/en/digest.png',
];
for (const p of people) {
  ogFiles.push(`og/people/${p.id}.png`, `og/en/people/${p.id}.png`);
}
for (const m of models?.entries ?? []) {
  ogFiles.push(`og/models/${m.id}.png`, `og/en/models/${m.id}.png`);
}
for (const issue of issues) {
  ogFiles.push(`og/issues/${issue.id}.png`, `og/en/issues/${issue.id}.png`);
}
for (const wl of watchlists) {
  ogFiles.push(`og/watchlist/${wl.id}.png`, `og/en/watchlist/${wl.id}.png`);
}
for (const t of topics) {
  ogFiles.push(`og/topics/${t.slug}.png`, `og/en/topics/${t.slug}.png`);
}
for (const og of ogFiles) assertValidPng(og);

const svgBadges = [
  ...people.flatMap((p) => [`badge/people/${p.id}.svg`, `badge/en/people/${p.id}.svg`]),
  ...(models?.entries ?? []).map((m) => `badge/models/${m.id}.svg`),
];
for (const rel of svgBadges) {
  const abs = assertFileExists(rel);
  if (!abs) continue;
  const svg = fs.readFileSync(abs, 'utf-8');
  if (!svg.includes('<svg') || !svg.includes('</svg>') || XML_CTRL_RE.test(svg)) {
    errors.push(`dist/${rel} 不是合法 SVG 荣誉徽章`);
  }
}

// 3. Ensure all expected HTML routes exist
const expectedPages = [
  'index.html', 'en/index.html',
  'models/index.html', 'en/models/index.html',
  'models/compare/index.html', 'en/models/compare/index.html',
  'prompts/index.html', 'en/prompts/index.html',
  'digest/index.html', 'en/digest/index.html',
  'topics/index.html', 'en/topics/index.html',
  'methodology/index.html', 'en/methodology/index.html',
  'submit/index.html', 'en/submit/index.html',
  'watchlist/index.html', 'en/watchlist/index.html',
  'archive/index.html', 'en/archive/index.html',
  'about/index.html', 'en/about/index.html',
  '404.html',
  ...people.flatMap((p) => [`people/${p.id}/index.html`, `en/people/${p.id}/index.html`]),
  ...(models?.entries ?? []).flatMap((m) => [`models/${m.id}/index.html`, `en/models/${m.id}/index.html`]),
  ...issues.flatMap((i) => [`issues/${i.id}/index.html`, `en/issues/${i.id}/index.html`]),
  ...topics.flatMap((t) => [`topics/${t.slug}/index.html`, `en/topics/${t.slug}/index.html`]),
  ...watchlists.flatMap((w) => [`watchlist/${w.id}/index.html`, `en/watchlist/${w.id}/index.html`]),
];
for (const rel of expectedPages) assertFileExists(rel);

if (watchlists.length > 0) {
  for (const wl of watchlists) {
    assertWatchlistCards(`watchlist/${wl.id}/index.html`, wl, 'zh');
    assertWatchlistCards(`en/watchlist/${wl.id}/index.html`, wl, 'en');
  }
  const latestWl = watchlists[watchlists.length - 1];
  assertWatchlistCards('watchlist/index.html', latestWl, 'zh');
  assertWatchlistCards('en/watchlist/index.html', latestWl, 'en');
}

// 4. Walk all built HTML files for comprehensive SEO/GEO/link/hreflang checks
const htmlFiles = [];
const walk = (dir, rel = '') => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const nextRel = rel ? `${rel}/${e.name}` : e.name;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, nextRel);
    else if (e.name.endsWith('.html')) htmlFiles.push({ rel: nextRel, html: fs.readFileSync(abs, 'utf-8') });
  }
};
walk(distDir);

const idsByFile = new Map();
const pageInfoByRel = new Map();
const pageInfoByUrl = new Map();
const inboundByRel = new Map();

for (const f of htmlFiles) {
  const ids = new Set();
  for (const m of f.html.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
  idsByFile.set(f.rel, ids);
  inboundByRel.set(f.rel, new Set());

  const urlPath = relToUrlPath(f.rel);
  const absUrl = `${origin}${urlPath}`;
  const isEn = f.rel.startsWith('en/');
  const robots = extractMetaContent(f.html, 'name', 'robots') ?? '';
  const isNoindex = /\bnoindex\b/i.test(robots);
  const hasCanonical = /<link\b[^>]*rel="canonical"[^>]*>/i.test(f.html);
  const hreflangs = extractHreflangs(f.html);

  const info = { rel: f.rel, urlPath, absUrl, isEn, robots, isNoindex, hasCanonical, hreflangs };
  pageInfoByRel.set(f.rel, info);
  pageInfoByUrl.set(absUrl, info);

  // Per-page hard checks
  const titleMatch = f.html.match(/<title>([^<]+)<\/title>/i);
  if (!titleMatch) {
    errors.push(`dist/${f.rel} 缺少 <title>`);
  } else {
    const titleText = decodeHtmlEntities(titleMatch[1]).trim();
    const maxTitle = isEn ? 68 : 45;
    if (titleText.length === 0 || titleText.length > maxTitle) {
      errors.push(`dist/${f.rel} <title> 长度 (${titleText.length}) 超出预算 (<= ${maxTitle}): "${titleText}"`);
    }
    if (titleText.includes('&…')) {
      errors.push(`dist/${f.rel} <title> 存在异常半截截断 ("&…"): "${titleText}"`);
    }
  }

  const desc = extractMetaContent(f.html, 'name', 'description');
  if (!desc || desc.trim().length < 35 || desc.trim().length > 200) {
    errors.push(`dist/${f.rel} meta description 缺失或长度异常 (${desc ? desc.trim().length : 0})`);
  }

  if (!/<meta\s+property="og:image"\s+content="https?:\/\/[^"]+"/i.test(f.html)) {
    errors.push(`dist/${f.rel} 缺少 og:image`);
  }
  if (!/<meta\s+name="twitter:card"\s+content="[^"]+"/i.test(f.html)) {
    errors.push(`dist/${f.rel} 缺少 twitter:card`);
  }

  const h1Count = (f.html.match(/<h1\b/gi) ?? []).length;
  if (h1Count !== 1) {
    errors.push(`dist/${f.rel} 必须恰好包含 1 个 <h1>，实际为 ${h1Count}`);
  }

  if (f.html.includes('[CHECK]')) {
    errors.push(`dist/${f.rel} 包含未清理的 [CHECK] 占位符`);
  }

  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(f.html)) {
    errors.push(`dist/${f.rel} 不得引用海外阻塞字体源 (fonts.googleapis.com / fonts.gstatic.com)`);
  }

  if (/Oliver\s*(?:亲手)?实测|Oliver\s+(?:Field-)?Tested/i.test(f.html)) {
    errors.push(`dist/${f.rel} 仍包含已下线的 "Oliver 实测 / Oliver Tested" 文案，请统一为精选博主实测`);
  }

  const jsonLdBlocks = [...f.html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  if (!isNoindex && jsonLdBlocks.length === 0) {
    errors.push(`dist/${f.rel} 可收录页面缺少 JSON-LD 结构化数据`);
  }
  for (const [idx, match] of jsonLdBlocks.entries()) {
    try {
      const parsed = JSON.parse(match[1]);
      if (!parsed['@context']) errors.push(`dist/${f.rel} JSON-LD[${idx}] 缺少 @context`);
    } catch (err) {
      errors.push(`dist/${f.rel} JSON-LD[${idx}] 解析失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (f.rel === '404.html') {
    if (!isNoindex) errors.push('dist/404.html 必须包含 meta robots noindex');
    if (hasCanonical) errors.push('dist/404.html 不得包含 <link rel="canonical">');
  } else if (!hasCanonical) {
    errors.push(`dist/${f.rel} 缺少 <link rel="canonical">`);
  }
}

// Empty watchlist must be noindex
if (watchlists.length === 0) {
  for (const wlRel of ['watchlist/index.html', 'en/watchlist/index.html']) {
    if (!pageInfoByRel.get(wlRel)?.isNoindex) {
      errors.push(`dist/${wlRel} 无周观察数据时必须标记 noindex`);
    }
  }
}

// 5. Internal link & anchor integrity + inbound link graph
for (const f of htmlFiles) {
  for (const m of f.html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/g)) {
    const tag = m[0];
    const href = m[1];
    if (!href || /^(https?:|mailto:|tel:)/.test(href)) continue;
    if (href.startsWith('#')) {
      const frag = href.slice(1);
      if (frag && !idsByFile.get(f.rel)?.has(frag)) {
        errors.push(`dist/${f.rel} 存在失效页内锚点 #${frag}`);
      }
      continue;
    }
    if (!href.startsWith('/')) continue;
    if (/^\/(?:en\/)?models\/compare\/\?/.test(href) && !/\brel="[^"]*\bnofollow\b[^"]*"/i.test(tag)) {
      errors.push(`dist/${f.rel} 带参数的模型对比链接缺少 rel="nofollow": ${href}`);
    }
    const [rawPath, frag] = href.split('#');
    const targetRel = urlPathToRel(rawPath);
    if (!fs.existsSync(path.join(distDir, targetRel))) {
      errors.push(`dist/${f.rel} 存在失效站内链接 ${href} -> 缺失 dist/${targetRel}`);
    } else {
      if (frag && !idsByFile.get(targetRel)?.has(frag)) {
        errors.push(`dist/${f.rel} 站内锚点 ${href} 在 dist/${targetRel} 中不存在 #${frag}`);
      }
      if (targetRel !== f.rel && inboundByRel.has(targetRel) && !rawPath.includes('?')) {
        inboundByRel.get(targetRel).add(f.rel);
      }
    }
  }
}

// 6. Parse sitemap.xml & enforce strict noindex / hreflang consistency
const sitemapEntries = new Map();
const sitemapLastmod = new Map();
for (const block of sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const locMatch = block[1].match(/<loc>([^<]+)<\/loc>/);
  if (!locMatch) continue;
  const loc = locMatch[1].trim();
  const lmMatch = block[1].match(/<lastmod>([^<]+)<\/lastmod>/);
  if (lmMatch) sitemapLastmod.set(loc, lmMatch[1].trim());
  const xlinks = new Map();
  for (const xm of block[1].matchAll(/<xhtml:link\b[^>]*rel="alternate"[^>]*>/g)) {
    const langM = xm[0].match(/hreflang="([^"]+)"/);
    const hrefM = xm[0].match(/href="([^"]+)"/);
    if (langM && hrefM) xlinks.set(langM[1], hrefM[1]);
  }
  sitemapEntries.set(loc, xlinks);
}

const homeLastmod = sitemapLastmod.get(`${origin}/`) ?? '';
const expectedFreshMin = [digest?.capturedDate, models?.capturedDate].filter(Boolean).sort().at(-1) ?? '';
if (expectedFreshMin && homeLastmod < expectedFreshMin) {
  errors.push(`dist/sitemap.xml 首页 <lastmod> (${homeLastmod}) 落后于每日最新数据日期 (${expectedFreshMin})`);
}

for (const info of pageInfoByRel.values()) {
  const inSitemap = sitemapEntries.has(info.absUrl);
  if (info.isNoindex && inSitemap) {
    errors.push(`dist/sitemap.xml 不得收录 noindex 页面: ${info.absUrl}`);
  }
  if (!info.isNoindex && !inSitemap) {
    errors.push(`dist/sitemap.xml 缺少可收录页面: ${info.absUrl}`);
  }
  if (!info.isNoindex) {
    const inboundCount = inboundByRel.get(info.rel)?.size ?? 0;
    if (inboundCount < 3) {
      errors.push(`dist/${info.rel} 可收录页面站内入链不足 3 条（当前仅 ${inboundCount} 条）`);
    }
  }

  // Reciprocal hreflang validation
  if (info.isNoindex && info.hreflangs.size > 0) {
    errors.push(`dist/${info.rel} 为 noindex 页面，不得输出 hreflang`);
  }
  if (info.hreflangs.size > 0) {
    for (const reqLang of ['zh', 'en', 'x-default']) {
      if (!info.hreflangs.has(reqLang)) {
        errors.push(`dist/${info.rel} 缺少 hreflang="${reqLang}"`);
      }
    }
    const zhTarget = info.hreflangs.get('zh');
    const enTarget = info.hreflangs.get('en');
    const xDefTarget = info.hreflangs.get('x-default');
    const zhInfo = zhTarget ? pageInfoByUrl.get(zhTarget) : null;
    const enInfo = enTarget ? pageInfoByUrl.get(enTarget) : null;
    if (!zhInfo || zhInfo.isNoindex) errors.push(`dist/${info.rel} hreflang="zh" 指向不存在或 noindex 页面: ${zhTarget}`);
    if (!enInfo || enInfo.isNoindex) errors.push(`dist/${info.rel} hreflang="en" 指向不存在或 noindex 页面: ${enTarget}`);
    if (xDefTarget !== enTarget) errors.push(`dist/${info.rel} hreflang="x-default" 必须指向英文规范页 (${enTarget})`);
    if (zhInfo && enInfo) {
      if (zhInfo.hreflangs.get('en') !== enTarget || enInfo.hreflangs.get('zh') !== zhTarget) {
        errors.push(`dist/${info.rel} hreflang 双向不对称: ${zhTarget} <-> ${enTarget}`);
      }
    }
    const smLinks = sitemapEntries.get(info.absUrl);
    if (smLinks) {
      for (const reqLang of ['zh', 'en', 'x-default']) {
        if (smLinks.get(reqLang) !== info.hreflangs.get(reqLang)) {
          errors.push(`dist/sitemap.xml 中 ${info.absUrl} 的 xhtml:link[${reqLang}] 与 HTML hreflang 不一致`);
        }
      }
    }
  }
}

// Verify expected en completeness matches sitemap presence
for (const p of people) {
  const enUrl = `${origin}/en/people/${p.id}/`;
  const shouldIndexEn = hasCompletePersonEn(p);
  if (shouldIndexEn && !sitemapEntries.has(enUrl)) errors.push(`dist/sitemap.xml 缺少英文完整人物页: ${enUrl}`);
  if (!shouldIndexEn && sitemapEntries.has(enUrl)) errors.push(`dist/sitemap.xml 不得收录英文未完整人物页: ${enUrl}`);
}
for (const i of issues) {
  const enUrl = `${origin}/en/issues/${i.id}/`;
  const shouldIndexEn = hasCompleteIssueEn(i);
  if (shouldIndexEn && !sitemapEntries.has(enUrl)) errors.push(`dist/sitemap.xml 缺少英文完整月榜页: ${enUrl}`);
}
for (const w of watchlists) {
  const enUrl = `${origin}/en/watchlist/${w.id}/`;
  if (hasCompleteWatchlistEn(w) && !sitemapEntries.has(enUrl)) errors.push(`dist/sitemap.xml 缺少英文周观察页: ${enUrl}`);
}

// Verify topic anti-thin rule consistency
for (const t of topics) {
  const minPeople = t.minPeopleForIndex ?? 3;
  const memberCount = people.filter((p) => resolvePersonTopicSlugs(p, topics).includes(t.slug)).length;
  const zhUrl = `${origin}/topics/${t.slug}/`;
  if (memberCount < minPeople && sitemapEntries.has(zhUrl)) {
    errors.push(`dist/sitemap.xml 不得收录成员数不足 ${minPeople} 人的主题页: ${zhUrl}`);
  }
}

// Verify models & digest rendered counts and sitemap indexability
if (models) {
  for (const rel of ['models/index.html', 'en/models/index.html']) {
    const abs = path.join(distDir, rel);
    if (fs.existsSync(abs)) {
      const html = fs.readFileSync(abs, 'utf-8');
      const count = (html.match(/<li\b[^>]*\bdata-model-row\b/g) ?? []).length;
      if (count !== models.entries.length) {
        errors.push(`dist/${rel} 渲染模型行数 (${count}) 与 data/models.json (${models.entries.length}) 不一致`);
      }
      if (models.entries.length >= 3) {
        if (!html.includes('"@type":"Dataset"')) {
          errors.push(`dist/${rel} 缺少 Dataset JSON-LD 结构化数据`);
        }
        if (!html.includes('"@type":"FAQPage"')) {
          errors.push(`dist/${rel} 缺少 FAQPage JSON-LD 结构化数据`);
        }
      }
    }
  }
  const shouldIndexModels = models.entries.length >= 3;
  for (const u of [
    `${origin}/models/`,
    `${origin}/en/models/`,
    `${origin}/models/compare/`,
    `${origin}/en/models/compare/`,
    ...models.entries.flatMap((m) => [`${origin}/models/${m.id}/`, `${origin}/en/models/${m.id}/`]),
  ]) {
    if (shouldIndexModels && !sitemapEntries.has(u)) errors.push(`dist/sitemap.xml 缺少模型相关页面: ${u}`);
    if (!shouldIndexModels && sitemapEntries.has(u)) errors.push(`dist/sitemap.xml 不得收录条目不足的模型页面: ${u}`);
  }
}

const totalPromptSnippets = people.reduce((sum, p) => sum + (p.promptSnippets?.length ?? 0), 0);
const enPromptSnippets = people
  .filter((p) => hasCompletePersonEn(p))
  .reduce((sum, p) => sum + (p.promptSnippets?.length ?? 0), 0);
if (totalPromptSnippets >= 3) {
  const promptsHtml = fs.readFileSync(path.join(distDir, 'prompts/index.html'), 'utf-8');
  const renderedZh = (promptsHtml.match(/<article\b[^>]*\bdata-prompt-card\b/g) ?? []).length;
  if (renderedZh !== totalPromptSnippets) {
    errors.push(`dist/prompts/index.html 渲染提示词卡片数 (${renderedZh}) 与预期 (${totalPromptSnippets}) 不一致`);
  }
  if (!sitemapEntries.has(`${origin}/prompts/`)) errors.push(`dist/sitemap.xml 缺少提示词库页面: ${origin}/prompts/`);
}
if (enPromptSnippets >= 3) {
  const enPromptsHtml = fs.readFileSync(path.join(distDir, 'en/prompts/index.html'), 'utf-8');
  const renderedEn = (enPromptsHtml.match(/<article\b[^>]*\bdata-prompt-card\b/g) ?? []).length;
  if (renderedEn !== enPromptSnippets) {
    errors.push(`dist/en/prompts/index.html 渲染提示词卡片数 (${renderedEn}) 与预期 (${enPromptSnippets}) 不一致`);
  }
  if (!sitemapEntries.has(`${origin}/en/prompts/`)) errors.push(`dist/sitemap.xml 缺少英文提示词库页面: ${origin}/en/prompts/`);
}

if (digest) {
  const enItems = digest.items.filter((item) => hasCompleteDigestItemEn(item));
  const checkDigestCount = (rel, expected) => {
    const abs = path.join(distDir, rel);
    if (!fs.existsSync(abs)) return;
    const count = (fs.readFileSync(abs, 'utf-8').match(/<article\b[^>]*\bdata-digest-card\b/g) ?? []).length;
    if (count !== expected) {
      errors.push(`dist/${rel} 渲染精选卡片数 (${count}) 与预期 (${expected}) 不一致`);
    }
  };
  checkDigestCount('digest/index.html', digest.items.length);
  checkDigestCount('en/digest/index.html', enItems.length);
  const zhDigestUrl = `${origin}/digest/`;
  const enDigestUrl = `${origin}/en/digest/`;
  if (digest.items.length >= 3 && !sitemapEntries.has(zhDigestUrl)) errors.push(`dist/sitemap.xml 缺少精选动态页: ${zhDigestUrl}`);
  if (enItems.length >= 3 && !sitemapEntries.has(enDigestUrl)) errors.push(`dist/sitemap.xml 缺少英文精选动态页: ${enDigestUrl}`);
  if (enItems.length < 3 && sitemapEntries.has(enDigestUrl)) errors.push(`dist/sitemap.xml 不得收录英文条目不足的精选页: ${enDigestUrl}`);
}

if (errors.length > 0) {
  console.error(`\n[BUILD VERIFICATION FAILED] 发现 ${errors.length} 处构建产物或 SEO 门禁问题:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// Non-blocking curated creator field-test coverage warning
const latestIssue = issues[issues.length - 1];
const peopleById = new Map(people.map((p) => [p.id, p]));
const testedCount = latestIssue.entries.filter((e) => {
  const p = peopleById.get(e.personId);
  return Boolean(e.oliverTested || (p?.oliverNote?.testerName && p?.oliverNote?.sourceUrl));
}).length;
const totalRanked = latestIssue.entries.length;
if (testedCount < totalRanked) {
  const pct = totalRanked > 0 ? Math.round((testedCount / totalRanked) * 100) : 0;
  console.warn(
    `[SEO WARNING] 精选博主实测覆盖率：${testedCount}/${totalRanked} (${pct}%) — 建议优先从 X / 全网挖掘并核验 Top 3~5 实践者的可信博主实测记录以强化原创护城河。`
  );
}

const indexableCount = [...pageInfoByRel.values()].filter((i) => !i.isNoindex).length;
console.log(
  `[BUILD VERIFICATION PASSED] 共验证 ${htmlFiles.length} 个 HTML（${indexableCount} 个可收录页，入链均 >= 3）、双向 hreflang、JSON-LD、Sitemap、llms.txt、双语 RSS、_headers 与 ${ogFiles.length} 张 1200×630 PNG OG 卡片全部通过。`
);
