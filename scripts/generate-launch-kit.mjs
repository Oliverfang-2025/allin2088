import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';
import { buildMonthlyLaunchKit } from './lib/launch-kit-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');

const args = process.argv.slice(2);
const outFlag = args.find((a) => a.startsWith('--out='));
const issueArg = args.find((a) => !a.startsWith('--'));

const res = validateAllData(dataDir);
if (!res.ok || !res.data) {
  console.error('数据校验失败，无法生成发榜宣发包:\n' + res.errors.join('\n'));
  process.exit(1);
}

const { site, issues, peopleMap, models } = res.data;
const issue = issueArg ? issues.find((i) => i.id === issueArg) : issues[issues.length - 1];
if (!issue) {
  console.error(`未找到期号 ${issueArg}，可用期号: ${issues.map((i) => i.id).join(', ')}`);
  process.exit(1);
}

const markdown = buildMonthlyLaunchKit({ site, issue, peopleMap, models });
if (outFlag) {
  const outPath = path.resolve(rootDir, outFlag.slice('--out='.length));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, markdown, 'utf-8');
  console.log(`[LAUNCH KIT GENERATED] ${issue.id} -> ${outPath}`);
} else {
  process.stdout.write(markdown);
}
