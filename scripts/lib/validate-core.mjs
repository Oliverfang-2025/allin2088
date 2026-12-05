import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISSUE_ID_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const WATCHLIST_ID_RE = /^\d{4}-w(0[1-9]|[1-4]\d|5[0-3])$/;
const PERSON_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;

export function round1(num) {
  return Math.round(num * 10) / 10;
}

function isValidCalendarDate(value) {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const dateStringSchema = z
  .string()
  .refine(isValidCalendarDate, { message: '必须是合法日期（YYYY-MM-DD）' });

const httpUrlSchema = z.string().url('必须是合法 URL').refine(
  (value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  },
  { message: '链接必须使用 http:// 或 https:// 协议' }
);

const platformSchema = z.enum(['X', 'GitHub', 'YouTube', 'Blog', 'Other']);
const evidenceKindSchema = z.enum(['x_post', 'github_repo', 'blog', 'video', 'other']);

const scoreDecimalSchema = (min, max, label) =>
  z
    .number()
    .finite(`${label} 必须是有效数字`)
    .min(min, `${label} 不能小于 ${min}`)
    .max(max, `${label} 不能大于 ${max}`)
    .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6, {
      message: `${label} 最多保留 1 位小数`,
    });

export const siteSchema = z
  .object({
    siteName: z.string().min(1),
    siteEnglishName: z.string().min(1),
    domain: httpUrlSchema,
    tagline: z.string().min(5),
    curator: z
      .object({
        name: z.string().min(1),
        xHandle: z.string().min(2),
        xUrl: httpUrlSchema,
        websiteUrl: httpUrlSchema,
        email: z.string().email('联系邮箱格式不合法'),
        emailIsPlaceholder: z.boolean(),
      })
      .strict(),
    statusBanner: z
      .object({
        enabled: z.boolean(),
        tone: z.enum(['draft', 'demo', 'info']),
        badge: z.string().min(1),
        message: z.string().min(5),
      })
      .strict(),
    scoring: z
      .object({
        maxTotal: z.literal(100),
        maxReproducibility: z.literal(40),
        maxImpact: z.literal(30),
        maxConsistency: z.literal(20),
        maxOliverBonus: z.literal(10),
        reproBreakdown: z
          .object({
            r1Copyable: z.literal(15),
            r2Data: z.literal(10),
            r3ThirdParty: z.literal(15),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();

export const evidenceSchema = z
  .object({
    id: z.string().regex(/^EV-\d{2,}$/, '证据编号格式必须为 EV-01、EV-02 等'),
    title: z.string().min(2).max(200),
    url: httpUrlSchema,
    kind: evidenceKindSchema.optional(),
    platform: platformSchema,
    publishedAt: dateStringSchema,
    publishedAtZone: z.string().min(1).max(40).optional(),
    bookmarks: z.number().int('收藏数必须为整数').min(0, '收藏数不能为负数').nullable(),
    stars: z.number().int('Star 数必须为整数').min(0, 'Star 数不能为负数').nullable().optional(),
    metricLabel: z.string().min(1).max(30).optional(),
    metricsNote: z.string().min(1).max(240).nullable().optional(),
    metricsCapturedAt: dateStringSchema.optional(),
    metricsCapturedAtZone: z.string().min(1).max(40).optional(),
    reproArtifacts: z.array(z.string().min(2).max(40)).optional(),
    summary: z.string().min(4).max(400).optional(),
    communitySuccessNote: z.string().min(2).max(240).nullable().optional(),
  })
  .strict();

export const reproductionSchema = z
  .object({
    title: z.string().min(2).max(220),
    url: httpUrlSchema,
    publishedAt: dateStringSchema,
    publishedAtZone: z.string().min(1).max(40).optional(),
    bookmarks: z.number().int('收藏数必须为整数').min(0, '收藏数不能为负数').nullable(),
    metricsCapturedAt: dateStringSchema.optional(),
    metricsCapturedAtZone: z.string().min(1).max(40).optional(),
  })
  .strict();

export const promptSnippetSchema = z
  .object({
    title: z.string().min(1).max(160),
    sourceUrl: httpUrlSchema,
    code: z.string().min(1),
  })
  .strict();

export const oliverNoteSchema = z
  .object({
    testedAt: dateStringSchema,
    projectContext: z.string().min(4).max(160),
    targetEvidenceId: z.string().regex(/^EV-\d{2,}$/).optional(),
    verdict: z.string().min(4).max(200),
    notes: z.string().min(10).max(1500),
  })
  .strict();

export const personSchema = z
  .object({
    id: z.string().regex(PERSON_ID_RE, 'person.id 只能包含小写字母、数字、连字符与下划线'),
    name: z.string().min(1).max(60),
    displaySubtitle: z.string().min(2).max(120).optional(),
    handle: z.string().min(2).max(60),
    platform: platformSchema,
    region: z.string().min(2).max(40).optional(),
    isDemo: z.boolean(),
    isBenchmark: z.boolean().optional(),
    bio: z.string().min(6).max(600),
    focusAreas: z.array(z.string().min(1).max(40)).min(1).max(6),
    links: z
      .array(
        z
          .object({
            label: z.string().min(1).max(50),
            platform: platformSchema,
            url: httpUrlSchema,
          })
          .strict()
      )
      .min(1, '每位实践者至少提供 1 个公开主页链接'),
    copyablePrompt: z
      .object({
        title: z.string().min(1).max(180),
        url: httpUrlSchema,
      })
      .strict()
      .nullable()
      .optional(),
    promptSnippets: z.array(promptSnippetSchema).optional(),
    evidences: z.array(evidenceSchema).min(1, '每位实践者至少提供 1 条公开证据'),
    reproductions: z.array(reproductionSchema).optional(),
    metricsCapturedAt: dateStringSchema.optional(),
    metricsCapturedAtZone: z.string().min(1).max(40).optional(),
    oliverNote: oliverNoteSchema.nullable().optional(),
    i18n: z
      .object({
        en: z
          .object({
            name: z.string().min(1).optional(),
            displaySubtitle: z.string().min(1).optional(),
            bio: z.string().min(1).optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const issueEntrySchema = z
  .object({
    rank: z.number().int().min(1),
    personId: z.string().regex(PERSON_ID_RE),
    oneLineReason: z.string().min(8, '上榜理由至少 8 字').max(240, '上榜理由不超过 240 字'),
    oliverTested: z.boolean(),
    scores: z
      .object({
        r1Copyable: scoreDecimalSchema(0, 15, 'R1 可复制得分').optional(),
        r2Data: scoreDecimalSchema(0, 10, 'R2 截图数据得分').optional(),
        r3ThirdParty: scoreDecimalSchema(0, 15, 'R3 第三方复现得分').optional(),
        reproducibility: scoreDecimalSchema(0, 40, '可复现得分'),
        impact: scoreDecimalSchema(0, 30, '受益规模得分'),
        consistency: scoreDecimalSchema(0, 20, '持续性得分'),
        oliverBonus: scoreDecimalSchema(0, 10, 'Oliver 实测加成'),
        total: scoreDecimalSchema(0, 100, '总分'),
      })
      .strict(),
    scoreNotes: z
      .object({
        benefitNote: z.string().min(1).max(300).optional(),
        consistencyNote: z.string().min(1).max(300).optional(),
      })
      .strict()
      .optional(),
    i18n: z
      .object({
        en: z
          .object({
            oneLineReason: z.string().min(1).optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const issueSchema = z
  .object({
    id: z.string().regex(ISSUE_ID_RE, '月榜期号格式必须为 YYYY-MM'),
    issueNumber: z.number().int().min(1),
    title: z.string().min(4).max(80),
    status: z.enum(['draft', 'published']),
    statusNote: z.string().min(4).max(240).optional(),
    listNote: z.string().min(4).max(240).optional(),
    generatedAt: z.string().min(8).max(40).optional(),
    publishedAt: dateStringSchema,
    periodStart: dateStringSchema,
    periodEnd: dateStringSchema,
    editorialNote: z.string().min(10).max(600),
    limitations: z.array(z.string().min(4).max(240)).optional(),
    isDemo: z.boolean(),
    entries: z.array(issueEntrySchema).min(1, '每期月榜至少包含 1 条上榜记录'),
  })
  .strict();

export const watchlistCandidateSchema = z
  .object({
    id: z.string().regex(PERSON_ID_RE),
    personId: z.string().regex(PERSON_ID_RE).optional(),
    name: z.string().min(1).max(60),
    handle: z.string().min(2).max(60),
    platform: platformSchema,
    profileUrl: httpUrlSchema,
    focusAreas: z.array(z.string().min(1).max(40)).min(1).max(4),
    reason: z.string().min(10).max(320),
    oliverPending: z.boolean().optional(),
    estimatedScore: z
      .object({
        reproducibility: scoreDecimalSchema(0, 40, '预估可复现'),
        impact: scoreDecimalSchema(0, 30, '预估受益规模'),
        consistency: scoreDecimalSchema(0, 20, '预估持续性'),
        total: scoreDecimalSchema(0, 90, '预估基础总分'),
      })
      .strict(),
    recentEvidence: z
      .object({
        title: z.string().min(4).max(200),
        url: httpUrlSchema,
        platform: platformSchema,
        publishedAt: dateStringSchema,
        bookmarks: z.number().int().min(0).nullable(),
        stars: z.number().int().min(0).nullable().optional(),
        metricLabel: z.string().min(1).max(30).optional(),
      })
      .strict(),
  })
  .strict();

export const watchlistSchema = z
  .object({
    id: z.string().regex(WATCHLIST_ID_RE, '周观察期号格式必须为 YYYY-wWW（如 2026-w49）'),
    weekLabel: z.string().min(4).max(40),
    publishedAt: dateStringSchema,
    windowStart: dateStringSchema,
    windowEnd: dateStringSchema,
    editorialNote: z.string().min(10).max(400),
    isDemo: z.boolean(),
    candidates: z.array(watchlistCandidateSchema).min(1, '每期观察名单至少包含 1 位候选人'),
  })
  .strict();

function readJsonFile(filePath, errors) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    errors.push(`${filePath}: JSON 解析失败 — ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

function collectZodErrors(fileLabel, zodError, errors) {
  for (const issue of zodError.issues) {
    const fieldPath = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    errors.push(`${fileLabel} [${fieldPath}]: ${issue.message}`);
  }
}

function listJsonFiles(dirPath, errors, label, { allowEmpty = false } = {}) {
  if (!fs.existsSync(dirPath)) {
    if (!allowEmpty) {
      errors.push(`${label}: 缺少目录 ${dirPath}`);
    }
    return [];
  }
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (files.length === 0 && !allowEmpty) {
    errors.push(`${label}: 目录 ${dirPath} 下没有任何 .json 数据文件`);
  }
  return files;
}

/**
 * 校验指定数据目录（默认项目根目录下 data/），返回 { ok, errors, data }
 */
export function validateAllData(dataDir) {
  const errors = [];

  // 1. site.json
  const sitePath = path.join(dataDir, 'site.json');
  let site = null;
  if (!fs.existsSync(sitePath)) {
    errors.push(`data/site.json: 文件不存在`);
  } else {
    const rawSite = readJsonFile(sitePath, errors);
    if (rawSite !== null) {
      const parsed = siteSchema.safeParse(rawSite);
      if (!parsed.success) {
        collectZodErrors('data/site.json', parsed.error, errors);
      } else {
        site = parsed.data;
      }
    }
  }

  // 2. people/*.json
  const peopleDir = path.join(dataDir, 'people');
  const peopleFiles = listJsonFiles(peopleDir, errors, 'data/people');
  const peopleMap = new Map();

  for (const file of peopleFiles) {
    const fileLabel = `data/people/${file}`;
    const expectedId = file.replace(/\.json$/, '');
    const raw = readJsonFile(path.join(peopleDir, file), errors);
    if (raw === null) continue;

    const parsed = personSchema.safeParse(raw);
    if (!parsed.success) {
      collectZodErrors(fileLabel, parsed.error, errors);
      continue;
    }

    const person = parsed.data;
    if (person.id !== expectedId) {
      errors.push(`${fileLabel} [id]: 文件名 (${expectedId}) 与内部 id (${person.id}) 不一致`);
    }

    const evIds = new Set();
    const UNFETCHED_NOTE_RE = /未获取|没抓到|无法获取|暂不可用|\bN\/A\b/i;
    for (let evIdx = 0; evIdx < person.evidences.length; evIdx++) {
      const ev = person.evidences[evIdx];
      if (evIds.has(ev.id)) {
        errors.push(`${fileLabel} [evidences]: 存在重复证据编号 ${ev.id}`);
      }
      evIds.add(ev.id);
      if (ev.metricsNote && UNFETCHED_NOTE_RE.test(ev.metricsNote) && (ev.bookmarks === 0 || ev.stars === 0)) {
        errors.push(
          `${fileLabel} [evidences[${evIdx}] (${ev.id})]: metricsNote 标注指标未获取时，bookmarks/stars 必须填 null，不得用 0 冒充`
        );
      }
    }

    if (person.oliverNote?.targetEvidenceId && !evIds.has(person.oliverNote.targetEvidenceId)) {
      errors.push(
        `${fileLabel} [oliverNote.targetEvidenceId]: 引用的证据 ${person.oliverNote.targetEvidenceId} 不在该实践者 evidences 列表中`
      );
    }

    peopleMap.set(person.id, person);
  }

  // 3. issues/*.json
  const issuesDir = path.join(dataDir, 'issues');
  const issueFiles = listJsonFiles(issuesDir, errors, 'data/issues');
  const issues = [];

  for (const file of issueFiles) {
    const fileLabel = `data/issues/${file}`;
    const expectedId = file.replace(/\.json$/, '');
    const raw = readJsonFile(path.join(issuesDir, file), errors);
    if (raw === null) continue;

    const parsed = issueSchema.safeParse(raw);
    if (!parsed.success) {
      collectZodErrors(fileLabel, parsed.error, errors);
      continue;
    }

    const issue = parsed.data;
    if (issue.id !== expectedId) {
      errors.push(`${fileLabel} [id]: 文件名 (${expectedId}) 与内部 id (${issue.id}) 不一致`);
    }
    if (issue.periodStart > issue.periodEnd) {
      errors.push(`${fileLabel} [periodStart..periodEnd]: 开始日期晚于结束日期`);
    }

    const seenPersonIds = new Set();
    for (let i = 0; i < issue.entries.length; i++) {
      const entry = issue.entries[i];
      const prefix = `${fileLabel} [entries[${i}] (${entry.personId})]`;

      if (entry.rank !== i + 1) {
        errors.push(`${prefix}: rank 必须从 1 开始严格连续递增，期望 ${i + 1}，实际 ${entry.rank}`);
      }

      if (seenPersonIds.has(entry.personId)) {
        errors.push(`${prefix}: 同一期月榜中重复出现 personId "${entry.personId}"`);
      }
      seenPersonIds.add(entry.personId);

      const person = peopleMap.get(entry.personId);
      if (!person) {
        errors.push(`${prefix}: 引用的实践者 "${entry.personId}" 在 data/people/ 中不存在`);
      }

      const {
        r1Copyable,
        r2Data,
        r3ThirdParty,
        reproducibility,
        impact,
        consistency,
        oliverBonus,
        total,
      } = entry.scores;

      const hasAnySub =
        r1Copyable !== undefined || r2Data !== undefined || r3ThirdParty !== undefined;
      if (hasAnySub) {
        if (r1Copyable === undefined || r2Data === undefined || r3ThirdParty === undefined) {
          errors.push(`${prefix} [scores]: R1/R2/R3 子项要么全部填写，要么全部省略`);
        } else {
          const expectedRepro = round1(r1Copyable + r2Data + r3ThirdParty);
          if (Math.abs(reproducibility - expectedRepro) > 1e-4) {
            errors.push(
              `${prefix} [scores.reproducibility]: 可复现分 (${reproducibility}) 与 R1+R2+R3 (${r1Copyable}+${r2Data}+${r3ThirdParty}=${expectedRepro}) 不一致`
            );
          }
        }
      }

      const expectedTotal = round1(reproducibility + impact + consistency + oliverBonus);
      if (Math.abs(total - expectedTotal) > 1e-4) {
        errors.push(
          `${prefix} [scores.total]: 总分 (${total}) 与分项之和 (${reproducibility}+${impact}+${consistency}+${oliverBonus}=${expectedTotal}) 不一致`
        );
      }

      if (!entry.oliverTested && oliverBonus !== 0) {
        errors.push(
          `${prefix} [scores.oliverBonus]: oliverTested 为 false 时，oliverBonus 必须为 0（当前为 ${oliverBonus}）`
        );
      }
      if (entry.oliverTested && oliverBonus < 1) {
        errors.push(`${prefix} [scores.oliverBonus]: oliverTested 为 true 时，oliverBonus 必须介于 1–10（当前为 ${oliverBonus}）`);
      }
      if (!issue.isDemo && person && person.isDemo) {
        errors.push(
          `${prefix}: 非示例月榜 (${issue.id}) 不得引用示例人物 "${person.id}" (isDemo=true)`
        );
      }
      if (entry.oliverTested && person && !person.oliverNote) {
        errors.push(
          `${prefix}: 标记了 oliverTested=true，但 data/people/${person.id}.json 中缺少 oliverNote 实测记录`
        );
      }

      if (i > 0) {
        const prev = issue.entries[i - 1];
        if (entry.scores.total > prev.scores.total) {
          errors.push(
            `${prefix}: 第 ${entry.rank} 名总分 (${entry.scores.total}) 高于第 ${prev.rank} 名总分 (${prev.scores.total})，排名与总分顺序冲突`
          );
        }
      }
    }

    issues.push(issue);
  }

  // Sort issues ascending by id (YYYY-MM) and verify issueNumber strictly increasing
  issues.sort((a, b) => a.id.localeCompare(b.id));
  const seenIssueNumbers = new Set();
  for (let i = 0; i < issues.length; i++) {
    const issue = issues[i];
    if (seenIssueNumbers.has(issue.issueNumber)) {
      errors.push(`data/issues/${issue.id}.json [issueNumber]: 期号 ${issue.issueNumber} 重复`);
    }
    seenIssueNumbers.add(issue.issueNumber);
    if (i > 0 && issue.issueNumber <= issues[i - 1].issueNumber) {
      errors.push(
        `data/issues/${issue.id}.json [issueNumber]: 期号 (${issue.issueNumber}) 必须大于上一期 ${issues[i - 1].id} 的期号 (${issues[i - 1].issueNumber})`
      );
    }
  }

  // Cross-file status consistency: published non-demo latest issue must not keep draft/demo banner enabled
  if (site && issues.length > 0) {
    const latestIssue = issues[issues.length - 1];
    if (
      latestIssue.status === 'published' &&
      !latestIssue.isDemo &&
      site.statusBanner.enabled &&
      (site.statusBanner.tone === 'draft' || site.statusBanner.tone === 'demo')
    ) {
      errors.push(
        `data/site.json [statusBanner]: 最新月榜 (${latestIssue.id}) 已为正式发布状态 (published)，不得继续开启 tone="${site.statusBanner.tone}" 的顶部横幅`
      );
    }
  }

  // 4. watchlist/*.json (optional — allow empty when no watchlist has been published yet)
  const watchlistDir = path.join(dataDir, 'watchlist');
  const watchlistFiles = listJsonFiles(watchlistDir, errors, 'data/watchlist', {
    allowEmpty: true,
  });
  const watchlists = [];

  for (const file of watchlistFiles) {
    const fileLabel = `data/watchlist/${file}`;
    const expectedId = file.replace(/\.json$/, '');
    const raw = readJsonFile(path.join(watchlistDir, file), errors);
    if (raw === null) continue;

    const parsed = watchlistSchema.safeParse(raw);
    if (!parsed.success) {
      collectZodErrors(fileLabel, parsed.error, errors);
      continue;
    }

    const wl = parsed.data;
    if (wl.id !== expectedId) {
      errors.push(`${fileLabel} [id]: 文件名 (${expectedId}) 与内部 id (${wl.id}) 不一致`);
    }
    if (wl.windowStart > wl.windowEnd) {
      errors.push(`${fileLabel} [windowStart..windowEnd]: 开始日期晚于结束日期`);
    }

    const seenCandidateIds = new Set();
    for (let i = 0; i < wl.candidates.length; i++) {
      const c = wl.candidates[i];
      const prefix = `${fileLabel} [candidates[${i}] (${c.id})]`;
      if (seenCandidateIds.has(c.id)) {
        errors.push(`${prefix}: 重复的候选人 id "${c.id}"`);
      }
      seenCandidateIds.add(c.id);

      if (c.personId && !peopleMap.has(c.personId)) {
        errors.push(`${prefix} [personId]: 引用的实践者 "${c.personId}" 在 data/people/ 中不存在`);
      }
      if (!wl.isDemo && c.personId && peopleMap.get(c.personId)?.isDemo) {
        errors.push(`${prefix} [personId]: 非示例周观察名单不得引用示例人物 "${c.personId}" (isDemo=true)`);
      }

      const { reproducibility, impact, consistency, total } = c.estimatedScore;
      const expectedTotal = round1(reproducibility + impact + consistency);
      if (Math.abs(total - expectedTotal) > 1e-4) {
        errors.push(
          `${prefix} [estimatedScore.total]: 预估总分 (${total}) 与分项之和 (${expectedTotal}) 不一致`
        );
      }
    }

    watchlists.push(wl);
  }

  watchlists.sort((a, b) => a.id.localeCompare(b.id));

  return {
    ok: errors.length === 0,
    errors,
    data:
      errors.length === 0
        ? {
            site,
            people: Array.from(peopleMap.values()),
            peopleMap,
            issues,
            watchlists,
          }
        : null,
  };
}
