import crypto from 'node:crypto';
import { isValidCalendarDate } from './validate-core.mjs';

export const EPOCH_ECI_CSV_URL = 'https://epoch.ai/data/eci_scores.csv';
export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export const PRIMARY_DIGEST_SOURCES = [
  {
    id: 'openai',
    name: 'OpenAI 官方新闻',
    nameEn: 'OpenAI News',
    url: 'https://openai.com/news/',
    feedUrl: 'https://openai.com/news/rss.xml',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'en',
    weight: 10,
    aiFilter: false,
  },
  {
    id: 'deepmind',
    name: 'Google DeepMind 博客',
    nameEn: 'Google DeepMind Blog',
    url: 'https://deepmind.google/blog/',
    feedUrl: 'https://deepmind.google/blog/rss.xml',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'en',
    weight: 10,
    aiFilter: false,
  },
  {
    id: 'google-ai',
    name: 'Google AI 官方博客',
    nameEn: 'Google AI Blog',
    url: 'https://blog.google/technology/ai/',
    feedUrl: 'https://blog.google/technology/ai/rss/',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'en',
    weight: 9,
    aiFilter: false,
  },
  {
    id: 'qwen',
    name: '通义千问 Qwen 博客',
    nameEn: 'Qwen Official Blog',
    url: 'https://qwenlm.github.io/blog/',
    feedUrl: 'https://qwenlm.github.io/blog/index.xml',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'en',
    weight: 9,
    aiFilter: false,
  },
  {
    id: 'hf-blog',
    name: 'Hugging Face 博客',
    nameEn: 'Hugging Face Blog',
    url: 'https://huggingface.co/blog',
    feedUrl: 'https://huggingface.co/blog/feed.xml',
    kind: 'rss',
    defaultCategory: 'tools',
    lang: 'en',
    weight: 9,
    aiFilter: false,
  },
  {
    id: 'hf-papers',
    name: 'Hugging Face 每日论文',
    nameEn: 'Hugging Face Daily Papers',
    url: 'https://huggingface.co/papers',
    feedUrl: 'https://huggingface.co/api/daily_papers?limit=12',
    kind: 'hf-papers',
    defaultCategory: 'papers',
    lang: 'en',
    weight: 8,
    aiFilter: false,
  },
  {
    id: 'github-ai',
    name: 'GitHub AI & ML 博客',
    nameEn: 'GitHub AI & ML Blog',
    url: 'https://github.blog/ai-and-ml/',
    feedUrl: 'https://github.blog/ai-and-ml/feed/',
    kind: 'rss',
    defaultCategory: 'tools',
    lang: 'en',
    weight: 9,
    aiFilter: false,
  },
  {
    id: 'simonw',
    name: 'Simon Willison 实战笔记',
    nameEn: "Simon Willison's Weblog",
    url: 'https://simonwillison.net/',
    feedUrl: 'https://simonwillison.net/atom/everything/',
    kind: 'rss',
    defaultCategory: 'practitioners',
    lang: 'en',
    weight: 9,
    aiFilter: false,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare 工程博客',
    nameEn: 'Cloudflare Blog',
    url: 'https://blog.cloudflare.com/',
    feedUrl: 'https://blog.cloudflare.com/rss/',
    kind: 'rss',
    defaultCategory: 'engineering',
    lang: 'en',
    weight: 8,
    aiFilter: true,
  },
  {
    id: 'vercel',
    name: 'Vercel AI & 更新日志',
    nameEn: 'Vercel Changelog',
    url: 'https://vercel.com/changelog',
    feedUrl: 'https://vercel.com/atom',
    kind: 'rss',
    defaultCategory: 'tools',
    lang: 'en',
    weight: 8,
    aiFilter: true,
  },
  {
    id: 'trailofbits',
    name: 'Trail of Bits 安全研究',
    nameEn: 'Trail of Bits Blog',
    url: 'https://blog.trailofbits.com/',
    feedUrl: 'https://blog.trailofbits.com/index.xml',
    kind: 'rss',
    defaultCategory: 'engineering',
    lang: 'en',
    weight: 8,
    aiFilter: true,
  },
];

const AI_TOPIC_RE =
  /\b(ai|llm|llms|agent|agents|agentic|model|models|gpt|claude|gemini|deepseek|qwen|kimi|minimax|glm|llama|mcp|prompt|prompts|eval|evals|inference|token|tokens|rag|copilot|codex|vibe coding|benchmark|benchmarks|reasoning|transformer|diffusion|multimodal|ai sdk|embedding|vector|gpu|neural|machine learning)\b/i;

const VARIANT_SUFFIX_RE = /:(?:free|batch|extended|thinking|beta|nitro|floor|tee|online)$/i;
const XML_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  middot: '·',
  copy: '©',
};

export function roundTo(num, digits = 2) {
  const factor = 10 ** digits;
  const v = Math.round(num * factor) / factor;
  return Object.is(v, -0) ? 0 : v;
}

export function parseCsv(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }
  return rows;
}

export function normalizeModelKey(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/^[^:]+:\s*/, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseModelKey(key) {
  return key.replace(/[\s.-]+/g, '');
}

function slugifyModelId(name) {
  const base = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 90);
  if (/^[a-z0-9][a-z0-9._-]{1,100}$/.test(base)) return base;
  return `model-${crypto.createHash('sha256').update(String(name)).digest('hex').slice(0, 10)}`;
}

function parseOptionalNumber(raw, digits = 2) {
  if (raw == null || String(raw).trim() === '') return null;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  return roundTo(n, digits);
}

function normalizeIsoTimestamp(nowIso) {
  const dt = nowIso ? new Date(nowIso) : new Date();
  const safe = Number.isNaN(dt.getTime()) ? new Date() : dt;
  return safe.toISOString();
}

export function buildModelsDataset(eciCsvText, openRouterPayload, nowIso = new Date().toISOString(), { maxModels = 60 } = {}) {
  const capturedAt = normalizeIsoTimestamp(nowIso);
  const capturedDate = capturedAt.slice(0, 10);

  const table = parseCsv(eciCsvText);
  if (table.length < 2) {
    throw new Error('Epoch AI ECI CSV 内容为空或缺少数据行');
  }
  const headerMap = new Map(table[0].map((h, idx) => [h.trim().toLowerCase(), idx]));
  const col = (row, ...names) => {
    for (const n of names) {
      const idx = headerMap.get(n.toLowerCase());
      if (idx !== undefined) return (row[idx] ?? '').trim();
    }
    return '';
  };

  // Build OpenRouter lookup maps skipping variant suffixes
  const orList = Array.isArray(openRouterPayload?.data)
    ? openRouterPayload.data
    : Array.isArray(openRouterPayload)
      ? openRouterPayload
      : [];
  const orExact = new Map();
  const orCollapsed = new Map();

  for (const m of orList) {
    if (!m || typeof m.id !== 'string') continue;
    if (VARIANT_SUFFIX_RE.test(m.id)) continue;
    const slug = m.id.split('/').pop() ?? m.id;
    const keys = [normalizeModelKey(m.name), normalizeModelKey(slug)].filter(Boolean);
    for (const k of keys) {
      if (!orExact.has(k)) orExact.set(k, m);
      const ck = collapseModelKey(k);
      if (ck && !orCollapsed.has(ck)) orCollapsed.set(ck, m);
    }
  }

  // Deduplicate ECI rows by normalized model name (keeping highest ECI)
  const deduped = new Map();
  for (const row of table.slice(1)) {
    const rawName = col(row, 'Display name', 'Model');
    if (!rawName) continue;
    const eci = parseOptionalNumber(col(row, 'eci'), 2);
    if (eci === null || eci < 0 || eci > 300) continue;

    let ciLow = parseOptionalNumber(col(row, 'eci_ci_low'), 2);
    let ciHigh = parseOptionalNumber(col(row, 'eci_ci_high'), 2);
    if (ciLow !== null && (ciLow < 0 || ciLow > 300)) ciLow = null;
    if (ciHigh !== null && (ciHigh < 0 || ciHigh > 300)) ciHigh = null;
    if (ciLow !== null && ciHigh !== null && ciLow > ciHigh) {
      [ciLow, ciHigh] = [ciHigh, ciLow];
    }

    const rawDate = col(row, 'date').slice(0, 10);
    const releaseDate = isValidCalendarDate(rawDate) ? rawDate : null;
    const organization = (col(row, 'Organization') || 'Unknown').slice(0, 80);
    const country = (col(row, 'Country (of organization)', 'Country') || 'Unknown').slice(0, 80);
    const accessibility = (col(row, 'Model accessibility', 'Accessibility group') || 'API access').slice(0, 80);
    const accessGroup = col(row, 'Accessibility group');
    const isOpenWeights = /open/i.test(`${accessGroup} ${accessibility}`);

    const normKey = normalizeModelKey(rawName);
    const existing = deduped.get(normKey);
    if (!existing || eci > existing.eciScore) {
      deduped.set(normKey, {
        name: rawName.slice(0, 120),
        organization,
        country,
        releaseDate,
        eciScore: eci,
        eciCiLow: ciLow,
        eciCiHigh: ciHigh,
        isOpenWeights,
        accessibility,
        normKey,
      });
    }
  }

  const sorted = [...deduped.values()]
    .sort((a, b) => {
      if (b.eciScore !== a.eciScore) return b.eciScore - a.eciScore;
      const da = a.releaseDate ?? '';
      const db = b.releaseDate ?? '';
      if (db !== da) return db.localeCompare(da);
      return a.name.localeCompare(b.name);
    })
    .slice(0, maxModels);

  const usedIds = new Set();
  const entries = sorted.map((item, idx) => {
    const match = orExact.get(item.normKey) ?? orCollapsed.get(collapseModelKey(item.normKey)) ?? null;
    let id = slugifyModelId(item.name);
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix++;
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);

    let inputPricePerM = null;
    let outputPricePerM = null;
    let contextLength = null;
    let openRouterId = null;

    if (match) {
      openRouterId = String(match.id).slice(0, 120);
      const rawIn = Number(match.pricing?.prompt);
      const rawOut = Number(match.pricing?.completion);
      if (Number.isFinite(rawIn) && rawIn >= 0) inputPricePerM = roundTo(rawIn * 1e6, 4);
      if (Number.isFinite(rawOut) && rawOut >= 0) outputPricePerM = roundTo(rawOut * 1e6, 4);
      const rawCtx = Number(match.context_length);
      if (Number.isInteger(rawCtx) && rawCtx > 0) contextLength = rawCtx;
    }

    return {
      rank: idx + 1,
      id,
      name: item.name,
      organization: item.organization,
      country: item.country,
      releaseDate: item.releaseDate,
      eciScore: item.eciScore,
      eciCiLow: item.eciCiLow,
      eciCiHigh: item.eciCiHigh,
      isOpenWeights: item.isOpenWeights,
      accessibility: item.accessibility,
      openRouterId,
      inputPricePerM,
      outputPricePerM,
      contextLength,
      sourceUrl: openRouterId ? `https://openrouter.ai/${openRouterId}` : 'https://epoch.ai/benchmarks/eci',
    };
  });

  const stats = {
    totalModels: entries.length,
    openWeightsCount: entries.filter((e) => e.isOpenWeights).length,
    pricedCount: entries.filter((e) => e.inputPricePerM !== null && e.outputPricePerM !== null).length,
    chineseLabCount: entries.filter((e) => e.country === 'China').length,
  };

  return {
    capturedAt,
    capturedDate,
    methodology: {
      name: 'Epoch AI 综合能力指数（ECI）+ OpenRouter 实时 API 定价',
      nameEn: 'Epoch Capabilities Index (ECI) + OpenRouter Live API Pricing',
      summary:
        '综合能力评分直接采用 Epoch AI 开源许可（CC BY 4.0）发布的 Epoch Capabilities Index（ECI）及 95% 置信区间，并自动关联 OpenRouter 公开模型目录获取实时每百万 Token API 价格与上下文长度，每日定时同步更新。',
      summaryEn:
        'Capability rankings use Epoch AI\'s CC BY 4.0 Epoch Capabilities Index (ECI) with 95% confidence intervals, joined daily with OpenRouter\'s public models catalog for live per-million-token API pricing and context window specs.',
      sources: [
        {
          name: 'Epoch AI · Epoch Capabilities Index (ECI)',
          url: 'https://epoch.ai/benchmarks/eci',
          license: 'CC BY 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        {
          name: 'OpenRouter · Public Models Catalog API',
          url: 'https://openrouter.ai/models',
          license: 'Public Read-Only API',
        },
      ],
    },
    stats,
    entries,
  };
}

export function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

export function stripHtml(str) {
  return decodeHtmlEntities(str)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(XML_CTRL_RE, '')
    .replace(/\[CHECK\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateClean(str, maxLen) {
  const safe = String(str ?? '').toWellFormed().trim();
  const chars = Array.from(safe);
  if (chars.length <= maxLen) return safe;
  const sliced = chars.slice(0, Math.max(1, maxLen - 1)).join('');
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.65 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:.，；：、\s]+$/, '')}…`;
}

export function sanitizeExcerpt(raw, fallback, maxLen = 280) {
  const text = stripHtml(raw);
  if (text.length < 16) return truncateClean(fallback, maxLen);
  return truncateClean(text, maxLen);
}

export function canonicalizeUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(String(raw).trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(?:utm_|ref$|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    return u.toString();
  } catch {
    return null;
  }
}

function parseDateToYmd(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const ymdMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (ymdMatch && isValidCalendarDate(ymdMatch[1])) return ymdMatch[1];
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  const ymd = dt.toISOString().slice(0, 10);
  return isValidCalendarDate(ymd) ? ymd : null;
}

function extractTagContent(block, tagName) {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function extractAtomLink(block) {
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)];
  for (const m of links) {
    const attrs = m[1];
    const rel = attrs.match(/\brel=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? 'alternate';
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href && rel === 'alternate') return decodeHtmlEntities(href);
  }
  for (const m of links) {
    const href = m[1].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) return decodeHtmlEntities(href);
  }
  const textLink = extractTagContent(block, 'link');
  return textLink ? decodeHtmlEntities(textLink).trim() : '';
}

export function parseRssOrAtom(xmlText, sourceMeta) {
  const text = String(xmlText ?? '');
  const isAtom = /<entry\b/i.test(text) && !/<item\b/i.test(text);
  const blockRe = isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi;
  const out = [];

  for (const m of text.matchAll(blockRe)) {
    const block = m[0];
    const title = truncateClean(stripHtml(extractTagContent(block, 'title')), 240);
    const link = isAtom
      ? extractAtomLink(block)
      : decodeHtmlEntities(extractTagContent(block, 'link')).trim() || extractAtomLink(block);
    const dateRaw =
      extractTagContent(block, 'pubDate') ||
      extractTagContent(block, 'published') ||
      extractTagContent(block, 'updated') ||
      extractTagContent(block, 'dc:date');
    const summaryRaw =
      extractTagContent(block, 'description') ||
      extractTagContent(block, 'summary') ||
      extractTagContent(block, 'content:encoded') ||
      extractTagContent(block, 'content');

    const url = canonicalizeUrl(link);
    const publishedAt = parseDateToYmd(dateRaw);
    if (!title || title.length < 2 || !url || !publishedAt) continue;

    const fallbackEn = `Official update published by ${sourceMeta.nameEn}. Open the primary source link to read the full technical details.`;
    const summary = sanitizeExcerpt(summaryRaw, fallbackEn, 280);
    out.push({ title, url, publishedAt, summary });
  }
  return out;
}

export function parseHfDailyPapers(jsonArr, sourceMeta) {
  if (!Array.isArray(jsonArr)) return [];
  const out = [];
  for (const row of jsonArr) {
    const p = row?.paper ?? row;
    const paperId = p?.id ? String(p.id).trim() : '';
    const title = truncateClean(stripHtml(p?.title ?? row?.title ?? ''), 240);
    const url = canonicalizeUrl(paperId ? `https://huggingface.co/papers/${paperId}` : '');
    const publishedAt = parseDateToYmd(row?.publishedAt ?? p?.publishedAt ?? p?.submittedOnDailyAt);
    if (!title || title.length < 2 || !url || !publishedAt) continue;

    const fallbackEn = `Daily research paper featured on ${sourceMeta.nameEn}. Open the primary paper page for abstract and code links.`;
    const summary = sanitizeExcerpt(p?.summary ?? row?.summary ?? '', fallbackEn, 280);
    out.push({ title, url, publishedAt, summary });
  }
  return out;
}

export function classifyDigestItem(title, summary, sourceMeta) {
  const text = `${title} ${summary}`;
  let category = sourceMeta.defaultCategory || 'tools';

  if (sourceMeta.id === 'simonw') {
    category = 'practitioners';
  } else if (sourceMeta.id === 'hf-papers' || /\b(arxiv|paper|preprint|technical report|benchmark)\b/i.test(text)) {
    category = 'papers';
  } else if (/\b(security|vulnerability|patching|post-quantum|cryptography|sandbox|guardrail|safety|eval|evaluation)\b/i.test(text)) {
    category = 'engineering';
  } else if (/\b(release|introducing|announcing|model|weights|gemma|gemini|gpt|claude|qwen|deepseek|llama|kimi|minimax)\b/i.test(text)) {
    category = sourceMeta.defaultCategory === 'tools' ? 'tools' : 'models';
  } else if (/\b(sdk|cli|agent|copilot|workflow|mcp|plugin|editor|ide|api)\b/i.test(text)) {
    category = 'tools';
  }

  const tagRules = [
    ['Coding Agents', /\b(coding agent|copilot|codex|claude code|agentic|agent)\b/i],
    ['Open Weights', /\b(open[- ]weights?|open[- ]source|huggingface|qwen|deepseek|gemma|llama)\b/i],
    ['Security', /\b(security|vulnerability|patching|cryptography|guardrail|safety)\b/i],
    ['Evals', /\b(eval|evals|evaluation|benchmark|ablation)\b/i],
    ['CLI & SDK', /\b(cli|sdk|workflow|api|mcp|datasette)\b/i],
    ['Research', /\b(paper|research|science|cancer|reasoning|architecture)\b/i],
  ];
  const tags = [];
  for (const [label, re] of tagRules) {
    if (re.test(text)) tags.push(label);
    if (tags.length >= 3) break;
  }
  return { category, tags };
}

function addDaysYmd(ymd, deltaDays) {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function buildDigestDataset(
  sourceResults,
  nowIso = new Date().toISOString(),
  { maxItems = 36, maxPerSource = 6 } = {}
) {
  const capturedAt = normalizeIsoTimestamp(nowIso);
  const capturedDate = capturedAt.slice(0, 10);
  const maxAllowedDate = addDaysYmd(capturedDate, 1);

  const sources = [];
  const candidates = [];

  for (const res of sourceResults) {
    const meta = res.source;
    const rawItems = Array.isArray(res.items) ? res.items : [];
    const acceptedForSource = [];

    for (const raw of rawItems) {
      const url = canonicalizeUrl(raw.url);
      const publishedAt = parseDateToYmd(raw.publishedAt);
      const title = truncateClean(stripHtml(raw.title), 240);
      if (!url || !publishedAt || publishedAt > maxAllowedDate || title.length < 2) continue;

      const fallbackEn = `Official technical update from ${meta.nameEn}. Read the full primary post at the source link.`;
      const summary = sanitizeExcerpt(raw.summary, fallbackEn, 280);
      if (meta.aiFilter && !AI_TOPIC_RE.test(`${title} ${summary}`)) continue;

      const { category, tags } = classifyDigestItem(title, summary, meta);
      const id = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);

      acceptedForSource.push({
        id,
        title,
        originalTitle: null,
        summary,
        category,
        sourceId: meta.id,
        sourceName: meta.name,
        sourceNameEn: meta.nameEn,
        url,
        publishedAt,
        lang: meta.lang || 'en',
        tags,
        weight: meta.weight ?? 5,
        ...(meta.lang === 'en' ? { i18n: { en: { title, summary } } } : {}),
      });
    }

    // Deduplicate within source and sort by date desc before capping per source
    const uniqueWithin = new Map();
    for (const item of acceptedForSource) {
      if (!uniqueWithin.has(item.url)) uniqueWithin.set(item.url, item);
    }
    const perSourceSorted = [...uniqueWithin.values()]
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
      .slice(0, maxPerSource);

    sources.push({
      id: meta.id,
      name: meta.name,
      nameEn: meta.nameEn,
      url: meta.url,
      feedUrl: meta.feedUrl,
      fetchedCount: perSourceSorted.length,
      status: res.status === 'ok' ? 'ok' : 'error',
    });

    candidates.push(...perSourceSorted);
  }

  // Global deduplication by canonical URL + strict descending date order
  const globalSeen = new Set();
  const merged = [];
  candidates.sort((a, b) => {
    const d = b.publishedAt.localeCompare(a.publishedAt);
    if (d !== 0) return d;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.id.localeCompare(b.id);
  });

  for (const item of candidates) {
    if (globalSeen.has(item.url)) continue;
    globalSeen.add(item.url);
    const { weight: _w, ...cleanItem } = item;
    merged.push(cleanItem);
    if (merged.length >= maxItems) break;
  }

  return {
    capturedAt,
    capturedDate,
    aiSummarized: false,
    sources,
    items: merged,
  };
}

export async function maybeEnrichDigestWithLlm(digest, env = process.env) {
  const openaiKey = env?.OPENAI_API_KEY?.trim();
  const geminiKey = env?.GEMINI_API_KEY?.trim();
  if (!openaiKey && !geminiKey) return digest;

  const targets = digest.items.filter((it) => it.lang === 'en').slice(0, 36);
  if (targets.length === 0) return digest;

  const payload = targets.map((it) => ({ id: it.id, title: it.title, summary: it.summary }));
  const prompt = [
    'Translate each English AI news item into concise, factual Simplified Chinese for technical practitioners.',
    'Do not invent metrics or facts. Return strict JSON: {"items":[{"id":"...","zhTitle":"...","zhSummary":"..."}]}',
    JSON.stringify(payload),
  ].join('\n');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    let rawJsonText = '';
    if (openaiKey) {
      const model = env.OPENAI_MODEL || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
        }),
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`OpenAI HTTP ${resp.status}`);
      const body = await resp.json();
      rawJsonText = body?.choices?.[0]?.message?.content ?? '';
    } else if (geminiKey) {
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
      const body = await resp.json();
      rawJsonText = body?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    }

    const parsed = JSON.parse(rawJsonText);
    const byId = new Map((parsed?.items ?? []).map((x) => [x.id, x]));
    let enrichedCount = 0;
    const nextItems = digest.items.map((item) => {
      const hit = byId.get(item.id);
      if (!hit || typeof hit.zhTitle !== 'string' || typeof hit.zhSummary !== 'string') return item;
      const zhTitle = truncateClean(stripHtml(hit.zhTitle), 240);
      const zhSummary = truncateClean(stripHtml(hit.zhSummary), 400);
      if (zhTitle.length < 2 || zhSummary.length < 4) return item;
      enrichedCount++;
      return {
        ...item,
        originalTitle: item.title,
        title: zhTitle,
        summary: zhSummary,
        i18n: { en: { title: item.i18n?.en?.title ?? item.title, summary: item.i18n?.en?.summary ?? item.summary } },
      };
    });

    if (enrichedCount === 0) return digest;
    return { ...digest, aiSummarized: true, items: nextItems };
  } catch (err) {
    console.warn(`[SYNC WARN] LLM 摘要增强跳过，已回退一手原文摘要: ${err instanceof Error ? err.message : String(err)}`);
    return digest;
  } finally {
    clearTimeout(timer);
  }
}
