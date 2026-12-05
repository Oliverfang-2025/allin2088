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

const latestIssue = baseline.data.issues[baseline.data.issues.length - 1];
const latestIssueId = latestIssue.id;
const latestIssueNumber = latestIssue.issueNumber;
const firstPersonId = latestIssue.entries[0].personId;

function nextMonthId(issueId) {
  const [y, m] = issueId.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}
const dynamicNextIssueId = nextMonthId(latestIssueId);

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
  {
    name: '9. 未知多余字段被 strict 模式拦截',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.unexpectedExtraField = 'typo';
      });
    },
    expectSubstring: 'Unrecognized key',
  },
  {
    name: '10. 文件名与内部 id 不一致',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.id = 'wrong-id-name';
      });
    },
    expectSubstring: '与内部 id (wrong-id-name) 不一致',
  },
  {
    name: '11. oliverTested=true 但 oliverBonus 小于 1',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.oliverNote = {
          testedAt: '2026-12-05',
          projectContext: '本地测试项目复现验证',
          verdict: '跑通核心流程。',
          notes: '按原帖步骤在真实仓库里复现并完成验证。',
        };
      });
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[0].oliverTested = true;
        issue.entries[0].scores.oliverBonus = 0.5;
        issue.entries[0].scores.total =
          Math.round(
            (issue.entries[0].scores.reproducibility +
              issue.entries[0].scores.impact +
              issue.entries[0].scores.consistency +
              0.5) *
              10
          ) / 10;
      });
    },
    expectSubstring: 'oliverBonus 必须介于 1–10',
  },
  {
    name: '12. oliverTested=true 但人物档案缺少 oliverNote',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.oliverNote = null;
      });
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.entries[0].oliverTested = true;
        issue.entries[0].scores.oliverBonus = 10;
        issue.entries[0].scores.total =
          Math.round(
            (issue.entries[0].scores.reproducibility +
              issue.entries[0].scores.impact +
              issue.entries[0].scores.consistency +
              10) *
              10
          ) / 10;
      });
    },
    expectSubstring: '缺少 oliverNote 实测记录',
  },
  {
    name: '13. oliverNote.targetEvidenceId 引用不存在的证据编号',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.oliverNote = {
          testedAt: '2026-12-05',
          projectContext: '本地测试项目复现验证',
          targetEvidenceId: 'EV-99',
          verdict: '跑通核心流程。',
          notes: '按原帖步骤在真实仓库里复现并完成验证。',
        };
      });
    },
    expectSubstring: '引用的证据 EV-99 不在该实践者 evidences 列表中',
  },
  {
    name: '14. 月榜 periodStart 晚于 periodEnd',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'issues', `${latestIssueId}.json`), (issue) => {
        issue.periodStart = '2026-12-20';
        issue.periodEnd = '2026-12-05';
      });
    },
    expectSubstring: '开始日期晚于结束日期',
  },
  {
    name: '15. 多期月榜 issueNumber 未严格递增',
    mutate: (dir) => {
      const src = path.join(dir, 'issues', `${latestIssueId}.json`);
      const next = JSON.parse(fs.readFileSync(src, 'utf-8'));
      next.id = dynamicNextIssueId;
      next.title = `${dynamicNextIssueId} 月榜`;
      // Intentionally keep same issueNumber
      fs.writeFileSync(
        path.join(dir, 'issues', `${dynamicNextIssueId}.json`),
        JSON.stringify(next, null, 2),
        'utf-8'
      );
    },
    expectSubstring: `期号 ${latestIssueNumber} 重复`,
  },
  {
    name: '16. 非示例月榜引用 isDemo=true 的示例人物',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.isDemo = true;
      });
    },
    expectSubstring: '不得引用示例人物',
  },
  {
    name: '17. 已正式发布月榜却仍开启 draft 状态横幅',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'site.json'), (s) => {
        s.statusBanner.enabled = true;
        s.statusBanner.tone = 'draft';
      });
    },
    expectSubstring: '不得继续开启 tone="draft" 的顶部横幅',
  },
  {
    name: '18. metricsNote 标注未获取但 bookmarks 填了 0 冒充',
    mutate: (dir) => {
      mutateJson(path.join(dir, 'people', `${firstPersonId}.json`), (p) => {
        p.evidences[0].bookmarks = 0;
        p.evidences[0].metricsNote = '收藏数未获取';
      });
    },
    expectSubstring: 'bookmarks/stars 必须填 null，不得用 0 冒充',
  },
  {
    name: '19. 周观察名单 estimatedScore.total 算术不符',
    mutate: (dir) => {
      const wlDir = path.join(dir, 'watchlist');
      fs.mkdirSync(wlDir, { recursive: true });
      fs.writeFileSync(
        path.join(wlDir, '2026-w50.json'),
        JSON.stringify(
          {
            id: '2026-w50',
            weekLabel: '2026 年第 50 周',
            publishedAt: '2026-12-10',
            windowStart: '2026-12-03',
            windowEnd: '2026-12-10',
            editorialNote: '本周观察名单追踪近期公开可复现的新晋实践者。',
            isDemo: false,
            candidates: [
              {
                id: 'newcomer',
                name: 'Newcomer',
                handle: '@newcomer',
                platform: 'X',
                profileUrl: 'https://x.com/newcomer',
                focusAreas: ['Agent Eval'],
                reason: '给出完整评测脚本与前后对比数据，继续观察持续产出。',
                estimatedScore: {
                  reproducibility: 25,
                  impact: 15,
                  consistency: 10,
                  total: 60,
                },
                recentEvidence: {
                  title: '评测脚本实战',
                  url: 'https://x.com/newcomer/status/1',
                  platform: 'X',
                  publishedAt: '2026-12-08',
                  bookmarks: null,
                },
              },
            ],
          },
          null,
          2
        ),
        'utf-8'
      );
    },
    expectSubstring: '预估总分 (60) 与分项之和 (50) 不一致',
  },
  {
    name: '20. 周观察名单 windowStart 晚于 windowEnd',
    mutate: (dir) => {
      const wlDir = path.join(dir, 'watchlist');
      fs.mkdirSync(wlDir, { recursive: true });
      fs.writeFileSync(
        path.join(wlDir, '2026-w50.json'),
        JSON.stringify(
          {
            id: '2026-w50',
            weekLabel: '2026 年第 50 周',
            publishedAt: '2026-12-10',
            windowStart: '2026-12-12',
            windowEnd: '2026-12-10',
            editorialNote: '本周观察名单追踪近期公开可复现的新晋实践者。',
            isDemo: false,
            candidates: [
              {
                id: 'newcomer',
                name: 'Newcomer',
                handle: '@newcomer',
                platform: 'X',
                profileUrl: 'https://x.com/newcomer',
                focusAreas: ['Agent Eval'],
                reason: '给出完整评测脚本与前后对比数据，继续观察持续产出。',
                estimatedScore: {
                  reproducibility: 25,
                  impact: 15,
                  consistency: 10,
                  total: 50,
                },
                recentEvidence: {
                  title: '评测脚本实战',
                  url: 'https://x.com/newcomer/status/1',
                  platform: 'X',
                  publishedAt: '2026-12-08',
                  bookmarks: null,
                },
              },
            ],
          },
          null,
          2
        ),
        'utf-8'
      );
    },
    expectSubstring: '开始日期晚于结束日期',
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
