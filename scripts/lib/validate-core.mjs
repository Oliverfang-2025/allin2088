import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISSUE_ID_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const WATCHLIST_ID_RE = /^\d{4}-w(0[1-9]|[1-4]\d|5[0-3])$/;
const PERSON_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const TOPIC_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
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
  }).optional(),
  topics: z.array(topicDefSchema).min(1).optional(),
  scoring: strictObj({
    maxTotal: z.literal(100), maxReproducibility: z.literal(40), maxImpact: z.literal(30),
    maxConsistency: z.literal(20), maxOliverBonus: z.literal(10),
    reproBreakdown: strictObj({ r1Copyable: z.literal(15), r2Data: z.literal(10), r3ThirdParty: z.literal(15) }),
  }),
});

export const evidenceSchema = strictObj({
  id: z.string().regex(/^EV-\d{2,}$/, '证据编号格式必须为 EV-01、EV-02 等'),
  title: str(2, 200), url: httpUrlSchema, kind: evidenceKindSchema.optional(), platform: platformSchema,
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
  testedAt: dateStringSchema, projectContext: str(4, 160),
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
    oliverBonus: scoreDecimalSchema(0, 10, 'Oliver 实测加成'),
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

export const issueSchema = strictObj({
  id: z.string().regex(ISSUE_ID_RE, '月榜期号格式必须为 YYYY-MM'),
  issueNumber: z.number().int().min(1), title: str(4, 80), status: z.enum(['draft', 'published']),
  statusNote: str(4, 240).optional(), listNote: str(4, 240).optional(), generatedAt: str(8, 40).optional(),
  publishedAt: dateStringSchema, periodStart: dateStringSchema, periodEnd: dateStringSchema,
  editorialNote: str(10, 600), limitations: z.array(str(4, 240)).optional(), isDemo: z.boolean(),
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
  return {
    site,
    peopleFiles: readJsonDir(path.join(dataDir, 'people'), 'data/people', errors),
    issueFiles: readJsonDir(path.join(dataDir, 'issues'), 'data/issues', errors),
    watchlistFiles: readJsonDir(path.join(dataDir, 'watchlist'), 'data/watchlist', errors, true),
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
    peopleMap.set(p.id, p);
  }

  const issues = [];
  for (const { file, data } of raw.issueFiles ?? []) {
    const label = `data/issues/${file}`;
    const parsed = issueSchema.safeParse(data);
    if (!parsed.success) { collectZodErrors(label, parsed.error, errors); continue; }
    const iss = parsed.data;
    checkIdAndRange(label, file, iss.id, iss.periodStart, iss.periodEnd, 'periodStart..periodEnd', errors);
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
      const expT = round1(reproducibility + impact + consistency + oliverBonus);
      if (Math.abs(total - expT) > 1e-4) errors.push(`${px} [scores.total]: 总分 (${total}) 与分项之和 (${reproducibility}+${impact}+${consistency}+${oliverBonus}=${expT}) 不一致`);
      if (!e.oliverTested && oliverBonus !== 0) errors.push(`${px} [scores.oliverBonus]: oliverTested 为 false 时，oliverBonus 必须为 0（当前为 ${oliverBonus}）`);
      if (e.oliverTested && oliverBonus < 1) errors.push(`${px} [scores.oliverBonus]: oliverTested 为 true 时，oliverBonus 必须介于 1–10（当前为 ${oliverBonus}）`);
      if (!iss.isDemo && person?.isDemo) errors.push(`${px}: 非示例月榜 (${iss.id}) 不得引用示例人物 "${person.id}" (isDemo=true)`);
      if (e.oliverTested && person && !person.oliverNote) errors.push(`${px}: 标记了 oliverTested=true，但 data/people/${person.id}.json 中缺少 oliverNote 实测记录`);
      if (i > 0 && e.scores.total > iss.entries[i - 1].scores.total) errors.push(`${px}: 第 ${e.rank} 名总分 (${e.scores.total}) 高于第 ${iss.entries[i - 1].rank} 名总分 (${iss.entries[i - 1].scores.total})，排名与总分顺序冲突`);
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

  return {
    ok: errors.length === 0,
    errors,
    data: errors.length === 0 ? { site, people: Array.from(peopleMap.values()), peopleMap, issues, watchlists } : null,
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
  return true;
}

export function hasCompleteWatchlistEn(wl) {
  if (!wl?.i18n?.en?.weekLabel || !wl.i18n.en.editorialNote) return false;
  for (const c of wl.candidates ?? []) {
    if (!c.i18n?.en?.reason || !c.i18n.en.recentEvidenceTitle) return false;
  }
  return true;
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
