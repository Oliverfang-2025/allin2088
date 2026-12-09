import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';
import { auditMonthlyIssue, detectSilentHistoricalEdits, formatAuditMarkdown } from './lib/monthly-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(rootDir, 'data');

function parseArgs(argv) {
  let issueId = null;
  let checkLinks = false;
  let strictEn = false;
  let checkHistory = false;
  let baseRef = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check-links') checkLinks = true;
    else if (a === '--strict-en') strictEn = true;
    else if (a === '--check-history') checkHistory = true;
    else if (a === '--base-ref' && argv[i + 1]) baseRef = argv[++i];
    else if (!a.startsWith('--') && !issueId) issueId = a;
  }
  return { issueId, checkLinks, strictEn, checkHistory, baseRef };
}

function tryGit(args) {
  try {
    return execFileSync('git', args, { cwd: rootDir, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function runHistoryImmutabilityCheck(issues, baseRef) {
  const latestIssueId = issues[issues.length - 1]?.id ?? null;
  const ref = baseRef || 'HEAD';
  // Compare working tree + recent commit (if baseRef provided) against ref for all data/issues/*.json
  const diffs = [];
  for (const iss of issues) {
    const relPath = `data/issues/${iss.id}.json`;
    const prevRaw = tryGit(['show', `${ref}:${relPath}`]);
    if (!prevRaw) continue;
    try {
      const before = JSON.parse(prevRaw);
      diffs.push({ issueId: iss.id, latestIssueId, before, after: iss });
    } catch {
      // Ignore unparseable historical ref
    }
  }
  return detectSilentHistoricalEdits(diffs);
}

async function probeUrl(url) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; allin2088-audit/1.0)' };
  for (const method of ['HEAD', 'GET']) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(url, { method, redirect: 'follow', headers, signal: controller.signal });
      clearTimeout(timer);
      if (res.status >= 200 && res.status < 400) return { kind: 'ok', status: res.status };
      if (method === 'HEAD' && (res.status === 405 || res.status === 403 || res.status === 400)) continue;
      if (res.status === 403 || res.status === 429 || res.status === 999) return { kind: 'blocked', status: res.status };
      return { kind: 'broken', status: res.status };
    } catch (err) {
      clearTimeout(timer);
      if (method === 'HEAD') continue;
      return { kind: 'broken', status: err instanceof Error ? err.name : 'error' };
    }
  }
  return { kind: 'blocked', status: 403 };
}

async function checkExternalLinks(issue, peopleMap) {
  const targets = [];
  const seen = new Set();
  for (const e of issue.entries) {
    const p = peopleMap.get(e.personId);
    if (!p) continue;
    for (const ev of p.evidences ?? []) {
      if (!seen.has(ev.url)) {
        seen.add(ev.url);
        targets.push({ url: ev.url, owner: `${p.id}/${ev.id}` });
      }
    }
    if (p.oliverNote?.sourceUrl && !seen.has(p.oliverNote.sourceUrl)) {
      seen.add(p.oliverNote.sourceUrl);
      targets.push({ url: p.oliverNote.sourceUrl, owner: `${p.id}/oliverNote` });
    }
  }

  let ok = 0;
  const blocked = [];
  const broken = [];
  const concurrency = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const item = targets[cursor++];
      const res = await probeUrl(item.url);
      if (res.kind === 'ok') ok++;
      else if (res.kind === 'blocked') blocked.push({ ...item, status: res.status });
      else broken.push({ ...item, status: res.status });
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
  return { total: targets.length, ok, blocked, broken };
}

async function main() {
  const { issueId, checkLinks, strictEn, checkHistory, baseRef } = parseArgs(process.argv.slice(2));
  const validation = validateAllData(dataDir);
  if (!validation.ok) {
    console.error('[AUDIT FAILED] 数据 Schema 校验未通过：\n' + validation.errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }

  const { issues, peopleMap, watchlists } = validation.data;
  const targetIdx = issueId ? issues.findIndex((i) => i.id === issueId) : issues.length - 1;
  if (targetIdx < 0) {
    console.error(`[AUDIT FAILED] 未找到月榜期号 "${issueId}"`);
    process.exit(1);
  }

  const targetIssue = issues[targetIdx];
  const prevIssue = targetIdx > 0 ? issues[targetIdx - 1] : null;
  const report = auditMonthlyIssue({
    issue: targetIssue,
    previousIssue: prevIssue,
    peopleMap,
    watchlists,
    strictEn,
  });

  const historyViolations = checkHistory || baseRef ? runHistoryImmutabilityCheck(issues, baseRef) : [];
  const linkResults = checkLinks ? await checkExternalLinks(targetIssue, peopleMap) : null;

  console.log(formatAuditMarkdown(report, { linkResults, historyViolations }));

  if (report.hardFailures.length > 0 || historyViolations.length > 0) {
    process.exit(1);
  }
}

main();
