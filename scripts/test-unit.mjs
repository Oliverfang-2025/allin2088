import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { round1, validateAllData } from './lib/validate-core.mjs';
import { importRankingData } from './import-ranking-data.mjs';
import { buildSchemaSnapshot } from './print-schema.mjs';
import { lintRepo } from './lint-repo.mjs';
import { formatWatchlistEvidenceMetric } from './lib/format-core.mjs';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeUpstreamFixture(sourceDir, issueId, extra = {}) {
  fs.mkdirSync(path.join(sourceDir, 'profiles'), { recursive: true });
  const ranking = {
    schemaVersion: '1.0.0',
    generatedAt: `${issueId}-15T10:00:00+13:00`,
    generatedAtZone: 'Pacific/Auckland',
    status: 'draft',
    issue: {
      id: issueId,
      title: `${issueId} AI实践榜（草稿）`,
    },
    people: [
      {
        rank: 1,
        handle: 'AliceDev',
        displayName: 'Alice',
        tags: ['Coding Agents', 'Evals'],
        oneLiner: '公开可复现的 agent 评测脚本与真实前后对比数据。',
        isBenchmark: true,
        oliverTested: Boolean(extra.oliverTested),
        oliverTestNote: extra.oliverTestNote,
        platforms: [{ name: 'X', handle: '@AliceDev', url: 'https://x.com/AliceDev' }],
        copyablePrompt: { title: 'Audit Prompt', url: 'https://x.com/AliceDev/status/100' },
        featuredWorks: [
          {
            title: 'Agent 评测开源脚本',
            url: 'https://x.com/AliceDev/status/100',
            kind: 'x_post',
            publishedAt: `${issueId}-10`,
            bookmarks: 12500,
            stars: null,
          },
        ],
        reproductions: [
          {
            title: '社区复现：token 下降 30%',
            url: 'https://x.com/bob/status/200',
            publishedAt: `${issueId}-12`,
            bookmarks: null,
          },
        ],
        scores: {
          R1_copyable: 15,
          R2_data: 10,
          R3_thirdParty: 10,
          R: 35,
          B: 20,
          S: 15,
          T: extra.oliverTested ? 10 : 0,
          total: extra.oliverTested ? 80 : 70,
          benefitNote: 'X 实践帖收藏 12,500',
          consistencyNote: '近 90 天持续产出 8 条',
        },
      },
    ],
  };

  fs.writeFileSync(path.join(sourceDir, 'ranking.json'), JSON.stringify(ranking, null, 2), 'utf-8');
  if (extra.withProfileSnippet !== false) {
    fs.writeFileSync(
      path.join(sourceDir, 'profiles', 'AliceDev.md'),
      `# Alice\n\n## 可复制的提示词或代码\n\n### 核心评测提示词\n来源：https://x.com/AliceDev/status/100\n\n\`\`\`text\nRun blinded ablation eval.\n\`\`\`\n`,
      'utf-8'
    );
  }
}

test('round1 rounds floating point sums cleanly to 1 decimal place', () => {
  assert.equal(round1(10.1 + 20.2), 30.3);
  assert.equal(round1(15.25), 15.3);
  assert.equal(round1(40), 40);
});

test('buildSchemaSnapshot exposes all 4 data contracts from live Zod schemas', () => {
  const snap = buildSchemaSnapshot();
  assert.deepEqual(Object.keys(snap.files).sort(), [
    'data/issues/YYYY-MM.json',
    'data/people/<id>.json',
    'data/site.json',
    'data/watchlist/YYYY-wWW.json',
  ]);
  assert.equal(snap.files['data/people/<id>.json'].additionalProperties, false);
  assert.equal(snap.files['data/site.json'].properties.scoring.properties.maxTotal.const, 100);
});

test('importRankingData incremental mode preserves history, oliverNote, snippets, and increments issueNumber', () => {
  const tmp = makeTempDir('allin2088-import-inc-');
  const src1 = path.join(tmp, 'src1');
  const src2 = path.join(tmp, 'src2');
  const dataDir = path.join(tmp, 'data');

  try {
    makeUpstreamFixture(src1, '2026-12', {
      oliverTested: true,
      oliverTestNote: '在真实仓库上完整跑通并验证指标提升明显。',
    });
    const res1 = importRankingData({ sourceDir: src1, dataDir, cleanMode: false });
    assert.equal(res1.issueNumber, 1);
    assert.equal(res1.totalSnippets, 1);

    // Second month import without profile markdown and without upstream oliverTestNote
    makeUpstreamFixture(src2, '2027-01', {
      oliverTested: true,
      withProfileSnippet: false,
    });
    const res2 = importRankingData({ sourceDir: src2, dataDir, cleanMode: false });
    assert.equal(res2.issueNumber, 2);
    assert.equal(res2.totalSnippets, 1, 'should preserve existing promptSnippets when upstream profile lacks them');

    const validation = validateAllData(dataDir);
    assert.equal(validation.ok, true, `unexpected errors: ${validation.errors.join('; ')}`);
    assert.equal(validation.data.issues.length, 2, 'historical issue 2026-12 must be preserved');
    assert.ok(validation.data.peopleMap.get('alicedev').oliverNote, 'existing oliverNote must be preserved');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('importRankingData --clean removes historical issues and resets issueNumber to 1', () => {
  const tmp = makeTempDir('allin2088-import-clean-');
  const src1 = path.join(tmp, 'src1');
  const src2 = path.join(tmp, 'src2');
  const dataDir = path.join(tmp, 'data');

  try {
    makeUpstreamFixture(src1, '2026-12');
    importRankingData({ sourceDir: src1, dataDir, cleanMode: false });

    makeUpstreamFixture(src2, '2027-01');
    const res2 = importRankingData({ sourceDir: src2, dataDir, cleanMode: true });
    assert.equal(res2.issueNumber, 1);

    const validation = validateAllData(dataDir);
    assert.equal(validation.ok, true);
    assert.equal(validation.data.issues.length, 1);
    assert.equal(validation.data.issues[0].id, '2027-01');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('lintRepo rejects untyped .mjs files under src/ and broken markdown links', () => {
  const tmp = makeTempDir('allin2088-lint-test-');
  try {
    fs.mkdirSync(path.join(tmp, 'src/lib'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src/lib/untyped-helper.mjs'), 'export const x = 1;\n', 'utf-8');
    fs.writeFileSync(path.join(tmp, 'README.md'), 'See [missing](./docs/MISSING.md)\n', 'utf-8');

    const res = lintRepo(tmp);
    assert.equal(res.ok, false);
    assert.ok(
      res.errors.some((e) => e.includes('src/lib/untyped-helper.mjs') && e.includes('禁止放置无类型 JS 模块')),
      `expected untyped src/*.mjs error, got: ${res.errors.join('; ')}`
    );
    assert.ok(
      res.errors.some((e) => e.includes('失效的相对链接')),
      `expected broken markdown link error, got: ${res.errors.join('; ')}`
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('formatWatchlistEvidenceMetric handles stars fallback, zero values, custom labels, and missing metrics', () => {
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: null, stars: 3400 }), 'Stars 3,400');
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: null, stars: 0 }), 'Stars 0');
  assert.equal(
    formatWatchlistEvidenceMetric({ bookmarks: null, stars: 3400, metricLabel: 'GitHub Stars' }),
    'GitHub Stars 3,400'
  );
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: 1250, stars: 3400 }), '收藏 1,250');
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: 0, stars: 3400 }), '收藏 0');
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: null, stars: null }), '收藏 未获取');
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: null }), '收藏 未获取');
});
