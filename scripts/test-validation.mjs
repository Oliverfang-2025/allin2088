import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const sourceDataDir = path.join(rootDir, 'data');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function mutateJson(filePath, mutator) {
  const obj = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  mutator(obj);
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2), 'utf-8');
}

const baseline = validateAllData(sourceDataDir);
if (!baseline.ok) {
  console.error('基线数据未通过校验，无法执行负向测试：', baseline.errors);
  process.exit(1);
}

const latestIssueId = baseline.data.issues[baseline.data.issues.length - 1].id;
const firstPersonId = baseline.data.issues[baseline.data.issues.length - 1].entries[0].personId;

const cases = [
  {
    name: '1. 缺少必填字段（删除实践者 bio）',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        delete p.bio;
      });
    },
    expectSubstring: '[bio]',
  },
  {
    name: '2. 非法 URL 格式（证据链接缺少协议）',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.evidences[0].url = 'not-a-valid-url';
      });
    },
    expectSubstring: 'evidences.0.url',
  },
  {
    name: '3. 可复现分超出 40 上限',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[0].scores.reproducibility = 42;
        issue.entries[0].scores.total = 92;
      });
    },
    expectSubstring: '不能大于 40',
  },
  {
    name: '4. R1+R2+R3 子项之和与可复现总分不符',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[0].scores.r1Copyable = 10;
      });
    },
    expectSubstring: '与 R1+R2+R3',
  },
  {
    name: '5. 未实测却给了 Oliver 加分',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        const untested = issue.entries.find((e) => !e.oliverTested);
        untested.scores.oliverBonus = 5;
        untested.scores.total = Math.round((untested.scores.total + 5) * 10) / 10;
      });
    },
    expectSubstring: 'oliverTested 为 false 时，oliverBonus 必须为 0',
  },
  {
    name: '6. 总分与四项之和算术不符',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[0].scores.total = 99.9;
      });
    },
    expectSubstring: '总分 (99.9) 与分项之和',
  },
  {
    name: '7. 引用不存在的 personId',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[issue.entries.length - 1].personId = 'ghost-person-404';
      });
    },
    expectSubstring: 'ghost-person-404',
  },
  {
    name: '8. 排名与总分顺序冲突（后一名总分高于前一名）',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        const tmp = issue.entries[0].scores;
        issue.entries[0].scores = issue.entries[1].scores;
        issue.entries[1].scores = tmp;
        const t2 = issue.entries[0].oliverTested;
        issue.entries[0].oliverTested = issue.entries[1].oliverTested;
        issue.entries[1].oliverTested = t2;
      });
    },
    expectSubstring: '排名与总分顺序冲突',
  },
];

let failedCount = 0;

for (const tc of cases) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'allin2088-valtest-'));
  const tempData = path.join(tempRoot, 'data');
  try {
    copyDir(sourceDataDir, tempData);
    tc.mutate(tempData);
    const res = validateAllData(tempData);
    const matched = !res.ok && res.errors.some((e) => e.includes(tc.expectSubstring));
    if (matched) {
      console.log(`  [PASS] ${tc.name}`);
    } else {
      failedCount++;
      console.error(`  [FAIL] ${tc.name}`);
      console.error(`         期望包含: ${tc.expectSubstring}`);
      console.error(`         实际结果: ok=${res.ok}, errors=${JSON.stringify(res.errors)}`);
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

if (failedCount > 0) {
  console.error(`\n负向校验测试失败：${failedCount}/${cases.length} 项未按预期拦截。`);
  process.exit(1);
}

console.log(`\n[ALL ${cases.length}/${cases.length} NEGATIVE VALIDATION TESTS PASSED] 数据防错护栏全部生效。\n`);
