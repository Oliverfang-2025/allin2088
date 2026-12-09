import {
  RUBRIC_V1_THRESHOLDS,
  compareIssueEntries,
  hasCompleteIssueEn,
  hasCompletePersonEn,
  round1,
} from './validate-core.mjs';

const EN_FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const ISSUE_ID_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function subtractDaysUtc(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d - days);
  return dt.toISOString().slice(0, 10);
}

export function defaultFreezeDateForIssue(issueId) {
  if (!ISSUE_ID_RE.test(issueId)) {
    throw new Error(`无效月榜期号 "${issueId}"，必须为 YYYY-MM（如 2027-01）`);
  }
  const [y, m] = issueId.split('-').map(Number);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  return `${prevY}-${String(prevM).padStart(2, '0')}-25`;
}

export function formatShanghaiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function parseGitHubRepoUrl(url) {
  try {
    const u = new URL(url);
    if (!/^(?:www\.)?github\.com$/i.test(u.hostname)) return null;
    const segs = u.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    if (segs.length < 2) return null;
    // Ignore non-repo paths like /orgs/foo or deep non-repo pages
    const blockedOwners = new Set(['topics', 'orgs', 'search', 'settings', 'notifications', 'explore', 'marketplace']);
    if (blockedOwners.has(segs[0].toLowerCase())) return null;
    if (segs.length > 2 && ['issues', 'pull', 'pulls', 'discussions', 'commit', 'releases'].includes(segs[2].toLowerCase())) {
      return null;
    }
    const owner = segs[0];
    const repo = segs[1].replace(/\.git$/i, '');
    if (!owner || !repo) return null;
    return { owner, repo, fullName: `${owner}/${repo}` };
  } catch {
    return null;
  }
}

export function buildScaffoldIssue({ issueId, existingIssues = [], watchlists = [], freezeDate = null }) {
  if (!ISSUE_ID_RE.test(issueId)) {
    throw new Error(`无效月榜期号 "${issueId}"，必须为 YYYY-MM（如 2027-01）`);
  }
  const sorted = [...existingIssues].sort((a, b) => a.id.localeCompare(b.id));
  if (sorted.some((iss) => iss.id === issueId)) {
    throw new Error(`月榜 ${issueId} 已存在，脚手架绝不覆盖已有期号`);
  }
  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  if (latest && issueId < latest.id) {
    throw new Error(`无法在已有更新期号 (${latest.id}) 之前生成更早期号 (${issueId})`);
  }

  const issueNumber = latest ? latest.issueNumber + 1 : 1;
  const resolvedFreeze = freezeDate || defaultFreezeDateForIssue(issueId);
  const periodStart = subtractDaysUtc(resolvedFreeze, 90);
  const [y, m] = issueId.split('-').map(Number);

  const entries = (latest?.entries ?? []).map((entry) => structuredClone(entry));
  const issue = {
    id: issueId,
    issueNumber,
    rubricVersion: RUBRIC_V1_THRESHOLDS.version,
    title: `${y}年${m}月榜`,
    status: 'draft',
    statusNote: `T-6 冻结草稿（窗口 ${periodStart} ~ ${resolvedFreeze}），待复核全员近 90 天产出、观察池转正与主理人终审签字。`,
    generatedAt: `${resolvedFreeze}T09:00:00+08:00`,
    publishedAt: `${issueId}-01`,
    periodStart,
    periodEnd: resolvedFreeze,
    editorialNote: '收录近 90 天内公开可复现、具真实成果的 AI 实践者，所有指标均附原始链接与抓取日期。',
    isDemo: false,
    entries,
    i18n: {
      en: {
        title: `${EN_FULL_MONTHS[m - 1]} ${y} Edition`,
        editorialNote: 'Ranks hands-on AI practitioners with reproducible outputs over the last 90 days. Every metric links to its primary source with a capture date.',
        statusNote: `T-6 frozen draft (window ${periodStart} to ${resolvedFreeze}), pending 90-day re-evaluation, watchlist promotions, and editorial sign-off.`,
      },
    },
  };

  const rankedSet = new Set(entries.map((e) => e.personId));
  const latestWatchlist = watchlists.length > 0 ? [...watchlists].sort((a, b) => a.id.localeCompare(b.id))[watchlists.length - 1] : null;
  const watchlistCandidates = (latestWatchlist?.candidates ?? [])
    .filter((c) => !rankedSet.has(c.personId ?? c.id))
    .map((c) => ({
      id: c.personId ?? c.id,
      name: c.name,
      handle: c.handle,
      estimatedTotal: c.estimatedScore.total,
      estimatedRepro: c.estimatedScore.reproducibility,
      meetsCutoff:
        c.estimatedScore.reproducibility >= RUBRIC_V1_THRESHOLDS.minReproducibility &&
        c.estimatedScore.total >= RUBRIC_V1_THRESHOLDS.minBaseTotal,
    }));

  return { issue, previousIssueId: latest?.id ?? null, watchlistId: latestWatchlist?.id ?? null, watchlistCandidates };
}

export function auditMonthlyIssue({ issue, previousIssue = null, peopleMap, watchlists = [], strictEn = false }) {
  const prevByPerson = new Map((previousIssue?.entries ?? []).map((e) => [e.personId, e]));
  const currIds = new Set(issue.entries.map((e) => e.personId));

  const newEntries = [];
  const rankMoves = [];
  const largeScoreSwings = [];
  const staleEvidenceWarnings = [];
  const missingEnPeople = [];
  const missingEnEntries = [];
  const missingFieldTestTop5 = [];
  const extrapolationFlags = [];
  const tieGroups = [];

  let testedCount = 0;
  let scoredTestedCount = 0;
  let totalRepro = 0;

  issue.entries.forEach((entry, idx) => {
    const person = peopleMap.get(entry.personId);
    const hasFieldTest = Boolean(entry.oliverTested || (person?.oliverNote?.testerName && person?.oliverNote?.sourceUrl));
    if (hasFieldTest) testedCount++;
    if (entry.oliverTested) scoredTestedCount++;
    totalRepro += person?.reproductions?.length ?? 0;

    if (entry.rank <= 5 && !hasFieldTest) {
      missingFieldTestTop5.push({ rank: entry.rank, personId: entry.personId, name: person?.name ?? entry.personId });
    }

    if (!entry.i18n?.en?.oneLineReason) {
      missingEnEntries.push(entry.personId);
    }
    if (person && !hasCompletePersonEn(person)) {
      missingEnPeople.push(entry.personId);
    }

    if (person) {
      const hasFresh = person.evidences.some(
        (ev) => ev.publishedAt >= issue.periodStart && ev.publishedAt <= issue.periodEnd
      );
      if (!hasFresh) {
        staleEvidenceWarnings.push({
          personId: entry.personId,
          latestEvidenceDate: person.evidences.map((ev) => ev.publishedAt).sort().at(-1) ?? null,
        });
      }
    }

    const cNote = entry.scoreNotes?.consistencyNote ?? '';
    if (/样本外推|extrapolat/i.test(cNote) && entry.scores.consistency > 15) {
      extrapolationFlags.push({
        personId: entry.personId,
        consistency: entry.scores.consistency,
        note: cNote,
      });
    }

    if (idx > 0) {
      const prev = issue.entries[idx - 1];
      if (Math.abs(entry.scores.total - prev.scores.total) <= 1e-4) {
        tieGroups.push({
          score: entry.scores.total,
          higher: { rank: prev.rank, personId: prev.personId, R: prev.scores.reproducibility, T: prev.scores.oliverBonus, B: prev.scores.impact, S: prev.scores.consistency },
          lower: { rank: entry.rank, personId: entry.personId, R: entry.scores.reproducibility, T: entry.scores.oliverBonus, B: entry.scores.impact, S: entry.scores.consistency },
          validOrder: compareIssueEntries(prev, entry, peopleMap) >= 0,
        });
      }
    }

    const prevEntry = prevByPerson.get(entry.personId);
    if (previousIssue) {
      if (!prevEntry) {
        newEntries.push({ rank: entry.rank, personId: entry.personId, total: entry.scores.total });
      } else {
        const deltaRank = prevEntry.rank - entry.rank;
        const deltaTotal = round1(entry.scores.total - prevEntry.scores.total);
        rankMoves.push({
          personId: entry.personId,
          prevRank: prevEntry.rank,
          rank: entry.rank,
          deltaRank,
          prevTotal: prevEntry.scores.total,
          total: entry.scores.total,
          deltaTotal,
        });
        if (Math.abs(deltaTotal) >= 10) {
          largeScoreSwings.push({
            personId: entry.personId,
            prevTotal: prevEntry.scores.total,
            total: entry.scores.total,
            deltaTotal,
          });
        }
      }
    }
  });

  const droppedEntries = previousIssue
    ? previousIssue.entries
        .filter((e) => !currIds.has(e.personId))
        .map((e) => ({ prevRank: e.rank, personId: e.personId, prevTotal: e.scores.total }))
    : [];

  const issueEnComplete = hasCompleteIssueEn(issue);
  const testedPct = issue.entries.length > 0 ? Math.round((testedCount / issue.entries.length) * 100) : 0;

  const hardFailures = [];
  if (staleEvidenceWarnings.length > 0) {
    hardFailures.push(`有 ${staleEvidenceWarnings.length} 位实践者在当期 90 天窗口 (${issue.periodStart} ~ ${issue.periodEnd}) 内缺少公开证据`);
  }
  if (strictEn && (!issueEnComplete || missingEnPeople.length > 0 || missingEnEntries.length > 0)) {
    hardFailures.push(`--strict-en 已启用：存在未补齐英文 i18n.en 的条目（月榜完整=${issueEnComplete}，缺失人物=${missingEnPeople.length}，缺失上榜理由=${missingEnEntries.length}）`);
  }
  for (const tg of tieGroups) {
    if (!tg.validOrder) {
      hardFailures.push(`同分 (${tg.score}) 排序违反 Rubric v1.0 Tie-Breaker：#${tg.higher.rank} ${tg.higher.personId} vs #${tg.lower.rank} ${tg.lower.personId}`);
    }
  }

  return {
    issueId: issue.id,
    issueNumber: issue.issueNumber,
    status: issue.status,
    rubricVersion: issue.rubricVersion ?? 'legacy-1.0',
    periodStart: issue.periodStart,
    periodEnd: issue.periodEnd,
    previousIssueId: previousIssue?.id ?? null,
    totalPeople: issue.entries.length,
    testedCount,
    scoredTestedCount,
    testedPct,
    totalRepro,
    watchlistCount: watchlists.length,
    newEntries,
    droppedEntries,
    rankMoves,
    largeScoreSwings,
    staleEvidenceWarnings,
    issueEnComplete,
    missingEnPeople,
    missingEnEntries,
    missingFieldTestTop5,
    extrapolationFlags,
    tieGroups,
    correctionsCount: issue.corrections?.length ?? 0,
    hardFailures,
  };
}

/**
 * Guard against silent rewrites of frozen historical published monthly issues.
 * Any edit to `entries` of a non-latest already-published issue MUST append at least one new `corrections[]` item.
 */
export function detectSilentHistoricalEdits(diffs) {
  const violations = [];
  for (const item of diffs) {
    const { issueId, latestIssueId, before, after } = item;
    if (!before || !after) continue;
    if (issueId === latestIssueId) continue;
    if (before.status !== 'published' || before.isDemo) continue;
    const entriesChanged = JSON.stringify(before.entries) !== JSON.stringify(after.entries);
    if (!entriesChanged) continue;
    const prevCorrLen = before.corrections?.length ?? 0;
    const nextCorrLen = after.corrections?.length ?? 0;
    if (nextCorrLen <= prevCorrLen) {
      violations.push(
        `data/issues/${issueId}.json 已为冻结的历史月榜快照，禁止在未追加 corrections[] 公开勘误记录的情况下静默修改 entries`
      );
    }
  }
  return violations;
}

export function formatAuditMarkdown(report, { linkResults = null, historyViolations = [] } = {}) {
  const lines = [
    `# 月度发榜审计报告 · ${report.issueId}（第 ${String(report.issueNumber).padStart(2, '0')} 期）`,
    '',
    `- 状态：**${report.status}** ｜ 评分标准：**Rubric v${report.rubricVersion}** ｜ 90 天窗口：\`${report.periodStart} ~ ${report.periodEnd}\``,
    `- 规模：上榜 **${report.totalPeople}** 人 ｜ 精选实测档案 **${report.testedCount}/${report.totalPeople} (${report.testedPct}%)**（本期计入 T 分 **${report.scoredTestedCount}** 人）｜ 第三方复现 **${report.totalRepro}** 条 ｜ 勘误记录 **${report.correctionsCount}** 条`,
    `- 双语完整度：月榜页=${report.issueEnComplete ? '完整' : '缺失'} ｜ 缺失人物 EN=${report.missingEnPeople.length} ｜ 缺失理由 EN=${report.missingEnEntries.length}`,
  ];

  if (report.previousIssueId) {
    lines.push(
      '',
      `## 较上期（${report.previousIssueId}）变动`,
      `- 新晋（${report.newEntries.length}）：${report.newEntries.length ? report.newEntries.map((x) => `#${x.rank} ${x.personId} (${x.total})`).join('、') : '无'}`,
      `- 落榜（${report.droppedEntries.length}）：${report.droppedEntries.length ? report.droppedEntries.map((x) => `原 #${x.prevRank} ${x.personId} (${x.prevTotal})`).join('、') : '无'}`
    );
    if (report.largeScoreSwings.length > 0) {
      lines.push(`- **分值大幅异动（≥ ±10 分，须逐条复核）**：`);
      for (const sw of report.largeScoreSwings) {
        lines.push(`  - \`${sw.personId}\`: ${sw.prevTotal} → ${sw.total} (${sw.deltaTotal > 0 ? '+' : ''}${sw.deltaTotal})`);
      }
    }
  }

  if (report.tieGroups.length > 0) {
    lines.push('', '## 同分 Tie-Breaker 核验');
    for (const tg of report.tieGroups) {
      lines.push(
        `- [${tg.validOrder ? 'PASS' : 'FAIL'}] ${tg.score} 分：#${tg.higher.rank} \`${tg.higher.personId}\` (R${tg.higher.R}/T${tg.higher.T}/B${tg.higher.B}/S${tg.higher.S}) > #${tg.lower.rank} \`${tg.lower.personId}\` (R${tg.lower.R}/T${tg.lower.T}/B${tg.lower.B}/S${tg.lower.S})`
      );
    }
  }

  if (report.extrapolationFlags.length > 0) {
    lines.push('', '## 样本外推复核提醒（S > 15 分）');
    for (const f of report.extrapolationFlags) {
      lines.push(`- \`${f.personId}\` (S=${f.consistency}): ${f.note} — 请确认是否满足「跨 ≥ 30 天或 2 个自然月」满分红线`);
    }
  }

  if (report.missingFieldTestTop5.length > 0) {
    lines.push(
      '',
      '## 精选实测优先补齐建议（Top 5）',
      `- ${report.missingFieldTestTop5.map((x) => `#${x.rank} ${x.name} (\`${x.personId}\`)`).join('、')}`
    );
  }

  if (report.missingEnPeople.length > 0 || report.missingEnEntries.length > 0) {
    lines.push('', '## 英文 i18n.en 缺失明细');
    if (report.missingEnPeople.length > 0) lines.push(`- 人物档案缺 EN：${report.missingEnPeople.map((id) => `\`${id}\``).join('、')}`);
    if (report.missingEnEntries.length > 0) lines.push(`- 月榜条目缺 EN：${report.missingEnEntries.map((id) => `\`${id}\``).join('、')}`);
  }

  if (linkResults) {
    lines.push(
      '',
      '## 外链活性巡检',
      `- 巡检总数：${linkResults.total} ｜ 正常：${linkResults.ok} ｜ 反爬/限流（如 X 403/429，需人工抽查）：${linkResults.blocked.length} ｜ 疑似失效（404/网络错）：${linkResults.broken.length}`
    );
    for (const b of linkResults.broken) {
      lines.push(`  - [BROKEN] ${b.status} ${b.url} (${b.owner})`);
    }
  }

  const allFailures = [...report.hardFailures, ...historyViolations];
  lines.push('', allFailures.length === 0 ? '## 审计结论：PASS（满足硬门禁）' : `## 审计结论：BLOCKED（${allFailures.length} 项硬拦截）`);
  for (const err of allFailures) {
    lines.push(`- [FAIL] ${err}`);
  }
  return lines.join('\n');
}
