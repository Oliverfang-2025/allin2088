import crypto from 'node:crypto';
import { isValidCalendarDate } from './validate-core.mjs';
import { classifyUrlAccess, resolveChinaModelDirectLink, resolveCnHfModelMirror } from './access-core.mjs';

export const EPOCH_ECI_CSV_URL = 'https://epoch.ai/data/eci_scores.csv';
export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export const CHINA_HF_LABS = [
  { author: 'Qwen', orgZh: '通义千问 Qwen', orgEn: 'Qwen (Alibaba)' },
  { author: 'deepseek-ai', orgZh: 'DeepSeek 深度求索', orgEn: 'DeepSeek' },
  { author: 'moonshotai', orgZh: '月之暗面 Kimi', orgEn: 'Moonshot AI (Kimi)' },
  { author: 'zai-org', orgZh: '智谱 GLM', orgEn: 'Z.ai (Zhipu GLM)' },
  { author: 'MiniMaxAI', orgZh: 'MiniMax', orgEn: 'MiniMax' },
  { author: 'inclusionAI', orgZh: '蚂蚁百灵 InclusionAI', orgEn: 'InclusionAI (Ant)' },
  { author: 'ByteDance-Seed', orgZh: '字节豆包 Seed', orgEn: 'ByteDance Seed' },
  { author: 'tencent', orgZh: '腾讯混元 / 元宝', orgEn: 'Tencent AI' },
];

export const PRIMARY_DIGEST_SOURCES = [
  {
    id: 'cn-hf-models',
    name: '国产大模型官方开源发布',
    nameEn: 'China AI Labs Open-Weights Releases',
    url: 'https://huggingface.co/models',
    feedUrl: 'https://huggingface.co/api/models',
    kind: 'hf-cn-models',
    defaultCategory: 'models',
    lang: 'zh',
    region: 'cn',
    weight: 10,
    aiFilter: false,
    antiPromo: false,
  },
  {
    id: 'qbitai',
    name: '量子位',
    nameEn: 'QbitAI',
    url: 'https://www.qbitai.com/',
    feedUrl: 'https://www.qbitai.com/feed',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'zh',
    region: 'cn',
    weight: 9,
    aiFilter: true,
    antiPromo: true,
  },
  {
    id: 'infoq-cn',
    name: 'InfoQ 中文',
    nameEn: 'InfoQ China',
    url: 'https://www.infoq.cn/',
    feedUrl: 'https://www.infoq.cn/feed',
    kind: 'rss',
    defaultCategory: 'engineering',
    lang: 'zh',
    region: 'cn',
    weight: 9,
    aiFilter: true,
    antiPromo: true,
  },
  {
    id: 'oschina',
    name: '开源中国 OSChina',
    nameEn: 'OSChina',
    url: 'https://www.oschina.net/',
    feedUrl: 'https://www.oschina.net/news/rss',
    kind: 'rss',
    defaultCategory: 'tools',
    lang: 'zh',
    region: 'cn',
    weight: 8,
    aiFilter: true,
    antiPromo: true,
  },
  {
    id: 'ruanyifeng',
    name: '阮一峰科技爱好者周刊',
    nameEn: 'Ruan Yifeng Tech Weekly',
    url: 'https://www.ruanyifeng.com/blog/',
    feedUrl: 'https://www.ruanyifeng.com/blog/atom.xml',
    kind: 'rss',
    defaultCategory: 'practitioners',
    lang: 'zh',
    region: 'cn',
    weight: 9,
    aiFilter: true,
    antiPromo: false,
  },
  {
    id: 'openai',
    name: 'OpenAI 官方新闻',
    nameEn: 'OpenAI News',
    url: 'https://openai.com/news/',
    feedUrl: 'https://openai.com/news/rss.xml',
    kind: 'rss',
    defaultCategory: 'models',
    lang: 'en',
    region: 'global',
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
    region: 'global',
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
    region: 'global',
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
    region: 'cn',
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
    region: 'global',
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
    region: 'global',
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
    region: 'global',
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
    region: 'global',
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
    region: 'global',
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
    region: 'global',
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
    region: 'global',
    weight: 8,
    aiFilter: true,
  },
];

const AI_TOPIC_RE =
  /(\b(ai|llm|llms|agent|agents|agentic|model|models|gpt|claude|sonnet|opus|gemini|deepseek|qwen|kimi|minimax|glm|llama|mcp|prompt|prompts|eval|evals|inference|token|tokens|rag|copilot|codex|vibe coding|benchmark|benchmarks|reasoning|transformer|diffusion|multimodal|ai sdk|embedding|vector db|vector database|vector search|gpu|neural|machine learning|sota)\b|人工智能|大模型|智能体|基模|算力|多模态|文生图|文生视频|提示词|开源模型|端侧|推理模型|通义千问|千问|豆包|混元|智谱|文心|百灵|讯飞|星火|月之暗面|深度求索|火山引擎|昇腾|向量数据库)/i;

const PROMO_NOISE_RE =
  /(倒计时\d*天|线下沙龙|大会将于|活动预告|购票|免费领票|早鸟票|年度好物|销量超\d+万|会面，深耕.*新能源|直播预约)/i;

const QUANT_DERIVATIVE_RE = /(?:[-_](?:fp8|fp4|gguf|awq|gptq|bf16|int4|int8|exl2|mlx|nvfp4|w4a16|w8a8))$/i;

const VARIANT_SUFFIX_RE = /:(?:free|batch|extended|thinking|beta|nitro|floor|tee|online|exacto)$/i;

const RADAR_LABS = {
  qwen: { org: 'Alibaba (Qwen)', china: true },
  deepseek: { org: 'DeepSeek', china: true },
  moonshotai: { org: 'Moonshot AI', china: true },
  'z-ai': { org: 'Z.ai (Zhipu)', china: true },
  minimax: { org: 'MiniMax', china: true },
  bytedance: { org: 'ByteDance Seed', china: true },
  tencent: { org: 'Tencent', china: true },
  baidu: { org: 'Baidu', china: true },
  alibaba: { org: 'Alibaba', china: true },
  anthropic: { org: 'Anthropic', china: false },
  openai: { org: 'OpenAI', china: false },
  google: { org: 'Google DeepMind', china: false },
  meta: { org: 'Meta AI', china: false },
  'meta-llama': { org: 'Meta AI', china: false },
  'x-ai': { org: 'xAI', china: false },
  mistralai: { org: 'Mistral AI', china: false },
  amazon: { org: 'Amazon', china: false },
};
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

    const directLink = resolveChinaModelDirectLink({
      organization: item.organization,
      openRouterId,
      isOpenWeights: item.isOpenWeights,
    });
    const sourceUrl = openRouterId ? `https://openrouter.ai/${openRouterId}` : 'https://epoch.ai/benchmarks/eci';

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
      sourceUrl,
      access: directLink ? 'cn-direct' : classifyUrlAccess(sourceUrl),
      cnDirectUrl: directLink?.url ?? null,
      cnDirectLabel: directLink?.labelZh ?? null,
    };
  });

  const stats = {
    totalModels: entries.length,
    openWeightsCount: entries.filter((e) => e.isOpenWeights).length,
    pricedCount: entries.filter((e) => e.inputPricePerM !== null && e.outputPricePerM !== null).length,
    chineseLabCount: entries.filter((e) => e.country === 'China').length,
  };

  // Build Recently Launched Models Radar (last 45 days on OpenRouter, not yet in ECI Top N)
  const rankedOrIds = new Set(entries.map((e) => e.openRouterId).filter(Boolean));
  const rankedNormNames = new Set(entries.map((e) => normalizeModelKey(e.name)));
  const nowSec = Math.floor(new Date(capturedAt).getTime() / 1000);
  const cutoffSec = nowSec - 45 * 86400;
  const recentUsedIds = new Set();
  const recentRaw = [];

  for (const m of orList) {
    if (!m || typeof m.id !== 'string' || VARIANT_SUFFIX_RE.test(m.id)) continue;
    const createdSec = Number(m.created);
    if (!Number.isFinite(createdSec) || createdSec < cutoffSec || createdSec > nowSec + 86400) continue;
    const [prefix, slugRaw] = m.id.split('/');
    const lab = RADAR_LABS[prefix?.toLowerCase()];
    if (!lab || !slugRaw) continue;
    if (rankedOrIds.has(m.id)) continue;

    const cleanName = String(m.name || slugRaw).replace(/^[^:]+:\s*/, '').trim().slice(0, 120);
    if (!cleanName || rankedNormNames.has(normalizeModelKey(cleanName))) continue;
    if (/\bpro\b/i.test(cleanName) && rankedNormNames.has(normalizeModelKey(cleanName.replace(/\bpro\b/gi, '')))) continue;

    const releaseDate = new Date(createdSec * 1000).toISOString().slice(0, 10);
    if (!isValidCalendarDate(releaseDate)) continue;

    const rawIn = Number(m.pricing?.prompt);
    const rawOut = Number(m.pricing?.completion);
    const inputPricePerM = Number.isFinite(rawIn) && rawIn >= 0 ? roundTo(rawIn * 1e6, 4) : null;
    const outputPricePerM = Number.isFinite(rawOut) && rawOut >= 0 ? roundTo(rawOut * 1e6, 4) : null;
    const rawCtx = Number(m.context_length);
    const contextLength = Number.isInteger(rawCtx) && rawCtx > 0 ? rawCtx : null;

    let rid = slugifyModelId(m.id.replace('/', '-'));
    if (recentUsedIds.has(rid)) continue;
    recentUsedIds.add(rid);

    const directLink = resolveChinaModelDirectLink({
      organization: lab.org,
      openRouterId: m.id,
      isOpenWeights: false,
    });
    const sourceUrl = `https://openrouter.ai/${m.id}`;

    recentRaw.push({
      id: rid,
      name: cleanName,
      organization: lab.org,
      isChinaLab: lab.china,
      releaseDate,
      openRouterId: m.id.slice(0, 120),
      inputPricePerM,
      outputPricePerM,
      contextLength,
      sourceUrl,
      access: directLink ? 'cn-direct' : classifyUrlAccess(sourceUrl),
      cnDirectUrl: directLink?.url ?? null,
      cnDirectLabel: directLink?.labelZh ?? null,
    });
  }

  const recentReleases = recentRaw
    .sort((a, b) => {
      const d = b.releaseDate.localeCompare(a.releaseDate);
      if (d !== 0) return d;
      if (a.isChinaLab !== b.isChinaLab) return a.isChinaLab ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 12);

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
    ...(recentReleases.length > 0 ? { recentReleases } : {}),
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
  const text = stripHtml(raw).replace(/^点击查看原文[>》\s]*$/i, '').trim();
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

    const fallback =
      sourceMeta.lang === 'zh'
        ? `${sourceMeta.name} 发布的 AI 动态，点击直达一手原文阅读完整内容。`
        : `Official update published by ${sourceMeta.nameEn}. Open the primary source link to read the full technical details.`;
    const summary = sanitizeExcerpt(summaryRaw, fallback, 280);
    out.push({ title, url, publishedAt, summary });
  }
  return out;
}

export function parseCnHfModels(orgPayloads, sourceMeta, nowIso = new Date().toISOString()) {
  const capturedDate = normalizeIsoTimestamp(nowIso).slice(0, 10);
  const cutoffDate = addDaysYmd(capturedDate, -90);
  const out = [];

  for (const { lab, models } of orgPayloads) {
    if (!Array.isArray(models)) continue;
    const picked = [];
    for (const m of models) {
      const repoId = typeof m?.id === 'string' ? m.id.trim() : '';
      if (!repoId || !repoId.includes('/')) continue;
      const modelShort = repoId.split('/').slice(1).join('/');
      if (QUANT_DERIVATIVE_RE.test(modelShort)) continue;
      const publishedAt = parseDateToYmd(m.createdAt ?? m.lastModified);
      if (!publishedAt || publishedAt < cutoffDate) continue;

      const likes = Number.isFinite(Number(m.likes)) ? Number(m.likes) : 0;
      const pipeline = typeof m.pipeline_tag === 'string' && m.pipeline_tag ? m.pipeline_tag : 'open-weights';
      const url = canonicalizeUrl(`https://huggingface.co/${repoId}`);
      if (!url) continue;

      const titleZh = `${lab.orgZh} 开源发布 ${modelShort}`;
      const summaryZh = `${lab.orgZh} 在 Hugging Face 官方仓库开源发布 ${repoId}（任务类型：${pipeline}${likes > 0 ? `，社区 Likes ${likes}` : ''}），点击直达模型权重与技术卡片。`;
      const titleEn = `${lab.orgEn} open-weights release: ${modelShort}`;
      const summaryEn = `Official Hugging Face open-weights release ${repoId} by ${lab.orgEn} (${pipeline}${likes > 0 ? `, ${likes} community likes` : ''}). Open the model card for weights and specs.`;

      const cnDirectUrl = resolveCnHfModelMirror(lab.author);

      picked.push({
        title: titleZh,
        originalTitle: titleEn,
        url,
        cnDirectUrl,
        cnDirectLabel: cnDirectUrl ? '魔搭社区' : null,
        publishedAt,
        summary: summaryZh,
        likes,
        i18n: { en: { title: titleEn, summary: summaryEn } },
      });
    }
    picked.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.likes - a.likes);
    for (const item of picked.slice(0, 2)) {
      const { likes: _l, ...clean } = item;
      out.push(clean);
    }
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

  if (sourceMeta.id === 'simonw' || sourceMeta.id === 'ruanyifeng') {
    category = 'practitioners';
  } else if (sourceMeta.id === 'cn-hf-models') {
    category = 'models';
  } else if (sourceMeta.id === 'hf-papers' || /(\b(arxiv|paper|preprint|technical report|benchmark)\b|论文|基准评测)/i.test(text)) {
    category = 'papers';
  } else if (/(\b(security|vulnerability|patching|post-quantum|cryptography|sandbox|guardrail|safety|eval|evaluation)\b|安全|抗量子|漏洞|评估|评测|架构|算力|推理加速|服务器)/i.test(text)) {
    category = 'engineering';
  } else if (/(\b(release|introducing|announcing|model|weights|gemma|gemini|gpt|claude|qwen|deepseek|llama|kimi|minimax|sota)\b|发布|基模|模型|千问|混元|豆包|百灵|智谱|文心|讯飞)/i.test(text)) {
    category = sourceMeta.defaultCategory === 'tools' ? 'tools' : 'models';
  } else if (/(\b(sdk|cli|agent|copilot|workflow|mcp|plugin|editor|ide|api)\b|智能体|开源版|构建平台|工作流|插件)/i.test(text)) {
    category = 'tools';
  }

  const tagRules = [
    ['Coding Agents', /(\b(coding agent|copilot|codex|claude code|agentic|agent)\b|智能体|编程)/i],
    ['Open Weights', /(\b(open[- ]weights?|open[- ]source|huggingface|qwen|deepseek|gemma|llama)\b|开源|千问|百灵)/i],
    ['Security', /(\b(security|vulnerability|patching|cryptography|guardrail|safety)\b|安全|抗量子|漏洞)/i],
    ['Evals', /(\b(eval|evals|evaluation|benchmark|ablation)\b|评测|评估|基准)/i],
    ['CLI & SDK', /(\b(cli|sdk|workflow|api|mcp|datasette)\b|工作流|平台)/i],
    ['Research', /(\b(paper|research|science|cancer|reasoning|architecture)\b|论文|研究|决策模型)/i],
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
  { maxItems = 44, maxPerSource = 5 } = {}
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
    const region = meta.region === 'cn' ? 'cn' : 'global';

    for (const raw of rawItems) {
      const url = canonicalizeUrl(raw.url);
      const publishedAt = parseDateToYmd(raw.publishedAt);
      const title = truncateClean(stripHtml(raw.title), 240);
      if (!url || !publishedAt || publishedAt > maxAllowedDate || title.length < 2) continue;

      const fallback =
        meta.lang === 'zh'
          ? `${meta.name} 发布的 AI 动态，点击直达一手原文阅读完整内容。`
          : `Official technical update from ${meta.nameEn}. Read the full primary post at the source link.`;
      const summary = sanitizeExcerpt(raw.summary, fallback, 280);
      const combined = `${title} ${summary}`;
      if (meta.antiPromo && PROMO_NOISE_RE.test(combined)) continue;
      if (meta.aiFilter && !AI_TOPIC_RE.test(combined)) continue;

      const { category, tags } = classifyDigestItem(title, summary, meta);
      const id = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);
      const i18nBlock = raw.i18n?.en?.title
        ? {
            en: {
              title: truncateClean(stripHtml(raw.i18n.en.title), 240),
              summary: truncateClean(stripHtml(raw.i18n.en.summary || raw.i18n.en.title), 280),
            },
          }
        : meta.lang === 'en'
          ? { en: { title, summary } }
          : undefined;

      const rawCnUrl = raw.cnDirectUrl ? canonicalizeUrl(raw.cnDirectUrl) : null;
      const cnDirectUrl = rawCnUrl && classifyUrlAccess(rawCnUrl) === 'cn-direct' ? rawCnUrl : null;
      const cnDirectLabel = cnDirectUrl && raw.cnDirectLabel ? String(raw.cnDirectLabel).slice(0, 40) : null;
      const access = cnDirectUrl ? 'cn-direct' : classifyUrlAccess(url);

      acceptedForSource.push({
        id,
        title,
        originalTitle: raw.originalTitle ? truncateClean(stripHtml(raw.originalTitle), 240) : null,
        summary,
        category,
        sourceId: meta.id,
        sourceName: meta.name,
        sourceNameEn: meta.nameEn,
        url,
        access,
        cnDirectUrl,
        cnDirectLabel,
        publishedAt,
        lang: meta.lang || 'en',
        region,
        tags,
        weight: meta.weight ?? 5,
        ...(i18nBlock ? { i18n: i18nBlock } : {}),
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
      region,
      access: meta.id === 'cn-hf-models' ? 'cn-direct' : classifyUrlAccess(meta.url),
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
