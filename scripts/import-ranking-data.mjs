import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDataset } from './lib/validate-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLATFORMS = new Set(['X', 'GitHub', 'YouTube', 'Blog']);
const KINDS = new Set(['x_post', 'github_repo', 'blog', 'video']);
const DEFAULT_SITE = {
  siteName: 'AI实践榜',
  siteEnglishName: 'AI Practitioners Index',
  domain: 'https://allin2088.com',
  tagline: '全球 AI 实践者月度权威索引：只排亲手实战、别人照做能成、公开证据可核验的人。',
  curator: {
    name: 'Oliver Fang', xHandle: '@ofang2088', xUrl: 'https://x.com/ofang2088',
    websiteUrl: 'https://www.of2088.top', email: 'hello@allin2088.com', emailIsPlaceholder: false,
  },
  statusBanner: { enabled: false, tone: 'info', badge: 'NOTICE', message: '数据按公开证据定期更新。' },
  scoring: {
    maxTotal: 100, maxReproducibility: 40, maxImpact: 30, maxConsistency: 20, maxOliverBonus: 10,
    reproBreakdown: { r1Copyable: 15, r2Data: 10, r3ThirdParty: 15 },
  },
};

const normPlatform = (n) => (PLATFORMS.has(n) ? n : 'Other');
const normKind = (k) => (KINDS.has(k) ? k : 'other');
const kindToPlatform = (kind, url) =>
  kind === 'x_post' ? 'X'
    : kind === 'github_repo' ? 'GitHub'
    : /youtu\.?be/.test(url) ? 'YouTube'
    : url.includes('github.com') ? 'GitHub'
    : /x\.com|twitter\.com/.test(url) ? 'X' : 'Blog';

function parsePromptSnippets(profileAbsPath, fallbackUrl) {
  if (!fs.existsSync(profileAbsPath)) return [];
  const section = fs.readFileSync(profileAbsPath, 'utf-8').replace(/\r\n/g, '\n').match(/## 可复制的提示词或代码\n([\s\S]*?)(?:\n## |$)/);
  if (!section) return [];
  const snippets = [];
  for (const m of section[1].matchAll(/###\s+(.+?)\n([\s\S]*?)```[^\n]*\n([\s\S]*?)\n```/g)) {
    const title = m[1].trim();
    const code = m[3].trimEnd();
    const sourceUrl = m[2].match(/来源：\s*(https?:\/\/\S+)/)?.[1].trim() || fallbackUrl;
    if (title && code && sourceUrl) snippets.push({ title, sourceUrl, code });
  }
  return snippets;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); } catch { return null; }
}

function readDirJsonMap(dirPath) {
  const map = new Map();
  if (!fs.existsSync(dirPath)) return map;
  for (const file of fs.readdirSync(dirPath).filter((f) => f.endsWith('.json')).sort()) {
    const data = readJsonIfExists(path.join(dirPath, file));
    if (data !== null) map.set(file, data);
  }
  return map;
}

function subtractDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d - days);
  return dt.toISOString().slice(0, 10);
}

function resolveOliverNote(upstream, existing, fallbackDate, firstEvId) {
  if (upstream && typeof upstream === 'object') {
    const existingI18n = upstream.i18n ?? existing?.i18n;
    const testerName = upstream.testerName ?? existing?.testerName;
    const testerHandle = upstream.testerHandle ?? existing?.testerHandle;
    const testerPlatform = upstream.testerPlatform ?? existing?.testerPlatform;
    const sourceUrl = upstream.sourceUrl ?? existing?.sourceUrl;
    const cnDirectUrl = upstream.cnDirectUrl !== undefined ? upstream.cnDirectUrl : existing?.cnDirectUrl;
    return {
      testedAt: upstream.testedAt || fallbackDate,
      ...(testerName ? { testerName } : {}),
      ...(testerHandle ? { testerHandle } : {}),
      ...(testerPlatform ? { testerPlatform } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(cnDirectUrl !== undefined ? { cnDirectUrl } : {}),
      projectContext: upstream.projectContext || '精选博主真实场景复现实测',
      ...(upstream.targetEvidenceId ? { targetEvidenceId: upstream.targetEvidenceId } : {}),
      verdict: upstream.verdict || '博主实测跑通。',
      notes: upstream.notes || String(upstream.verdict || '博主实测跑通。'),
      ...(existingI18n ? { i18n: existingI18n } : {}),
    };
  }
  if (typeof upstream === 'string' && upstream.trim().length >= 10) {
    const text = upstream.trim();
    return {
      testedAt: fallbackDate, projectContext: '精选博主真实场景复现实测',
      ...(firstEvId ? { targetEvidenceId: firstEvId } : {}), verdict: text.slice(0, 180), notes: text,
      ...(existing?.i18n ? { i18n: existing.i18n } : {}),
    };
  }
  return existing ?? null;
}

export function importRankingData({
  sourceDir = path.join(rootDir, '_ranking-data'),
  dataDir = path.join(rootDir, 'data'),
  cleanMode = false,
  publish = false,
  allowOverwritePublished = false,
} = {}) {
  const resolvedSource = path.resolve(sourceDir);
  const rankingPath = path.join(resolvedSource, 'ranking.json');
  if (!fs.existsSync(rankingPath)) throw new Error(`找不到源数据文件：${rankingPath}`);

  const rawRanking = JSON.parse(fs.readFileSync(rankingPath, 'utf-8'));
  const [peopleDir, issuesDir, watchlistDir] = ['people', 'issues', 'watchlist'].map((d) => path.join(dataDir, d));
  const peopleMap = cleanMode ? new Map() : readDirJsonMap(peopleDir);
  const issuesMap = cleanMode ? new Map() : readDirJsonMap(issuesDir);
  const watchlistMap = cleanMode ? new Map() : readDirJsonMap(watchlistDir);

  const issueId = rawRanking.issue.id;
  const generatedDate = (rawRanking.generatedAt || '2026-12-05').slice(0, 10);
  const defaultZone = rawRanking.generatedAtZone || 'Pacific/Auckland';

  const existingTarget = issuesMap.get(`${issueId}.json`);
  if (!cleanMode && existingTarget?.status === 'published' && !allowOverwritePublished) {
    throw new Error(`月榜 ${issueId} 已为冻结的正式发布状态 (published)，默认禁止覆盖历史快照；如确需勘误请手动追加 corrections[] 或显式传入 --force-published`);
  }
  let issueNumber = 1;
  if (typeof existingTarget?.issueNumber === 'number') {
    issueNumber = existingTarget.issueNumber;
  } else if (issuesMap.size > 0) {
    const list = [...issuesMap.values()].filter((o) => typeof o?.issueNumber === 'number');
    const newer = list.find((i) => typeof i.id === 'string' && i.id > issueId);
    if (newer) throw new Error(`无法在已有更新期号 (${newer.id}) 之后回填更早期号 (${issueId})，请按时间顺序导入或使用 --clean`);
    if (list.length > 0) issueNumber = Math.max(...list.map((i) => i.issueNumber)) + 1;
  }

  const issueEntries = [];
  const writtenPeople = [];
  let totalSnippets = 0;

  const existingEntriesByPerson = new Map(
    (existingTarget?.entries ?? []).map((entry) => [entry.personId, entry])
  );

  for (const p of rawRanking.people) {
    const id = String(p.handle).replace(/^@+/, '').toLowerCase();
    const existing = peopleMap.get(`${id}.json`) ?? null;
    const links = (p.platforms || []).map((pl) => ({
      label: pl.handle ? `${pl.name} (${pl.handle})` : pl.name, platform: normPlatform(pl.name), url: pl.url,
    }));
    const capturedAt = p.metricsCapturedAt || generatedDate;
    const capturedZone = p.metricsCapturedAtZone || defaultZone;

    const existingEvByUrl = new Map((existing?.evidences ?? []).map((ev) => [ev.url, ev]));
    const existingEvById = new Map((existing?.evidences ?? []).map((ev) => [ev.id, ev]));
    const evidences = (p.featuredWorks || []).map((w, idx) => {
      const evId = `EV-${String(idx + 1).padStart(2, '0')}`;
      const prevEv = existingEvByUrl.get(w.url) ?? existingEvById.get(evId);
      return {
        id: evId, title: w.title, url: w.url, kind: normKind(w.kind),
        platform: kindToPlatform(w.kind, w.url), publishedAt: w.publishedAt, publishedAtZone: w.publishedAtZone || 'UTC',
        bookmarks: w.bookmarks ?? null, stars: w.stars ?? null, metricsNote: w.metricsNote ?? null,
        metricsCapturedAt: w.metricsCapturedAt || capturedAt, metricsCapturedAtZone: w.metricsCapturedAtZone || capturedZone,
        ...(prevEv?.i18n ? { i18n: prevEv.i18n } : {}),
      };
    });

    const existingRepByUrl = new Map((existing?.reproductions ?? []).map((r) => [r.url, r]));
    const reproductions = (p.reproductions || []).map((r) => {
      const prevRep = existingRepByUrl.get(r.url);
      return {
        title: r.title, url: r.url, publishedAt: r.publishedAt, publishedAtZone: r.publishedAtZone || 'UTC',
        bookmarks: r.bookmarks ?? null, metricsCapturedAt: r.metricsCapturedAt || capturedAt,
        metricsCapturedAtZone: r.metricsCapturedAtZone || capturedZone,
        ...(prevRep?.i18n ? { i18n: prevRep.i18n } : {}),
      };
    });

    const profileAbs = p.profilePath ? path.resolve(resolvedSource, p.profilePath) : path.join(resolvedSource, 'profiles', `${p.handle}.md`);
    if (!profileAbs.startsWith(resolvedSource + path.sep)) throw new Error(`非法 profilePath（路径越界）：${p.profilePath}`);

    const parsed = parsePromptSnippets(profileAbs, p.copyablePrompt?.url || links[0]?.url || 'https://allin2088.com');
    const existingSnipByKey = new Map((existing?.promptSnippets ?? []).map((s) => [`${s.sourceUrl}\0${s.code}`, s]));
    const existingSnipByTitle = new Map((existing?.promptSnippets ?? []).map((s) => [s.title, s]));
    const promptSnippets = parsed.length > 0
      ? parsed.map((s) => {
          const prevSnip = existingSnipByKey.get(`${s.sourceUrl}\0${s.code}`) ?? existingSnipByTitle.get(s.title);
          return prevSnip?.i18n ? { ...s, i18n: prevSnip.i18n } : s;
        })
      : Array.isArray(existing?.promptSnippets) ? existing.promptSnippets : [];
    totalSnippets += promptSnippets.length;

    const personObj = {
      id, name: p.displayName, displaySubtitle: p.tags.join(' · '), handle: p.platforms?.[0]?.handle || `@${p.handle}`,
      platform: normPlatform(p.platforms?.[0]?.name), isDemo: false, isBenchmark: Boolean(p.isBenchmark),
      bio: `专注方向：${p.tags.join('、')}。${p.oneLiner}`, focusAreas: p.tags,
      ...(existing?.topics ? { topics: existing.topics } : {}),
      links,
      copyablePrompt: p.copyablePrompt ?? null, ...(promptSnippets.length ? { promptSnippets } : {}),
      evidences, reproductions, metricsCapturedAt: capturedAt, metricsCapturedAtZone: capturedZone,
      oliverNote: resolveOliverNote(p.oliverTestNote, existing?.oliverNote ?? null, generatedDate, evidences[0]?.id),
      ...(existing?.i18n ? { i18n: existing.i18n } : {}),
    };
    peopleMap.set(`${id}.json`, personObj);
    writtenPeople.push([`${id}.json`, personObj]);

    const prevEntry = existingEntriesByPerson.get(id);
    issueEntries.push({
      rank: p.rank, personId: id, oneLineReason: p.oneLiner, oliverTested: Boolean(p.oliverTested),
      scores: {
        r1Copyable: p.scores.R1_copyable, r2Data: p.scores.R2_data, r3ThirdParty: p.scores.R3_thirdParty,
        reproducibility: p.scores.R, impact: p.scores.B, consistency: p.scores.S, oliverBonus: p.scores.T, total: p.scores.total,
      },
      scoreNotes: {
        ...(p.scores.benefitNote ? { benefitNote: p.scores.benefitNote } : {}),
        ...(p.scores.consistencyNote ? { consistencyNote: p.scores.consistencyNote } : {}),
      },
      ...(prevEntry?.i18n ? { i18n: prevEntry.i18n } : {}),
    });
  }

  const cleanTitle = (rawRanking.issue.title || `${issueId} AI实践榜`).replace(/AI实践榜|（草稿）/g, '').trim();
  const resolvedStatus = publish || rawRanking.status === 'published' ? 'published' : 'draft';
  const issueObj = {
    id: issueId, issueNumber,
    rubricVersion: existingTarget?.rubricVersion || rawRanking.rubricVersion || '1.0',
    title: cleanTitle ? (cleanTitle.endsWith('榜') ? cleanTitle : `${cleanTitle}榜`) : `${issueId} 月榜`,
    status: resolvedStatus, generatedAt: rawRanking.generatedAt, publishedAt: generatedDate,
    periodStart: subtractDays(generatedDate, 90), periodEnd: generatedDate,
    editorialNote: '收录近 90 天内公开可复现、具真实成果的 AI 实践者，所有指标均附原始链接与抓取日期。',
    isDemo: false,
    ...(existingTarget?.corrections ? { corrections: existingTarget.corrections } : {}),
    entries: issueEntries,
    ...(existingTarget?.i18n ? { i18n: existingTarget.i18n } : {}),
  };
  issuesMap.set(`${issueId}.json`, issueObj);

  const existingSitePath = path.join(dataDir, 'site.json');
  const existingSite = readJsonIfExists(existingSitePath) || {};
  const siteObj = {
    siteName: existingSite.siteName || DEFAULT_SITE.siteName,
    siteEnglishName: existingSite.siteEnglishName || DEFAULT_SITE.siteEnglishName,
    domain: existingSite.domain || DEFAULT_SITE.domain,
    tagline: existingSite.tagline || DEFAULT_SITE.tagline,
    ...(existingSite.taglineEn ? { taglineEn: existingSite.taglineEn } : {}),
    curator: existingSite.curator || DEFAULT_SITE.curator,
    statusBanner: existingSite.statusBanner || DEFAULT_SITE.statusBanner,
    ...(existingSite.seo ? { seo: existingSite.seo } : {}),
    ...(existingSite.topics ? { topics: existingSite.topics } : {}),
    scoring: DEFAULT_SITE.scoring,
  };

  const toEntries = (map) => [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([file, data]) => ({ file, data }));
  const check = validateDataset({
    site: siteObj, peopleFiles: toEntries(peopleMap), issueFiles: toEntries(issuesMap), watchlistFiles: toEntries(watchlistMap), errors: [],
  });
  if (!check.ok) {
    const err = new Error(`[IMPORT VALIDATION FAILED] 导入后的数据未通过校验:\n${check.errors.map((e) => `  - ${e}`).join('\n')}`);
    err.validationErrors = check.errors;
    throw err;
  }

  for (const dir of [peopleDir, issuesDir, watchlistDir]) {
    fs.mkdirSync(dir, { recursive: true });
    if (cleanMode) for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(dir, f));
  }
  for (const [file, obj] of writtenPeople) fs.writeFileSync(path.join(peopleDir, file), JSON.stringify(obj, null, 2) + '\n');
  fs.writeFileSync(path.join(issuesDir, `${issueId}.json`), JSON.stringify(issueObj, null, 2) + '\n');
  fs.writeFileSync(existingSitePath, JSON.stringify(siteObj, null, 2) + '\n');

  return { cleanMode, issueId, issueNumber, status: issueObj.status, importedPeople: issueEntries.length, totalSnippets };
}

if (process.argv[1]?.endsWith('import-ranking-data.mjs')) {
  const args = process.argv.slice(2);
  const cleanMode = args.includes('--clean');
  const publish = args.includes('--publish');
  const allowOverwritePublished = args.includes('--force-published');
  const positional = args.filter((a) => !a.startsWith('--'));
  const sourceDir = positional[0] ? path.resolve(positional[0]) : path.join(rootDir, '_ranking-data');
  try {
    const res = importRankingData({
      sourceDir,
      dataDir: path.join(rootDir, 'data'),
      cleanMode,
      publish,
      allowOverwritePublished,
    });
    console.log(`[IMPORT SUCCEEDED] 模式=${res.cleanMode ? 'clean' : 'incremental'} | 合并导入 ${res.importedPeople} 位实践者、月榜 ${res.issueId} (第 ${res.issueNumber} 期 · ${res.status})、提取 ${res.totalSnippets} 段可复制提示词，全量校验通过。`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
