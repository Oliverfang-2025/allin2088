import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';
import { buildScaffoldIssue } from './lib/monthly-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(rootDir, 'data');

function parseArgs(argv) {
  let issueId = null;
  let freezeDate = null;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--freeze' && argv[i + 1]) {
      freezeDate = argv[++i];
    } else if (!arg.startsWith('--') && !issueId) {
      issueId = arg;
    }
  }
  return { issueId, freezeDate, dryRun };
}

const { issueId, freezeDate, dryRun } = parseArgs(process.argv.slice(2));
if (!issueId) {
  console.error('用法：npm run issue:scaffold -- YYYY-MM [--freeze YYYY-MM-DD] [--dry-run]');
  process.exit(1);
}

const baseline = validateAllData(dataDir);
if (!baseline.ok) {
  console.error('[SCAFFOLD ABORTED] 现有数据校验未通过，请先修复：\n' + baseline.errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

try {
  const { issue, previousIssueId, watchlistId, watchlistCandidates } = buildScaffoldIssue({
    issueId,
    existingIssues: baseline.data.issues,
    watchlists: baseline.data.watchlists,
    freezeDate,
  });

  const targetPath = path.join(dataDir, 'issues', `${issueId}.json`);
  if (!dryRun) {
    fs.writeFileSync(targetPath, JSON.stringify(issue, null, 2) + '\n', 'utf-8');
  }

  console.log(
    `[SCAFFOLD ${dryRun ? 'DRY-RUN' : 'CREATED'}] 期号=${issue.id} (第 ${issue.issueNumber} 期 · ${issue.status} · Rubric v${issue.rubricVersion})`
  );
  console.log(`  90 天窗口：${issue.periodStart} ~ ${issue.periodEnd} ｜ 计划发布日：${issue.publishedAt}`);
  console.log(`  继承上期 (${previousIssueId ?? '无'}) 待滚动复核实践者：${issue.entries.length} 人`);
  if (watchlistId) {
    const ready = watchlistCandidates.filter((c) => c.meetsCutoff);
    console.log(`  最新观察池 (${watchlistId}) 候选人：${watchlistCandidates.length} 人（达到门槛线可审转正：${ready.length} 人）`);
    for (const c of ready) {
      console.log(`    - ${c.name} (${c.handle}) 预估 R=${c.estimatedRepro} / 基础总分=${c.estimatedTotal}`);
    }
  } else {
    console.log('  观察池：当前无 Watchlist 数据（建议每周持续维护 data/watchlist/）。');
  }
  console.log(dryRun ? '  (--dry-run 未写入文件)' : `  已写入：data/issues/${issueId}.json`);
} catch (err) {
  console.error(`[SCAFFOLD FAILED] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
