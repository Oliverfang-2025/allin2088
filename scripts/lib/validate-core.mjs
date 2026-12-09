import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { classifyUrlAccess } from './access-core.mjs';

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const ISSUE_ID_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const WATCHLIST_ID_RE = /^\d{4}-w(0[1-9]|[1-4]\d|5[0-3])$/;
const PERSON_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const TOPIC_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{1,100}$/;
const DIGEST_ID_RE = /^[a-z0-9][a-z0-9_-]{5,64}$/;
const UNFETCHED_NOTE_RE = /未获取|没抓到|无法获取|暂不可用|\bN\/A\b/i;

export const round1 = (num) => Math.round(num * 10) / 10;

export function isValidCalendarDate(value) {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isoWeeksInYear(y) {
  const dt = new Date(0);
  dt.setUTCFullYear(y, 0, 1);
  const dow = dt.getUTCDay();
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return dow === 4 || (leap && dow === 3) ? 53 : 52;
}

/** @template {z.ZodRawShape} T @param {T} shape */
const strictObj = (shape) => z.object(shape).strict();
const str = (min, max) => (max ? z.string().min(min).max(max) : z.string().min(min));
const dateStringSchema = z.string().refine(isValidCalendarDate, { message: '必须是合法日期（YYYY-MM-DD）' });
const httpUrlSchema = z.string().url('必须是合法 URL').refine(
  (v) => { try { const p = new URL(v).protocol; return p === 'https:' || p === 'http:'; } catch { return false; } },
  { message: '链接必须使用 http:// 或 https:// 协议' }
);
const platformSchema = z.enum(['X', 'GitHub', 'YouTube', 'Blog', 'Other']);
const evidenceKindSchema = z.enum(['x_post', 'github_repo', 'blog', 'video', 'other']);
const zoneSchema = str(1, 40).optional();
const nonNegInt = (msg) => z.number().int(`${msg}必须为整数`).min(0, `${msg}不能为负数`);
const scoreDecimalSchema = (min, max, label) =>
  z.number().finite(`${label} 必须是有效数字`).min(min, `${label} 不能小于 ${min}`).max(max, `${label} 不能大于 ${max}`)
    .refine((v) => !Object.is(v, -0) && Number(v.toFixed(1)) === v, { message: `${label} 最多保留 1 位小数且不得为 -0` });
const boundedDecimalSchema = (min, max, digits, label) => {
  let s = z.number().finite(`${label} 必须是有效数字`).min(min, `${label} 不能小于 ${min}`);
  if (max !== null) s = s.max(max, `${label} 不能大于 ${max}`);
  return s.refine((v) => !Object.is(v, -0) && Number(v.toFixed(digits)) === v, {
    message: `${label} 最多保留 ${digits} 位小数且不得为 -0`,
  });
};

export const topicDefSchema = strictObj({
  slug: z.string().regex(TOPIC_SLUG_RE, '主题 slug 仅允许小写字母、数字与连字符'),
  name: str(2, 60),
  nameEn: str(2, 80),
  description: str(10, 320),
  descriptionEn: str(10, 360),
  matchKeywords: z.array(str(1, 60)).min(1),
  minPeopleForIndex: z.number().int().min(1).max(20).optional(),
});

export const siteSchema = strictObj({
  siteName: str(1),
  siteEnglishName: str(1),
  domain: httpUrlSchema,
  tagline: str(5),
  taglineEn: str(5).optional(),
  curator: strictObj({
    name: str(1), xHandle: str(2), xUrl: httpUrlSchema, websiteUrl: httpUrlSchema,
    email: z.string().email('联系邮箱格式不合法'), emailIsPlaceholder: z.boolean(),
  }),
  statusBanner: strictObj({ enabled: z.boolean(), tone: z.enum(['draft', 'demo', 'info']), badge: str(1), message: str(5), messageEn: str(5).optional() }),
  seo: strictObj({
    googleSiteVerification: str(4, 160).optional(),
    bingSiteVerification: str(4, 160).optional(),
    baiduSiteVerification: str(4, 160).optional(),
    indexNowKey: z.string().regex(/^[a-zA-Z0-9-]{8,128}$/, 'indexNowKey 仅允许 8–128 位字母、数字或连字符').optional(),
  }).optional(),
  subscription: strictObj({
    apiBaseUrl: httpUrlSchema,
    turnstileSiteKey: z.string().max(120).optional(),
  }).optional(),
  topics: z.array(topicDefSchema).min(1).optional(),
  scoring: strictObj({
    maxTotal: z.literal(100), maxReproducibility: z.literal(40), maxImpact: z.literal(30),
    maxConsistency: z.literal(20), maxOliverBonus: z.literal(10),
    reproBreakdown: strictObj({ r1Copyable: z.literal(15), r2Data: z.literal(10), r3ThirdParty: z.literal(15) }),
  }),
});

export const accessTierSchema = z.enum(['cn-direct', 'global-only']);

export const evidenceSchema = strictObj({
  id: z.string().regex(/^EV-\d{2,}$/, '证据编号格式必须为 EV-01、EV-02 等'),
  title: str(2, 200), url: httpUrlSchema, cnDirectUrl: httpUrlSchema.nullable().optional(), kind: evidenceKindSchema.optional(), platform: platformSchema,
  publishedAt: dateStringSchema, publishedAtZone: zoneSchema,
  bookmarks: nonNegInt('收藏数').nullable(), stars: nonNegInt('Star 数').nullable().optional(),
  metricLabel: str(1, 30).optional(), metricsNote: str(1, 240).nullable().optional(),
  metricsCapturedAt: dateStringSchema.optional(), metricsCapturedAtZone: zoneSchema,
  reproArtifacts: z.array(str(2, 40)).optional(), summary: str(4, 400).optional(),
  communitySuccessNote: str(2, 240).nullable().optional(),
  i18n: strictObj({
    en: strictObj({
      title: str(2, 240).optional(),
      summary: str(4, 500).optional(),
      metricsNote: str(1, 300).nullable().optional(),
      communitySuccessNote: str(2, 300).nullable().optional(),
      metricLabel: str(1, 40).optional(),
      reproArtifacts: z.array(str(2, 60)).optional(),
    }).optional(),
  }).optional(),
});

export const reproductionSchema = strictObj({
  title: str(2, 220), url: httpUrlSchema, publishedAt: dateStringSchema, publishedAtZone: zoneSchema,
  bookmarks: nonNegInt('收藏数').nullable(), metricsCapturedAt: dateStringSchema.optional(), metricsCapturedAtZone: zoneSchema,
  i18n: strictObj({ en: strictObj({ title: str(2, 260).optional() }).optional() }).optional(),
});

export const promptSnippetSchema = strictObj({
  title: str(1, 160), sourceUrl: httpUrlSchema, code: str(1),
  i18n: strictObj({ en: strictObj({ title: str(1, 200).optional() }).optional() }).optional(),
});

export const oliverNoteSchema = strictObj({
  testedAt: dateStringSchema,
  testerName: str(1, 80).optional(),
  testerHandle: str(2, 80).optional(),
  testerPlatform: platformSchema.optional(),
  sourceUrl: httpUrlSchema.optional(),
  cnDirectUrl: httpUrlSchema.nullable().optional(),
  projectContext: str(4, 160),
  targetEvidenceId: z.string().regex(/^EV-\d{2,}$/).optional(), verdict: str(4, 200), notes: str(10, 1500),
  i18n: strictObj({
    en: strictObj({
      projectContext: str(4, 200).optional(),
      verdict: str(4, 240).optional(),
      notes: str(10, 2000).optional(),
    }).optional(),
  }).optional(),
});

export const personSchema = strictObj({
  id: z.string().regex(PERSON_ID_RE, 'person.id 只能包含小写字母、数字、连字符与下划线'),
  name: str(1, 60), displaySubtitle: str(2, 120).optional(), handle: str(2, 60),
  platform: platformSchema, region: str(2, 40).optional(), isDemo: z.boolean(), isBenchmark: z.boolean().optional(),
  bio: str(6, 600), focusAreas: z.array(str(1, 40)).min(1).max(6),
  topics: z.array(z.string().regex(TOPIC_SLUG_RE)).min(1).max(6).optional(),
  links: z.array(strictObj({ label: str(1, 50), platform: platformSchema, url: httpUrlSchema })).min(1, '每位实践者至少提供 1 个公开主页链接'),
  copyablePrompt: strictObj({ title: str(1, 180), url: httpUrlSchema }).nullable().optional(),
  promptSnippets: z.array(promptSnippetSchema).optional(),
  evidences: z.array(evidenceSchema).min(1, '每位实践者至少提供 1 条公开证据'),
  reproductions: z.array(reproductionSchema).optional(),
  metricsCapturedAt: dateStringSchema.optional(), metricsCapturedAtZone: zoneSchema,
  oliverNote: oliverNoteSchema.nullable().optional(),
  i18n: strictObj({
    en: strictObj({
      name: str(1, 80).optional(),
      displaySubtitle: str(2, 160).optional(),
      bio: str(6, 800).optional(),
      focusAreas: z.array(str(1, 60)).min(1).max(6).optional(),
      copyablePromptTitle: str(1, 220).optional(),
    }).optional(),
  }).optional(),
});

export const issueEntrySchema = strictObj({
  rank: z.number().int().min(1),
  personId: z.string().regex(PERSON_ID_RE),
  oneLineReason: z.string().min(8, '上榜理由至少 8 字').max(240, '上榜理由不超过 240 字'),
  oliverTested: z.boolean(),
  scores: strictObj({
    r1Copyable: scoreDecimalSchema(0, 15, 'R1 可复制得分').optional(),
    r2Data: scoreDecimalSchema(0, 10, 'R2 截图数据得分').optional(),
    r3ThirdParty: scoreDecimalSchema(0, 15, 'R3 第三方复现得分').optional(),
    reproducibility: scoreDecimalSchema(0, 40, '可复现得分'),
    impact: scoreDecimalSchema(0, 30, '受益规模得分'),
    consistency: scoreDecimalSchema(0, 20, '持续性得分'),
    oliverBonus: scoreDecimalSchema(0, 10, '精选实测加成'),
    total: scoreDecimalSchema(0, 100, '总分'),
  }),
  scoreNotes: strictObj({ benefitNote: str(1, 300).optional(), consistencyNote: str(1, 300).optional() }).optional(),
  i18n: strictObj({
    en: strictObj({
      oneLineReason: str(8, 320).optional(),
      benefitNote: str(1, 360).optional(),
      consistencyNote: str(1, 360).optional(),
    }).optional(),
  }).optional(),
});

export const RUBRIC_V1_THRESHOLDS = Object.freeze({
  version: '1.0',
  minReproducibility: 12,
  minBaseTotal: 35,
});

/**
 * Deterministic Rubric v1.0 tie-breaker comparator.
 * Returns > 0 if entry a must rank ahead of entry b, < 0 if b must rank ahead of a, 0 if identical.
 * Priority: total -> reproducibility (R) -> oliverBonus (T) -> impact (B) -> consistency (S) -> reproductions count.
 */
export function compareIssueEntries(a, b, peopleMap = null) {
  const pairs = [
    [a.scores.total, b.scores.total],
    [a.scores.reproducibility, b.scores.reproducibility],
    [a.scores.oliverBonus, b.scores.oliverBonus],
    [a.scores.impact, b.scores.impact],
    [a.scores.consistency, b.scores.consistency],
    [
      peopleMap?.get(a.personId)?.reproductions?.length ?? 0,
      peopleMap?.get(b.personId)?.reproductions?.length ?? 0,
    ],
  ];
  for (const [av, bv] of pairs) {
    if (Math.abs(av - bv) > 1e-4) return av - bv;
  }
  return 0;
}

export const issueCorrectionSchema = strictObj({
  date: dateStringSchema,
  summary: str(6, 500),
  summaryEn: str(6, 600).optional(),
  affectedPersonIds: z.array(z.string().regex(PERSON_ID_RE)).min(1).optional(),
});

export const issueSchema = strictObj({
  id: z.string().regex(ISSUE_ID_RE, '月榜期号格式必须为 YYYY-MM'),
  issueNumber: z.number().int().min(1),
  rubricVersion: z.string().regex(/^\d+\.\d+(?:\.\d+)?$/, 'rubricVersion 格式必须为 X.Y（如 1.0）').optional(),
  title: str(4, 80), status: z.enum(['draft', 'published']),
  statusNote: str(4, 240).optional(), listNote: str(4, 240).optional(), generatedAt: str(8, 40).optional(),
  publishedAt: dateStringSchema, periodStart: dateStringSchema, periodEnd: dateStringSchema,
  editorialNote: str(10, 600), limitations: z.array(str(4, 240)).optional(), isDemo: z.boolean(),
  corrections: z.array(issueCorrectionSchema).optional(),
  entries: z.array(issueEntrySchema).min(1, '每期月榜至少包含 1 条上榜记录'),
  i18n: strictObj({
    en: strictObj({
      title: str(4, 120).optional(),
      editorialNote: str(10, 700).optional(),
      statusNote: str(4, 300).optional(),
      listNote: str(4, 300).optional(),
      limitations: z.array(str(4, 300)).optional(),
    }).optional(),
  }).optional(),
});

export const watchlistCandidateSchema = strictObj({
  id: z.string().regex(PERSON_ID_RE), personId: z.string().regex(PERSON_ID_RE).optional(),
  name: str(1, 60), handle: str(2, 60), platform: platformSchema, profileUrl: httpUrlSchema,
  focusAreas: z.array(str(1, 40)).min(1).max(4), reason: str(10, 320), oliverPending: z.boolean().optional(),
  estimatedScore: strictObj({
    reproducibility: scoreDecimalSchema(0, 40, '预估可复现'), impact: scoreDecimalSchema(0, 30, '预估受益规模'),
    consistency: scoreDecimalSchema(0, 20, '预估持续性'), total: scoreDecimalSchema(0, 90, '预估基础总分'),
  }),
  recentEvidence: strictObj({
    title: str(4, 200), url: httpUrlSchema, platform: platformSchema, publishedAt: dateStringSchema,
    bookmarks: z.number().int().min(0).nullable(), stars: z.number().int().min(0).nullable().optional(), metricLabel: str(1, 30).optional(),
  }),
  i18n: strictObj({
    en: strictObj({
      name: str(1, 80).optional(),
      focusAreas: z.array(str(1, 60)).min(1).max(4).optional(),
      reason: str(10, 400).optional(),
      recentEvidenceTitle: str(4, 240).optional(),
      recentEvidenceMetricLabel: str(1, 40).optional(),
    }).optional(),
  }).optional(),
});

export const watchlistSchema = strictObj({
  id: z.string().regex(WATCHLIST_ID_RE, '周观察期号格式必须为 YYYY-wWW（如 2026-w49）')
    .refine((v) => { const [y, w] = v.split('-w').map(Number); return w >= 1 && w <= isoWeeksInYear(y); }, { message: '该年份不存在指定的 ISO 周号' }),
  weekLabel: str(4, 40), publishedAt: dateStringSchema, windowStart: dateStringSchema, windowEnd: dateStringSchema,
  editorialNote: str(10, 400), isDemo: z.boolean(),
  candidates: z.array(watchlistCandidateSchema).min(1, '每期观察名单至少包含 1 位候选人'),
  i18n: strictObj({
    en: strictObj({
      weekLabel: str(4, 60).optional(),
      editorialNote: str(10, 500).optional(),
    }).optional(),
  }).optional(),
});

export const modelEntrySchema = strictObj({
  rank: z.number().int().min(1),
  id: z.string().regex(MODEL_ID_RE, 'model.id 格式不合法'),
  name: str(1, 120),
  organization: str(1, 80),
  country: str(1, 80),
  releaseDate: dateStringSchema.nullable(),
  eciScore: boundedDecimalSchema(0, 300, 2, 'ECI 综合评分'),
  eciCiLow: boundedDecimalSchema(0, 300, 2, 'ECI 置信下界').nullable(),
  eciCiHigh: boundedDecimalSchema(0, 300, 2, 'ECI 置信上界').nullable(),
  isOpenWeights: z.boolean(),
  accessibility: str(1, 80),
  openRouterId: str(1, 120).nullable(),
  inputPricePerM: boundedDecimalSchema(0, null, 4, '输入价格').nullable(),
  outputPricePerM: boundedDecimalSchema(0, null, 4, '输出价格').nullable(),
  contextLength: nonNegInt('上下文长度').nullable(),
  sourceUrl: httpUrlSchema,
  access: accessTierSchema.optional(),
  cnDirectUrl: httpUrlSchema.nullable().optional(),
  cnDirectLabel: str(1, 40).nullable().optional(),
});

export const recentModelReleaseSchema = strictObj({
  id: z.string().regex(MODEL_ID_RE, 'recentRelease.id 格式不合法'),
  name: str(1, 120),
  organization: str(1, 80),
  isChinaLab: z.boolean(),
  releaseDate: dateStringSchema,
  openRouterId: str(1, 120),
  inputPricePerM: boundedDecimalSchema(0, null, 4, '输入价格').nullable(),
  outputPricePerM: boundedDecimalSchema(0, null, 4, '输出价格').nullable(),
  contextLength: nonNegInt('上下文长度').nullable(),
  sourceUrl: httpUrlSchema,
  access: accessTierSchema.optional(),
  cnDirectUrl: httpUrlSchema.nullable().optional(),
  cnDirectLabel: str(1, 40).nullable().optional(),
});

export const modelsLeaderboardSchema = strictObj({
  capturedAt: z.string().regex(ISO_TS_RE, 'capturedAt 必须为 UTC ISO 时间戳'),
  capturedDate: dateStringSchema,
  methodology: strictObj({
    name: str(2, 100),
    nameEn: str(2, 120),
    summary: str(10, 500),
    summaryEn: str(10, 600),
    sources: z.array(strictObj({
      name: str(1, 80),
      url: httpUrlSchema,
      license: str(1, 80),
      licenseUrl: httpUrlSchema.optional(),
    })).min(1),
  }),
  stats: strictObj({
    totalModels: nonNegInt('模型总数'),
    openWeightsCount: nonNegInt('开源模型数'),
    pricedCount: nonNegInt('含价格模型数'),
    chineseLabCount: nonNegInt('国产模型数'),
  }),
  entries: z.array(modelEntrySchema).min(1, '模型榜至少包含 1 个模型').max(100),
  recentReleases: z.array(recentModelReleaseSchema).max(20).optional(),
});

export const digestCategorySchema = z.enum(['models', 'tools', 'engineering', 'papers', 'practitioners']);

export const digestSourceSchema = strictObj({
  id: z.string().regex(TOPIC_SLUG_RE, 'source.id 仅允许小写字母、数字与连字符'),
  name: str(1, 80),
  nameEn: str(1, 80),
  url: httpUrlSchema,
  feedUrl: httpUrlSchema,
  region: z.enum(['cn', 'global']).optional(),
  access: accessTierSchema.optional(),
  fetchedCount: nonNegInt('抓取条数'),
  status: z.enum(['ok', 'error']),
});

export const digestItemSchema = strictObj({
  id: z.string().regex(DIGEST_ID_RE, 'digest item.id 格式不合法'),
  title: str(2, 260),
  originalTitle: str(2, 260).nullable(),
  summary: str(4, 600),
  category: digestCategorySchema,
  sourceId: z.string().regex(TOPIC_SLUG_RE, 'sourceId 格式不合法'),
  sourceName: str(1, 80),
  sourceNameEn: str(1, 80),
  url: httpUrlSchema,
  access: accessTierSchema.optional(),
  cnDirectUrl: httpUrlSchema.nullable().optional(),
  cnDirectLabel: str(1, 40).nullable().optional(),
  publishedAt: dateStringSchema,
  lang: z.enum(['zh', 'en']),
  region: z.enum(['cn', 'global']).optional(),
  tags: z.array(str(1, 32)).max(4),
  i18n: strictObj({
    en: strictObj({
      title: str(2, 260).optional(),
      summary: str(4, 600).optional(),
    }).optional(),
  }).optional(),
});

export const digestSchema = strictObj({
  capturedAt: z.string().regex(ISO_TS_RE, 'capturedAt 必须为 UTC ISO 时间戳'),
  capturedDate: dateStringSchema,
  aiSummarized: z.boolean(),
  sources: z.array(digestSourceSchema).min(1, '精选动态至少配置 1 个一手信源'),
  items: z.array(digestItemSchema).min(1, '精选动态至少包含 1 条记录').max(80),
});

function readJsonFile(filePath, errors) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); }
  catch (err) { errors.push(`${filePath}: JSON 解析失败 — ${err instanceof Error ? err.message : String(err)}`); return null; }
}

const collectZodErrors = (label, zodError, errors) => {
  for (const i of zodError.issues) errors.push(`${label} [${i.path.length ? i.path.join('.') : '(root)'}]: ${i.message}`);
};

function readJsonDir(dirPath, label, errors, allowEmpty = false) {
  if (!fs.existsSync(dirPath)) { if (!allowEmpty) errors.push(`${label}: 缺少目录 ${dirPath}`); return []; }
  const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0 && !allowEmpty) errors.push(`${label}: 目录 ${dirPath} 下没有任何 .json 数据文件`);
  return files.map((file) => ({ file, data: readJsonFile(path.join(dirPath, file), errors) })).filter((x) => x.data !== null);
}

export function loadRawData(dataDir) {
  const errors = [];
  const sitePath = path.join(dataDir, 'site.json');
  const site = fs.existsSync(sitePath) ? readJsonFile(sitePath, errors) : (errors.push('data/site.json: 文件不存在'), null);
  const modelsPath = path.join(dataDir, 'models.json');
  const models = fs.existsSync(modelsPath) ? readJsonFile(modelsPath, errors) : null;
  const digestPath = path.join(dataDir, 'digest.json');
  const digest = fs.existsSync(digestPath) ? readJsonFile(digestPath, errors) : null;
  return {
    site,
    peopleFiles: readJsonDir(path.join(dataDir, 'people'), 'data/people', errors),
    issueFiles: readJsonDir(path.join(dataDir, 'issues'), 'data/issues', errors),
    watchlistFiles: readJsonDir(path.join(dataDir, 'watchlist'), 'data/watchlist', errors, true),
    models,
    digest,
    errors,
  };
}

function checkIdAndRange(label, file, id, start, end, rangeField, errors) {
  const expectedId = file.replace(/\.json$/, '');
  if (id !== expectedId) errors.push(`${label} [id]: 文件名 (${expectedId}) 与内部 id (${id}) 不一致`);
  if (start && end && start > end) errors.push(`${label} [${rangeField}]: 开始日期晚于结束日期`);
}

export function validateDataset(raw) {
  const errors = [...(raw.errors ?? [])];
  let site = null;
  const topicSlugs = new Set();
  if (raw.site != null) {
    const parsed = siteSchema.safeParse(raw.site);
    if (!parsed.success) collectZodErrors('data/site.json', parsed.error, errors);
    else {
      site = parsed.data;
      for (const topic of site.topics ?? []) {
        if (topicSlugs.has(topic.slug)) {
          errors.push(`data/site.json [topics]: 存在重复主题 slug "${topic.slug}"`);
        }
        topicSlugs.add(topic.slug);
      }
    }
  }

  const peopleMap = new Map();
  for (const { file, data } of raw.peopleFiles ?? []) {
    const label = `data/people/${file}`;
    const parsed = personSchema.safeParse(data);
    if (!parsed.success) { collectZodErrors(label, parsed.error, errors); continue; }
    const p = parsed.data;
    checkIdAndRange(label, file, p.id, null, null, '', errors);
    if (p.topics) {
      for (const slug of p.topics) {
        if (!topicSlugs.has(slug)) {
          errors.push(`${label} [topics]: 引用了未在 data/site.json 中定义的主题 slug "${slug}"`);
        }
      }
    }
    const evIds = new Set();
    p.evidences.forEach((ev, idx) => {
      if (evIds.has(ev.id)) errors.push(`${label} [evidences]: 存在重复证据编号 ${ev.id}`);
      evIds.add(ev.id);
      if (ev.metricsNote && UNFETCHED_NOTE_RE.test(ev.metricsNote) && (ev.bookmarks === 0 || ev.stars === 0)) {
        errors.push(`${label} [evidences[${idx}] (${ev.id})]: metricsNote 标注指标未获取时，bookmarks/stars 必须填 null，不得用 0 冒充`);
      }
    });
    if (p.oliverNote?.targetEvidenceId && !evIds.has(p.oliverNote.targetEvidenceId)) {
      errors.push(`${label} [oliverNote.targetEvidenceId]: 引用的证据 ${p.oliverNote.targetEvidenceId} 不在该实践者 evidences 列表中`);
    }
    if (p.oliverNote?.cnDirectUrl && classifyUrlAccess(p.oliverNote.cnDirectUrl) !== 'cn-direct') {
      errors.push(`${label} [oliverNote.cnDirectUrl]: 国内直连链接 (${p.oliverNote.cnDirectUrl}) 不在允许的国内直连域名白名单内`);
    }
    peopleMap.set(p.id, p);
  }

  const issues = [];
  for (const { file, data } of raw.issueFiles ?? []) {
    const label = `data/issues/${file}`;
    const parsed = issueSchema.safeParse(data);
    if (!parsed.success) { collectZodErrors(label, parsed.error, errors); continue; }
    const iss = parsed.data;
    checkIdAndRange(label, file, iss.id, iss.periodStart, iss.periodEnd, 'periodStart..periodEnd', errors);
    if (!iss.isDemo && iss.issueNumber >= 2 && !iss.rubricVersion) {
      errors.push(`${label} [rubricVersion]: 第 ${iss.issueNumber} 期月榜必须显式声明评分标准版本号 rubricVersion（如 "${RUBRIC_V1_THRESHOLDS.version}"）`);
    }
    if (iss.corrections) {
      iss.corrections.forEach((corr, cIdx) => {
        for (const pid of corr.affectedPersonIds ?? []) {
          if (!peopleMap.has(pid)) {
            errors.push(`${label} [corrections[${cIdx}].affectedPersonIds]: 引用的实践者 "${pid}" 在 data/people/ 中不存在`);
          }
        }
      });
    }
    const seen = new Set();
    iss.entries.forEach((e, i) => {
      const px = `${label} [entries[${i}] (${e.personId})]`;
      if (e.rank !== i + 1) errors.push(`${px}: rank 必须从 1 开始严格连续递增，期望 ${i + 1}，实际 ${e.rank}`);
      if (seen.has(e.personId)) errors.push(`${px}: 同一期月榜中重复出现 personId "${e.personId}"`);
      seen.add(e.personId);
      const person = peopleMap.get(e.personId);
      if (!person) errors.push(`${px}: 引用的实践者 "${e.personId}" 在 data/people/ 中不存在`);
      const { r1Copyable, r2Data, r3ThirdParty, reproducibility, impact, consistency, oliverBonus, total } = e.scores;
      const subs = [r1Copyable, r2Data, r3ThirdParty];
      if (subs.some((v) => v !== undefined)) {
        if (subs.some((v) => v === undefined)) errors.push(`${px} [scores]: R1/R2/R3 子项要么全部填写，要么全部省略`);
        else {
          const expR = round1(r1Copyable + r2Data + r3ThirdParty);
          if (Math.abs(reproducibility - expR) > 1e-4) errors.push(`${px} [scores.reproducibility]: 可复现分 (${reproducibility}) 与 R1+R2+R3 (${r1Copyable}+${r2Data}+${r3ThirdParty}=${expR}) 不一致`);
        }
      }
      const expBase = round1(reproducibility + impact + consistency);
      const expT = round1(expBase + oliverBonus);
      if (Math.abs(total - expT) > 1e-4) errors.push(`${px} [scores.total]: 总分 (${total}) 与分项之和 (${reproducibility}+${impact}+${consistency}+${oliverBonus}=${expT}) 不一致`);
      if (!e.oliverTested && oliverBonus !== 0) errors.push(`${px} [scores.oliverBonus]: oliverTested 为 false 时，oliverBonus 必须为 0（当前为 ${oliverBonus}）`);
      if (e.oliverTested && oliverBonus < 1) errors.push(`${px} [scores.oliverBonus]: oliverTested 为 true 时，oliverBonus 必须介于 1–10（当前为 ${oliverBonus}）`);
      if (!iss.isDemo) {
        if (reproducibility < RUBRIC_V1_THRESHOLDS.minReproducibility) {
          errors.push(`${px} [scores.reproducibility]: 可复现得分 (${reproducibility}) 未达到 Rubric v1.0 硬门槛 (R >= ${RUBRIC_V1_THRESHOLDS.minReproducibility})，请移入 Watchlist`);
        }
        if (expBase < RUBRIC_V1_THRESHOLDS.minBaseTotal) {
          errors.push(`${px} [scores]: 基础总分 R+B+S (${expBase}) 未达到 Rubric v1.0 入榜硬门槛 (>= ${RUBRIC_V1_THRESHOLDS.minBaseTotal})，请移入 Watchlist`);
        }
      }
      if (!iss.isDemo && person?.isDemo) errors.push(`${px}: 非示例月榜 (${iss.id}) 不得引用示例人物 "${person.id}" (isDemo=true)`);
      if (e.oliverTested && person) {
        if (!person.oliverNote) {
          errors.push(`${px}: 标记了 oliverTested=true，但 data/people/${person.id}.json 中缺少 oliverNote 实测记录`);
        } else if (!iss.isDemo) {
          const missingProof = [];
          if (!person.oliverNote.testerName) missingProof.push('testerName');
          if (!person.oliverNote.testerHandle) missingProof.push('testerHandle');
          if (!person.oliverNote.sourceUrl) missingProof.push('sourceUrl');
          if (missingProof.length > 0) {
            errors.push(`${px}: 标记了 oliverTested=true，但 data/people/${person.id}.json 的 oliverNote 缺少精选实测必填溯源字段 (${missingProof.join(', ')})`);
          }
        }
      }
      if (i > 0) {
        const prev = iss.entries[i - 1];
        if (e.scores.total > prev.scores.total) {
          errors.push(`${px}: 第 ${e.rank} 名总分 (${e.scores.total}) 高于第 ${prev.rank} 名总分 (${prev.scores.total})，排名与总分顺序冲突`);
        } else if (Math.abs(e.scores.total - prev.scores.total) <= 1e-4 && compareIssueEntries(prev, e, peopleMap) < 0) {
          errors.push(`${px}: 与第 ${prev.rank} 名 (${prev.personId}) 同分 (${e.scores.total})，但违反 Rubric v1.0 同分排序规则 (R → T → B → S → 第三方复现条数)`);
        }
      }
    });
    issues.push(iss);
  }

  issues.sort((a, b) => a.id.localeCompare(b.id));
  const seenNum = new Set();
  issues.forEach((iss, i) => {
    if (seenNum.has(iss.issueNumber)) errors.push(`data/issues/${iss.id}.json [issueNumber]: 期号 ${iss.issueNumber} 重复`);
    seenNum.add(iss.issueNumber);
    if (i > 0 && iss.issueNumber <= issues[i - 1].issueNumber) {
      errors.push(`data/issues/${iss.id}.json [issueNumber]: 期号 (${iss.issueNumber}) 必须大于上一期 ${issues[i - 1].id} 的期号 (${issues[i - 1].issueNumber})`);
    }
  });

  if (site && issues.length > 0) {
    const latest = issues[issues.length - 1];
    if (latest.status === 'published' && !latest.isDemo && site.statusBanner.enabled && ['draft', 'demo'].includes(site.statusBanner.tone)) {
      errors.push(`data/site.json [statusBanner]: 最新月榜 (${latest.id}) 已为正式发布状态 (published)，不得继续开启 tone="${site.statusBanner.tone}" 的顶部横幅`);
    }
    if (latest.status === 'published' && !latest.isDemo) {
      for (const e of latest.entries) {
        const person = peopleMap.get(e.personId);
        if (!person) continue;
        const hasFreshEvidence = person.evidences.some(
          (ev) => ev.publishedAt >= latest.periodStart && ev.publishedAt <= latest.periodEnd
        );
        if (!hasFreshEvidence) {
          errors.push(`data/issues/${latest.id}.json [entries (${e.personId})]: 在当期 90 天窗口 (${latest.periodStart} ~ ${latest.periodEnd}) 内没有任何公开证据，请补充近期证据或移出当期主榜`);
        }
      }
    }
  }

  const watchlists = [];
  for (const { file, data } of raw.watchlistFiles ?? []) {
    const label = `data/watchlist/${file}`;
    const parsed = watchlistSchema.safeParse(data);
    if (!parsed.success) { collectZodErrors(label, parsed.error, errors); continue; }
    const wl = parsed.data;
    checkIdAndRange(label, file, wl.id, wl.windowStart, wl.windowEnd, 'windowStart..windowEnd', errors);
    const seen = new Set();
    wl.candidates.forEach((c, i) => {
      const px = `${label} [candidates[${i}] (${c.id})]`;
      if (seen.has(c.id)) errors.push(`${px}: 重复的候选人 id "${c.id}"`);
      seen.add(c.id);
      if (c.personId && !peopleMap.has(c.personId)) errors.push(`${px} [personId]: 引用的实践者 "${c.personId}" 在 data/people/ 中不存在`);
      if (!wl.isDemo && c.personId && peopleMap.get(c.personId)?.isDemo) errors.push(`${px} [personId]: 非示例周观察名单不得引用示例人物 "${c.personId}" (isDemo=true)`);
      const { reproducibility, impact, consistency, total } = c.estimatedScore;
      const expT = round1(reproducibility + impact + consistency);
      if (Math.abs(total - expT) > 1e-4) errors.push(`${px} [estimatedScore.total]: 预估总分 (${total}) 与分项之和 (${expT}) 不一致`);
    });
    watchlists.push(wl);
  }
  watchlists.sort((a, b) => a.id.localeCompare(b.id));

  let models = null;
  if (raw.models != null) {
    const parsed = modelsLeaderboardSchema.safeParse(raw.models);
    if (!parsed.success) collectZodErrors('data/models.json', parsed.error, errors);
    else {
      models = parsed.data;
      const seenModelIds = new Set();
      models.entries.forEach((m, i) => {
        const px = `data/models.json [entries[${i}] (${m.id})]`;
        if (m.rank !== i + 1) errors.push(`${px}: rank 必须从 1 开始严格连续递增，期望 ${i + 1}，实际 ${m.rank}`);
        if (seenModelIds.has(m.id)) errors.push(`${px}: 存在重复的模型 id "${m.id}"`);
        seenModelIds.add(m.id);
        if (i > 0 && m.eciScore > models.entries[i - 1].eciScore) {
          errors.push(`${px}: 第 ${m.rank} 名 ECI 分数 (${m.eciScore}) 高于前一名 (${models.entries[i - 1].eciScore})，排名顺序冲突`);
        }
        if (m.eciCiLow !== null && m.eciCiHigh !== null && m.eciCiLow > m.eciCiHigh) {
          errors.push(`${px}: eciCiLow (${m.eciCiLow}) 不得大于 eciCiHigh (${m.eciCiHigh})`);
        }
        if (m.cnDirectUrl && classifyUrlAccess(m.cnDirectUrl) !== 'cn-direct') {
          errors.push(`${px} [cnDirectUrl]: 国内直连链接 (${m.cnDirectUrl}) 不在允许的国内直连域名白名单内`);
        }
        if (m.access === 'cn-direct' && classifyUrlAccess(m.sourceUrl) !== 'cn-direct' && !m.cnDirectUrl) {
          errors.push(`${px} [access]: 标记为 cn-direct 但 sourceUrl 与 cnDirectUrl 均非国内直连链接`);
        }
      });
      const expectedOpen = models.entries.filter((e) => e.isOpenWeights).length;
      const expectedPriced = models.entries.filter((e) => e.inputPricePerM !== null && e.outputPricePerM !== null).length;
      const expectedChinese = models.entries.filter((e) => e.country === 'China').length;
      if (models.stats.totalModels !== models.entries.length) {
        errors.push(`data/models.json [stats.totalModels]: 统计值 (${models.stats.totalModels}) 与 entries 数量 (${models.entries.length}) 不一致`);
      }
      if (models.stats.openWeightsCount !== expectedOpen) {
        errors.push(`data/models.json [stats.openWeightsCount]: 统计值 (${models.stats.openWeightsCount}) 与实际开源模型数 (${expectedOpen}) 不一致`);
      }
      if (models.stats.pricedCount !== expectedPriced) {
        errors.push(`data/models.json [stats.pricedCount]: 统计值 (${models.stats.pricedCount}) 与实际含价格模型数 (${expectedPriced}) 不一致`);
      }
      if (models.stats.chineseLabCount !== expectedChinese) {
        errors.push(`data/models.json [stats.chineseLabCount]: 统计值 (${models.stats.chineseLabCount}) 与实际国产模型数 (${expectedChinese}) 不一致`);
      }
      if (models.recentReleases) {
        const seenRecentIds = new Set();
        const seenRecentOrIds = new Set();
        models.recentReleases.forEach((rel, i) => {
          const px = `data/models.json [recentReleases[${i}] (${rel.id})]`;
          if (seenRecentIds.has(rel.id)) errors.push(`${px}: 存在重复的新模型 id "${rel.id}"`);
          seenRecentIds.add(rel.id);
          if (seenRecentOrIds.has(rel.openRouterId)) errors.push(`${px}: 存在重复的 openRouterId "${rel.openRouterId}"`);
          seenRecentOrIds.add(rel.openRouterId);
          if (i > 0 && rel.releaseDate > models.recentReleases[i - 1].releaseDate) {
            errors.push(`${px}: 上线日期 (${rel.releaseDate}) 晚于上一条 (${models.recentReleases[i - 1].releaseDate})，必须按日期倒序排列`);
          }
          if (rel.cnDirectUrl && classifyUrlAccess(rel.cnDirectUrl) !== 'cn-direct') {
            errors.push(`${px} [cnDirectUrl]: 国内直连链接 (${rel.cnDirectUrl}) 不在允许的国内直连域名白名单内`);
          }
          if (rel.access === 'cn-direct' && classifyUrlAccess(rel.sourceUrl) !== 'cn-direct' && !rel.cnDirectUrl) {
            errors.push(`${px} [access]: 标记为 cn-direct 但 sourceUrl 与 cnDirectUrl 均非国内直连链接`);
          }
        });
      }
    }
  }

  let digest = null;
  if (raw.digest != null) {
    const parsed = digestSchema.safeParse(raw.digest);
    if (!parsed.success) collectZodErrors('data/digest.json', parsed.error, errors);
    else {
      digest = parsed.data;
      const sourceIds = new Set();
      digest.sources.forEach((src, i) => {
        if (sourceIds.has(src.id)) errors.push(`data/digest.json [sources[${i}]]: 存在重复信源 id "${src.id}"`);
        sourceIds.add(src.id);
      });
      const seenItemIds = new Set();
      const seenUrls = new Set();
      digest.items.forEach((item, i) => {
        const px = `data/digest.json [items[${i}] (${item.id})]`;
        if (seenItemIds.has(item.id)) errors.push(`${px}: 存在重复条目 id "${item.id}"`);
        seenItemIds.add(item.id);
        if (seenUrls.has(item.url)) errors.push(`${px}: 存在重复原文链接 "${item.url}"`);
        seenUrls.add(item.url);
        if (!sourceIds.has(item.sourceId)) errors.push(`${px} [sourceId]: 引用的信源 "${item.sourceId}" 未在 sources 中定义`);
        if (i > 0 && item.publishedAt > digest.items[i - 1].publishedAt) {
          errors.push(`${px} [publishedAt]: 发布日期 (${item.publishedAt}) 晚于上一条 (${digest.items[i - 1].publishedAt})，必须按日期倒序排列`);
        }
        if (item.cnDirectUrl && classifyUrlAccess(item.cnDirectUrl) !== 'cn-direct') {
          errors.push(`${px} [cnDirectUrl]: 国内直连链接 (${item.cnDirectUrl}) 不在允许的国内直连域名白名单内`);
        }
        if (item.access === 'cn-direct' && classifyUrlAccess(item.url) !== 'cn-direct' && !item.cnDirectUrl) {
          errors.push(`${px} [access]: 标记为 cn-direct 但 url 与 cnDirectUrl 均非国内直连链接`);
        }
      });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    data: errors.length === 0 ? { site, people: Array.from(peopleMap.values()), peopleMap, issues, watchlists, models, digest } : null,
  };
}

export function hasCompletePersonEn(person) {
  if (!person?.i18n?.en?.bio || !person.i18n.en.focusAreas?.length) return false;
  if (person.copyablePrompt && !person.i18n.en.copyablePromptTitle) return false;
  for (const ev of person.evidences ?? []) {
    if (!ev.i18n?.en?.title) return false;
  }
  for (const rep of person.reproductions ?? []) {
    if (!rep.i18n?.en?.title) return false;
  }
  for (const snip of person.promptSnippets ?? []) {
    if (!snip.i18n?.en?.title) return false;
  }
  if (person.oliverNote) {
    const enNote = person.oliverNote.i18n?.en;
    if (!enNote?.projectContext || !enNote?.verdict || !enNote?.notes) return false;
  }
  return true;
}

export function hasCompleteIssueEn(issue) {
  if (!issue?.i18n?.en?.title || !issue.i18n.en.editorialNote) return false;
  for (const entry of issue.entries ?? []) {
    if (!entry.i18n?.en?.oneLineReason) return false;
  }
  for (const corr of issue.corrections ?? []) {
    if (!corr.summaryEn) return false;
  }
  return true;
}

export function hasCompleteWatchlistEn(wl) {
  if (!wl?.i18n?.en?.weekLabel || !wl.i18n.en.editorialNote) return false;
  for (const c of wl.candidates ?? []) {
    if (!c.i18n?.en?.reason || !c.i18n.en.recentEvidenceTitle) return false;
  }
  return true;
}

export function hasCompleteDigestItemEn(item) {
  if (!item) return false;
  return item.lang === 'en' || Boolean(item.i18n?.en?.title && item.i18n?.en?.summary);
}

export function resolvePersonTopicSlugs(person, topics = []) {
  if (!topics || topics.length === 0) return [];
  if (person.topics?.length) {
    const valid = new Set(topics.map((t) => t.slug));
    return person.topics.filter((s) => valid.has(s));
  }
  const haystack = [...(person.focusAreas ?? []), person.displaySubtitle ?? '', person.bio ?? ''].join(' ').toLowerCase();
  return topics
    .filter((topic) => topic.matchKeywords.some((kw) => haystack.includes(kw.toLowerCase())))
    .map((topic) => topic.slug);
}

export const validateAllData = (dataDir) => validateDataset(loadRawData(dataDir));
