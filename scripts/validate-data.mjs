import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(rootDir, 'data');
const result = validateAllData(targetDir);

if (!result.ok) {
  console.error(`\n[DATA VALIDATION FAILED] 共发现 ${result.errors.length} 处数据错误 (${targetDir}):\n`);
  for (const err of result.errors) console.error(`  - ${err}`);
  console.error('\n构建已中止。请运行 npm run schema 或查看 scripts/lib/validate-core.mjs 修复数据后重试。\n');
  process.exit(1);
}

const { people, issues, watchlists, site, models, digest } = result.data;
const latest = issues[issues.length - 1];
const wlText = watchlists.length
  ? `周观察 ${watchlists.length} 期（最新 ${watchlists[watchlists.length - 1].id}）`
  : '周观察 0 期（待发布）';
const extra = [
  models ? `模型榜 ${models.entries.length} 个（${models.capturedDate}）` : null,
  digest ? `精选动态 ${digest.items.length} 条（${digest.capturedDate}）` : null,
].filter(Boolean);
console.log(`[DATA VALIDATION PASSED] ${site.siteName} | 实践者 ${people.length} 人 | 月榜 ${issues.length} 期（最新 ${latest.id} · ${latest.status}）| ${wlText}${extra.length ? ` | ${extra.join(' | ')}` : ''}`);
