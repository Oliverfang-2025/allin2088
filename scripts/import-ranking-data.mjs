import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function normalizePlatform(name) {
  if (name === 'X' || name === 'GitHub' || name === 'YouTube' || name === 'Blog') {
    return name;
  }
  return 'Other';
}

function kindToPlatform(kind, url) {
  if (kind === 'x_post') return 'X';
  if (kind === 'github_repo') return 'GitHub';
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'YouTube';
  if (url.includes('github.com')) return 'GitHub';
  if (url.includes('x.com') || url.includes('twitter.com')) return 'X';
  return 'Blog';
}

function normalizeKind(kind) {
  if (kind === 'x_post' || kind === 'github_repo' || kind === 'blog' || kind === 'video') {
    return kind;
  }
  return 'other';
}

/**
 * 从 profiles/<handle>.md 的「## 可复制的提示词或代码」章节提取代码块
 */
function parsePromptSnippets(profileAbsPath, fallbackUrl) {
  if (!fs.existsSync(profileAbsPath)) return [];
  const md = fs.readFileSync(profileAbsPath, 'utf-8').replace(/\r\n/g, '\n');

  const sectionMatch = md.match(/## 可复制的提示词或代码\n([\s\S]*?)(?:\n## |$)/);
  if (!sectionMatch) return [];

  const sectionBody = sectionMatch[1];
  const snippets = [];

  const blockRe = /###\s+(.+?)\n([\s\S]*?)```[^\n]*\n([\s\S]*?)\n```/g;
  let match;
  while ((match = blockRe.exec(sectionBody)) !== null) {
    const title = match[1].trim();
    const meta = match[2];
    const code = match[3].trimEnd();
    const urlMatch = meta.match(/来源：\s*(https?:\/\/\S+)/);
    const sourceUrl = urlMatch ? urlMatch[1].trim() : fallbackUrl;
    if (title && code && sourceUrl) {
      snippets.push({ title, sourceUrl, code });
    }
  }

  return snippets;
}

function cleanJsonFiles(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  for (const file of fs.readdirSync(dirPath)) {
    if (file.endsWith('.json')) {
      fs.unlinkSync(path.join(dirPath, file));
    }
  }
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function subtractDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

function resolveOliverNote(upstreamNote, existingNote, fallbackDate, firstEvidenceId) {
  if (upstreamNote && typeof upstreamNote === 'object') {
    return {
      testedAt: upstreamNote.testedAt || fallbackDate,
      projectContext: upstreamNote.projectContext || 'Oliver 真实项目复现实测',
      ...(upstreamNote.targetEvidenceId ? { targetEvidenceId: upstreamNote.targetEvidenceId } : {}),
      verdict: upstreamNote.verdict || '亲手实测跑通。',
      notes: upstreamNote.notes || String(upstreamNote.verdict || '亲手实测跑通。'),
    };
  }
  if (typeof upstreamNote === 'string' && upstreamNote.trim().length >= 10) {
    const text = upstreamNote.trim();
    return {
      testedAt: fallbackDate,
      projectContext: 'Oliver 真实项目复现实测',
      ...(firstEvidenceId ? { targetEvidenceId: firstEvidenceId } : {}),
      verdict: text.slice(0, 180),
      notes: text,
    };
  }
  return existingNote ?? null;
}

export function importRankingData({
  sourceDir = path.join(rootDir, '_ranking-data'),
  dataDir = path.join(rootDir, 'data'),
  cleanMode = false,
} = {}) {
  const rankingPath = path.join(sourceDir, 'ranking.json');
  if (!fs.existsSync(rankingPath)) {
    throw new Error(`找不到源数据文件：${rankingPath}`);
  }

  const rawRanking = JSON.parse(fs.readFileSync(rankingPath, 'utf-8'));

  const peopleDir = path.join(dataDir, 'people');
  const issuesDir = path.join(dataDir, 'issues');
  const watchlistDir = path.join(dataDir, 'watchlist');

  fs.mkdirSync(peopleDir, { recursive: true });
  fs.mkdirSync(issuesDir, { recursive: true });
  fs.mkdirSync(watchlistDir, { recursive: true });

  if (cleanMode) {
    cleanJsonFiles(peopleDir);
    cleanJsonFiles(issuesDir);
    cleanJsonFiles(watchlistDir);
  }

  const issueId = rawRanking.issue.id;
  const generatedDate = (rawRanking.generatedAt || '2026-12-05').slice(0, 10);

  // 计算 issueNumber：若当期已存在则沿用原期号，否则按已有最大期号 + 1
  const targetIssuePath = path.join(issuesDir, `${issueId}.json`);
  const existingTargetIssue = readJsonIfExists(targetIssuePath);
  let issueNumber = 1;
  if (existingTargetIssue && typeof existingTargetIssue.issueNumber === 'number') {
    issueNumber = existingTargetIssue.issueNumber;
  } else {
    const existingIssues = fs
      .readdirSync(issuesDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => readJsonIfExists(path.join(issuesDir, f)))
      .filter((obj) => obj && typeof obj.issueNumber === 'number');
    if (existingIssues.length > 0) {
      issueNumber = Math.max(...existingIssues.map((i) => i.issueNumber)) + 1;
    }
  }

  const issueEntries = [];
  let totalSnippets = 0;

  for (const p of rawRanking.people) {
    const id = p.handle.toLowerCase();
    const personPath = path.join(peopleDir, `${id}.json`);
    const existingPerson = readJsonIfExists(personPath);

    const primaryPlatform = normalizePlatform(p.platforms?.[0]?.name);
    const handleDisplay = p.platforms?.[0]?.handle || `@${p.handle}`;

    const links = (p.platforms || []).map((pl) => ({
      label: pl.handle ? `${pl.name} (${pl.handle})` : pl.name,
      platform: normalizePlatform(pl.name),
      url: pl.url,
    }));

    const evidences = (p.featuredWorks || []).map((work, idx) => {
      const platform = kindToPlatform(work.kind, work.url);
      return {
        id: `EV-${String(idx + 1).padStart(2, '0')}`,
        title: work.title,
        url: work.url,
        kind: normalizeKind(work.kind),
        platform,
        publishedAt: work.publishedAt,
        publishedAtZone: work.publishedAtZone || 'UTC',
        bookmarks: work.bookmarks === undefined ? null : work.bookmarks,
        stars: work.stars === undefined ? null : work.stars,
        metricsNote: work.metricsNote ?? null,
        metricsCapturedAt: work.metricsCapturedAt || p.metricsCapturedAt || generatedDate,
        metricsCapturedAtZone:
          work.metricsCapturedAtZone ||
          p.metricsCapturedAtZone ||
          rawRanking.generatedAtZone ||
          'Pacific/Auckland',
      };
    });

    const reproductions = (p.reproductions || []).map((rep) => ({
      title: rep.title,
      url: rep.url,
      publishedAt: rep.publishedAt,
      publishedAtZone: rep.publishedAtZone || 'UTC',
      bookmarks: rep.bookmarks === undefined ? null : rep.bookmarks,
      metricsCapturedAt: rep.metricsCapturedAt || p.metricsCapturedAt || generatedDate,
      metricsCapturedAtZone:
        rep.metricsCapturedAtZone ||
        p.metricsCapturedAtZone ||
        rawRanking.generatedAtZone ||
        'Pacific/Auckland',
    }));

    const profileAbsPath = p.profilePath
      ? path.join(sourceDir, p.profilePath)
      : path.join(sourceDir, 'profiles', `${p.handle}.md`);
    const parsedSnippets = parsePromptSnippets(
      profileAbsPath,
      p.copyablePrompt?.url || links[0]?.url || 'https://allin2088.com'
    );
    const promptSnippets =
      parsedSnippets.length > 0
        ? parsedSnippets
        : Array.isArray(existingPerson?.promptSnippets)
          ? existingPerson.promptSnippets
          : [];
    totalSnippets += promptSnippets.length;

    const oliverNote = resolveOliverNote(
      p.oliverTestNote,
      existingPerson?.oliverNote ?? null,
      generatedDate,
      evidences[0]?.id
    );

    const personObj = {
      id,
      name: p.displayName,
      displaySubtitle: p.tags.join(' · '),
      handle: handleDisplay,
      platform: primaryPlatform,
      isDemo: false,
      isBenchmark: Boolean(p.isBenchmark),
      bio: `专注方向：${p.tags.join('、')}。${p.oneLiner}`,
      focusAreas: p.tags,
      links,
      copyablePrompt: p.copyablePrompt ?? null,
      ...(promptSnippets.length > 0 ? { promptSnippets } : {}),
      evidences,
      reproductions,
      metricsCapturedAt: p.metricsCapturedAt || generatedDate,
      metricsCapturedAtZone: p.metricsCapturedAtZone || rawRanking.generatedAtZone || 'Pacific/Auckland',
      oliverNote,
      ...(existingPerson?.i18n ? { i18n: existingPerson.i18n } : {}),
    };

    fs.writeFileSync(personPath, JSON.stringify(personObj, null, 2) + '\n', 'utf-8');

    issueEntries.push({
      rank: p.rank,
      personId: id,
      oneLineReason: p.oneLiner,
      oliverTested: Boolean(p.oliverTested),
      scores: {
        r1Copyable: p.scores.R1_copyable,
        r2Data: p.scores.R2_data,
        r3ThirdParty: p.scores.R3_thirdParty,
        reproducibility: p.scores.R,
        impact: p.scores.B,
        consistency: p.scores.S,
        oliverBonus: p.scores.T,
        total: p.scores.total,
      },
      scoreNotes: {
        ...(p.scores.benefitNote ? { benefitNote: p.scores.benefitNote } : {}),
        ...(p.scores.consistencyNote ? { consistencyNote: p.scores.consistencyNote } : {}),
      },
    });
  }

  const cleanTitle = (rawRanking.issue.title || `${issueId} AI实践榜`)
    .replace(/AI实践榜/g, '')
    .replace(/（草稿）/g, '')
    .trim();

  const issueObj = {
    id: issueId,
    issueNumber,
    title: cleanTitle ? `${cleanTitle}榜` : `${issueId} 月榜`,
    status: 'published',
    generatedAt: rawRanking.generatedAt,
    publishedAt: generatedDate,
    periodStart: subtractDays(generatedDate, 90),
    periodEnd: generatedDate,
    editorialNote: '收录近 90 天内公开可复现、具真实成果的 AI 实践者，所有指标均附原始链接与抓取日期。',
    isDemo: false,
    entries: issueEntries,
  };

  fs.writeFileSync(targetIssuePath, JSON.stringify(issueObj, null, 2) + '\n', 'utf-8');

  // 保留既有 site.json 中的站长、横幅与联系方式配置，不自动开启草稿横幅
  const existingSitePath = path.join(dataDir, 'site.json');
  const existingSite = readJsonIfExists(existingSitePath) || {};

  const siteObj = {
    siteName: existingSite.siteName || 'AI实践榜',
    siteEnglishName: existingSite.siteEnglishName || 'AI Practitioners Index',
    domain: existingSite.domain || 'https://allin2088.com',
    tagline:
      existingSite.tagline ||
      '全球 AI 实践者月度权威索引：只排亲手实战、别人照做能成、公开证据可核验的人。',
    curator: existingSite.curator || {
      name: 'Oliver Fang',
      xHandle: '@ofang2088',
      xUrl: 'https://x.com/ofang2088',
      websiteUrl: 'https://www.of2088.top',
      email: 'hello@allin2088.com',
      emailIsPlaceholder: false,
    },
    statusBanner: existingSite.statusBanner || {
      enabled: false,
      tone: 'info',
      badge: 'NOTICE',
      message: '数据按公开证据定期更新。',
    },
    scoring: {
      maxTotal: 100,
      maxReproducibility: 40,
      maxImpact: 30,
      maxConsistency: 20,
      maxOliverBonus: 10,
      reproBreakdown: {
        r1Copyable: 15,
        r2Data: 10,
        r3ThirdParty: 15,
      },
    },
  };

  fs.writeFileSync(existingSitePath, JSON.stringify(siteObj, null, 2) + '\n', 'utf-8');

  const check = validateAllData(dataDir);
  if (!check.ok) {
    const err = new Error(
      `[IMPORT VALIDATION FAILED] 导入后的数据未通过校验:\n${check.errors.map((e) => `  - ${e}`).join('\n')}`
    );
    err.validationErrors = check.errors;
    throw err;
  }

  return {
    cleanMode,
    issueId,
    issueNumber,
    status: issueObj.status,
    importedPeople: issueEntries.length,
    totalSnippets,
  };
}

if (process.argv[1]?.endsWith('import-ranking-data.mjs')) {
  const args = process.argv.slice(2);
  const cleanMode = args.includes('--clean');
  const positional = args.filter((a) => !a.startsWith('--'));
  const sourceDir = positional[0]
    ? path.resolve(positional[0])
    : path.join(rootDir, '_ranking-data');
  const dataDir = path.join(rootDir, 'data');

  try {
    const res = importRankingData({ sourceDir, dataDir, cleanMode });
    console.log(
      `[IMPORT SUCCEEDED] 模式=${res.cleanMode ? 'clean' : 'incremental'} | 合并导入 ${res.importedPeople} 位实践者、月榜 ${res.issueId} (第 ${res.issueNumber} 期 · ${res.status})、提取 ${res.totalSnippets} 段可复制提示词，全量校验通过。`
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
