import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  hasCompleteIssueEn,
  hasCompletePersonEn,
  resolvePersonTopicSlugs,
  round1,
  validateAllData,
} from './lib/validate-core.mjs';
import { importRankingData } from './import-ranking-data.mjs';
import { buildSchemaSnapshot } from './print-schema.mjs';
import { lintRepo } from './lint-repo.mjs';
import { formatWatchlistEvidenceMetric, nextMonthId } from './lib/format-core.mjs';
import {
  buildDigestDataset,
  buildModelsDataset,
  parseCnHfModels,
  parseCsv,
  parseRssOrAtom,
} from './lib/sync-core.mjs';
import { digestSchema, modelsLeaderboardSchema, siteSchema } from './lib/validate-core.mjs';
import {
  classifyUrlAccess,
  resolveChinaModelDirectLink,
  resolveCnHfModelMirror,
} from './lib/access-core.mjs';
import { buildIndexNowPayload, extractSitemapUrls } from './notify-indexnow.mjs';
import {
  extractReferrerHost,
  getShanghaiDate,
  getShanghaiDateOffset,
  isAllowedVisitOrigin,
  isLikelyBot,
  normalizeAnalyticsPath,
  normalizeCount,
  normalizeEventPayload,
} from './lib/visits-core.mjs';
import {
  buildFeaturedComparePresets,
  buildModelRelationsMap,
  compareEciConfidence,
  computeBlendedPrice,
  computeParetoFrontier,
  estimateMonthlyCost,
} from './lib/models-core.mjs';
import {
  buildModelBadgeSvg,
  buildPersonBadgeSvg,
  estimateBadgeTextWidth,
} from './lib/badge-core.mjs';
import { buildMonthlyLaunchKit } from './lib/launch-kit-core.mjs';
import {
  CAMERA_PRESETS,
  hitTestProjectedNodes,
  layoutScoreNodes,
  normalizeScorePoint,
  projectPoint,
  shortestAngleDelta,
} from './lib/score-space-core.mjs';
import {
  auditMonthlyIssue,
  buildScaffoldIssue,
  defaultFreezeDateForIssue,
  detectSilentHistoricalEdits,
  formatAuditMarkdown,
  parseGitHubRepoUrl,
} from './lib/monthly-core.mjs';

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

test('buildSchemaSnapshot exposes all 6 data contracts from live Zod schemas', () => {
  const snap = buildSchemaSnapshot();
  assert.deepEqual(Object.keys(snap.files).sort(), [
    'data/digest.json',
    'data/issues/YYYY-MM.json',
    'data/models.json',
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
      oliverTestNote: {
        testedAt: '2026-12-05',
        testerName: 'Simon Willison',
        testerHandle: '@simonw',
        testerPlatform: 'X',
        sourceUrl: 'https://x.com/simonw/status/999001',
        cnDirectUrl: 'https://www.infoq.cn/article/test-repro',
        projectContext: '真实生产仓库复现验证',
        verdict: '博主实测跑通并验证指标提升明显。',
        notes: '在真实仓库上完整跑通并验证指标提升明显。',
      },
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
    const savedNote = validation.data.peopleMap.get('alicedev').oliverNote;
    assert.ok(savedNote, 'existing oliverNote must be preserved');
    assert.equal(savedNote.testerHandle, '@simonw');
    assert.equal(savedNote.sourceUrl, 'https://x.com/simonw/status/999001');
    assert.equal(savedNote.cnDirectUrl, 'https://www.infoq.cn/article/test-repro');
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
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: 1250, stars: null }, 'en'), 'Bookmarks 1,250');
  assert.equal(formatWatchlistEvidenceMetric({ bookmarks: null, stars: null }, 'en'), 'Bookmarks N/A');
});

test('importRankingData incremental mode preserves i18n.en across person/evidences/reproductions/snippets/issues and site topics/seo', () => {
  const tmp = makeTempDir('allin2088-import-i18n-');
  const src1 = path.join(tmp, 'src1');
  const src2 = path.join(tmp, 'src2');
  const dataDir = path.join(tmp, 'data');

  try {
    makeUpstreamFixture(src1, '2026-12');
    importRankingData({ sourceDir: src1, dataDir, cleanMode: false });

    // Inject bilingual fields, site topics & seo verification
    const sitePath = path.join(dataDir, 'site.json');
    const siteJson = JSON.parse(fs.readFileSync(sitePath, 'utf-8'));
    siteJson.taglineEn = 'Monthly hands-on AI practitioners index.';
    siteJson.seo = { googleSiteVerification: 'test-token-123' };
    siteJson.topics = [
      {
        slug: 'coding-agents',
        name: 'Coding Agents',
        nameEn: 'Coding Agents',
        description: '测试主题中文描述至少十个字。',
        descriptionEn: 'Curated coding agents builders topic.',
        matchKeywords: ['Coding Agents'],
      },
    ];
    fs.writeFileSync(sitePath, JSON.stringify(siteJson, null, 2));

    const personPath = path.join(dataDir, 'people/alicedev.json');
    const personJson = JSON.parse(fs.readFileSync(personPath, 'utf-8'));
    personJson.i18n = {
      en: {
        name: 'Alice Dev',
        bio: 'Builds reproducible agent evaluation scripts with real metrics.',
        focusAreas: ['Coding Agents', 'Evals'],
        copyablePromptTitle: 'Audit Prompt EN',
      },
    };
    personJson.evidences[0].i18n = { en: { title: 'Open-source agent eval script' } };
    personJson.reproductions[0].i18n = { en: { title: 'Community repro: -30% tokens' } };
    personJson.promptSnippets[0].i18n = { en: { title: 'Core Eval Prompt' } };
    fs.writeFileSync(personPath, JSON.stringify(personJson, null, 2));

    const issuePath = path.join(dataDir, 'issues/2026-12.json');
    const issueJson = JSON.parse(fs.readFileSync(issuePath, 'utf-8'));
    issueJson.i18n = {
      en: {
        title: 'December 2026 Edition',
        editorialNote: 'Hands-on AI practitioners ranked by public reproducible evidence.',
      },
    };
    issueJson.entries[0].i18n = { en: { oneLineReason: 'Published reproducible agent evals with metrics.' } };
    fs.writeFileSync(issuePath, JSON.stringify(issueJson, null, 2));

    // Re-import same month 2026-12 incrementally -> must preserve all i18n.en and site.topics/seo
    makeUpstreamFixture(src2, '2026-12');
    importRankingData({ sourceDir: src2, dataDir, cleanMode: false });

    const validation = validateAllData(dataDir);
    assert.equal(validation.ok, true, validation.errors.join('; '));
    const rePerson = validation.data.peopleMap.get('alicedev');
    const reIssue = validation.data.issues[0];
    assert.equal(hasCompletePersonEn(rePerson), true);
    assert.equal(hasCompleteIssueEn(reIssue), true);
    assert.equal(validation.data.site.seo?.googleSiteVerification, 'test-token-123');
    assert.deepEqual(resolvePersonTopicSlugs(rePerson, validation.data.site.topics), ['coding-agents']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('sync-core parseCsv and buildModelsDataset join Epoch ECI with OpenRouter pricing and skip variants', () => {
  const csv = [
    'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group',
    '"Alpha, v1",Alpha Pro,170.5,168.0,173.0,2026-11-18,OpenAI,United States of America,API access,Closed weights',
    'Beta Open,Beta Open,165.2,162.5,168.1,2026-11-10,DeepSeek,China,Open weights (unrestricted),Open weights',
    'Gamma Unpriced,Gamma Unpriced,160.0,,,bad-date,LabX,France,API access,Closed weights',
  ].join('\n');
  assert.equal(parseCsv(csv)[1][0], 'Alpha, v1');

  const orPayload = {
    data: [
      { id: 'openai/alpha-pro:free', name: 'OpenAI: Alpha Pro (free)', pricing: { prompt: '0', completion: '0' }, context_length: 128000 },
      { id: 'openai/alpha-pro', name: 'OpenAI: Alpha Pro', pricing: { prompt: '0.000003', completion: '0.000015' }, context_length: 1000000 },
      { id: 'deepseek/beta-open', name: 'DeepSeek: Beta Open', pricing: { prompt: '0.0000005', completion: '0.000002' }, context_length: 256000 },
    ],
  };

  const ds = buildModelsDataset(csv, orPayload, '2026-12-08T12:00:00Z');
  assert.equal(modelsLeaderboardSchema.safeParse(ds).success, true);
  assert.equal(ds.stats.totalModels, 3);
  assert.equal(ds.stats.openWeightsCount, 1);
  assert.equal(ds.stats.pricedCount, 2);
  assert.equal(ds.stats.chineseLabCount, 1);
  assert.equal(ds.entries[0].inputPricePerM, 3);
  assert.equal(ds.entries[0].outputPricePerM, 15);
  assert.equal(ds.entries[0].openRouterId, 'openai/alpha-pro');
  assert.equal(ds.entries[1].isOpenWeights, true);
  assert.equal(ds.entries[2].releaseDate, null);
  assert.equal(ds.entries[2].inputPricePerM, null);
});

test('sync-core parseRssOrAtom and buildDigestDataset enforce AI filter, dedupe, [CHECK] scrub, and date order', () => {
  const srcA = { id: 'openai', name: 'OpenAI', nameEn: 'OpenAI', url: 'https://openai.com/', feedUrl: 'https://openai.com/news/rss.xml', defaultCategory: 'models', lang: 'en', weight: 10, aiFilter: false };
  const srcB = { id: 'cloudflare', name: 'Cloudflare', nameEn: 'Cloudflare', url: 'https://blog.cloudflare.com/', feedUrl: 'https://blog.cloudflare.com/rss/', defaultCategory: 'engineering', lang: 'en', weight: 8, aiFilter: true };

  const rssXml = `<rss><channel>
    <item><title><![CDATA[New LLM Agent Release [CHECK]]]></title><link>https://openai.com/index/a?utm_source=x</link><pubDate>Tue, 08 Dec 2026 08:00:00 GMT</pubDate><description><![CDATA[<p>Details about &amp; coding agent evals.</p>]]></description></item>
    <item><title>Duplicate Link</title><link>https://openai.com/index/a</link><pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate><description>Dup</description></item>
  </channel></rss>`;
  const atomXml = `<feed>
    <entry><title>BGP Routing Update</title><link rel="alternate" href="https://blog.cloudflare.com/bgp"/><updated>2026-12-08T01:00:00Z</updated><summary>Pure networking and edge routing improvements.</summary></entry>
    <entry><title>AI Inference on Workers</title><link rel="alternate" href="https://blog.cloudflare.com/ai-workers"/><updated>2026-12-07T01:00:00Z</updated><summary>Faster LLM inference benchmarks.</summary></entry>
  </feed>`;

  const ds = buildDigestDataset(
    [
      { source: srcA, status: 'ok', items: parseRssOrAtom(rssXml, srcA) },
      { source: srcB, status: 'ok', items: parseRssOrAtom(atomXml, srcB) },
    ],
    '2026-12-08T12:00:00Z'
  );
  assert.equal(digestSchema.safeParse(ds).success, true);
  assert.equal(ds.items.length, 2);
  assert.equal(ds.items[0].url, 'https://openai.com/index/a');
  assert.ok(!ds.items[0].title.includes('[CHECK]'));
  assert.equal(ds.items[1].url, 'https://blog.cloudflare.com/ai-workers');
  assert.ok(ds.items[0].publishedAt >= ds.items[1].publishedAt);
});

test('sync-core parseCnHfModels, Chinese anti-promo filtering, and OpenRouter recentReleases radar', () => {
  const hfSource = { id: 'cn-hf-models', name: '国产大模型官方开源发布', nameEn: 'China AI Labs Open-Weights Releases', url: 'https://huggingface.co/models', feedUrl: 'https://huggingface.co/api/models', defaultCategory: 'models', lang: 'zh', region: 'cn', weight: 10, aiFilter: false, antiPromo: false };
  const qbitSource = { id: 'qbitai', name: '量子位', nameEn: 'QbitAI', url: 'https://www.qbitai.com/', feedUrl: 'https://www.qbitai.com/feed', defaultCategory: 'models', lang: 'zh', region: 'cn', weight: 9, aiFilter: true, antiPromo: true };

  const hfItems = parseCnHfModels(
    [
      {
        lab: { author: 'Qwen', orgZh: '通义千问 Qwen', orgEn: 'Qwen (Alibaba)' },
        models: [
          { id: 'Qwen/Qwen4-35B-A3B', createdAt: '2026-12-03T10:00:00Z', likes: 5000, pipeline_tag: 'text-generation' },
          { id: 'Qwen/Qwen4-35B-A3B-FP8', createdAt: '2026-12-03T11:00:00Z', likes: 500, pipeline_tag: 'text-generation' },
        ],
      },
    ],
    hfSource,
    '2026-12-08T12:00:00Z'
  );
  assert.equal(hfItems.length, 1, 'should skip FP8 quantization derivative');
  assert.ok(hfItems[0].i18n?.en?.title && hfItems[0].i18n?.en?.summary, 'cn-hf-models must emit bilingual i18n.en');

  const qbitXml = `<rss><channel>
    <item><title>倒计时1天！明天一起MEET2027！</title><link>https://www.qbitai.com/promo</link><pubDate>Tue, 08 Dec 2026 08:00:00 GMT</pubDate><description>活动预告</description></item>
    <item><title>比亚迪11月销量超50万辆创新高</title><link>https://www.qbitai.com/car</link><pubDate>Tue, 08 Dec 2026 07:00:00 GMT</pubDate><description>新能源销量报告</description></item>
    <item><title>MiniMax 开源 MFlashKV 推理加速方案</title><link>https://www.qbitai.com/minimax</link><pubDate>Tue, 08 Dec 2026 06:00:00 GMT</pubDate><description>国产大模型 KV Cache 成本下降 99.4%</description></item>
  </channel></rss>`;

  const ds = buildDigestDataset(
    [
      { source: hfSource, status: 'ok', items: hfItems },
      { source: qbitSource, status: 'ok', items: parseRssOrAtom(qbitXml, qbitSource) },
    ],
    '2026-12-08T12:00:00Z'
  );
  assert.equal(digestSchema.safeParse(ds).success, true);
  assert.equal(ds.items.length, 2, 'promo and car-sales items must be filtered out');
  assert.equal(ds.items[0].region, 'cn');
  assert.equal(ds.items[1].region, 'cn');

  // OpenRouter recentReleases excludes already-ranked ECI model and keeps brand-new China lab launch
  const csv = [
    'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group',
    'Alpha Pro,Alpha Pro,170.5,168.0,173.0,2026-11-18,OpenAI,United States of America,API access,Closed weights',
  ].join('\n');
  const nowSec = Math.floor(new Date('2026-12-08T12:00:00Z').getTime() / 1000);
  const orPayload = {
    data: [
      { id: 'openai/alpha-pro', name: 'OpenAI: Alpha Pro', created: nowSec - 86400 * 5, pricing: { prompt: '0.000003', completion: '0.000015' }, context_length: 1000000 },
      { id: 'minimax/minimax-m4', name: 'MiniMax: MiniMax M4', created: nowSec - 86400 * 3, pricing: { prompt: '0.0000008', completion: '0.0000031' }, context_length: 1000000 },
    ],
  };
  const modelsDs = buildModelsDataset(csv, orPayload, '2026-12-08T12:00:00Z');
  assert.equal(modelsLeaderboardSchema.safeParse(modelsDs).success, true);
  assert.equal(modelsDs.recentReleases?.length, 1);
  assert.equal(modelsDs.recentReleases[0].openRouterId, 'minimax/minimax-m4');
  assert.equal(modelsDs.recentReleases[0].isChinaLab, true);
  assert.equal(modelsDs.recentReleases[0].access, 'cn-direct');
  assert.equal(modelsDs.recentReleases[0].cnDirectUrl, 'https://www.minimaxi.com/');
});

test('access-core classifies domestic vs global URLs and resolves verified China lab direct links', () => {
  assert.equal(classifyUrlAccess('https://www.qbitai.com/2026/12/test'), 'cn-direct');
  assert.equal(classifyUrlAccess('https://modelscope.cn/organization/Qwen'), 'cn-direct');
  assert.equal(classifyUrlAccess('https://platform.moonshot.cn/docs'), 'cn-direct');
  assert.equal(classifyUrlAccess('https://huggingface.co/Qwen/Qwen4'), 'global-only');
  assert.equal(classifyUrlAccess('https://x.com/karpathy/status/1'), 'global-only');
  assert.equal(classifyUrlAccess('https://openrouter.ai/qwen/qwen4-max'), 'global-only');
  assert.equal(classifyUrlAccess('https://evil-qbitai.com/fake'), 'global-only');
  assert.equal(classifyUrlAccess('not-a-url'), 'global-only');

  const qwenOpen = resolveChinaModelDirectLink({ organization: 'Alibaba', openRouterId: 'qwen/qwen4-35b', isOpenWeights: true });
  assert.equal(qwenOpen?.url, 'https://modelscope.cn/organization/Qwen');
  assert.equal(classifyUrlAccess(qwenOpen?.url), 'cn-direct');

  const qwenApi = resolveChinaModelDirectLink({ organization: 'Alibaba', openRouterId: 'qwen/qwen4-max', isOpenWeights: false });
  assert.equal(qwenApi?.url, 'https://tongyi.aliyun.com/');
  assert.equal(classifyUrlAccess(qwenApi?.url), 'cn-direct');

  const claude = resolveChinaModelDirectLink({ organization: 'Anthropic', openRouterId: 'anthropic/claude-fable-5.2', isOpenWeights: false });
  assert.equal(claude, null);

  for (const author of ['Qwen', 'deepseek-ai', 'moonshotai', 'zai-org', 'MiniMaxAI', 'inclusionAI', 'ByteDance-Seed', 'tencent']) {
    const mirror = resolveCnHfModelMirror(author);
    assert.ok(mirror && classifyUrlAccess(mirror) === 'cn-direct', `missing cn-direct ModelScope mirror for ${author}`);
  }
});

test('notify-indexnow extracts sitemap URLs, filters same-host, and validates Baidu/IndexNow site.seo fields', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <urlset>
    <url><loc>https://allin2088.com/</loc></url>
    <url><loc>https://allin2088.com/digest/</loc></url>
    <url><loc>https://allin2088.com/digest/</loc></url>
    <url><loc>https://other.example/evil</loc></url>
  </urlset>`;
  const urls = extractSitemapUrls(xml);
  assert.deepEqual(urls, [
    'https://allin2088.com/',
    'https://allin2088.com/digest/',
    'https://other.example/evil',
  ]);
  const payload = buildIndexNowPayload(
    { domain: 'https://allin2088.com', seo: { indexNowKey: 'abcdef1234567890' } },
    urls
  );
  assert.equal(payload.host, 'allin2088.com');
  assert.equal(payload.keyLocation, 'https://allin2088.com/abcdef1234567890.txt');
  assert.deepEqual(payload.urlList, ['https://allin2088.com/', 'https://allin2088.com/digest/']);

  const liveSite = JSON.parse(fs.readFileSync(path.resolve('data/site.json'), 'utf-8'));
  assert.equal(
    siteSchema.safeParse({
      ...liveSite,
      seo: { ...liveSite.seo, baiduSiteVerification: 'codeva-test1234', indexNowKey: 'abcdef1234567890' },
    }).success,
    true
  );
  assert.equal(
    siteSchema.safeParse({
      ...liveSite,
      seo: { ...liveSite.seo, indexNowKey: 'short' },
    }).success,
    false
  );
});

test('Score Space normalizes R/B/S into centered unit cube and enforces Cartesian orthogonal presets', () => {
  assert.deepEqual(normalizeScorePoint({ reproducibility: 0, impact: 0, consistency: 0 }), {
    x: -0.5,
    y: -0.5,
    z: 0.5,
  });
  assert.deepEqual(normalizeScorePoint({ reproducibility: 40, impact: 30, consistency: 20 }), {
    x: 0.5,
    y: 0.5,
    z: -0.5,
  });
  // Clamps out-of-range inputs safely
  assert.deepEqual(normalizeScorePoint({ reproducibility: 99, impact: -5, consistency: 40 }), {
    x: 0.5,
    y: 0.5,
    z: 0.5,
  });

  const vp = { width: 460, height: 300 };
  const lo = normalizeScorePoint({ reproducibility: 10, impact: 10, consistency: 5 });
  const hiR = normalizeScorePoint({ reproducibility: 35, impact: 10, consistency: 5 });
  const hiB = normalizeScorePoint({ reproducibility: 10, impact: 30, consistency: 5 });
  const hiS = normalizeScorePoint({ reproducibility: 10, impact: 10, consistency: 20 });

  // R×B top-down preset: higher R goes right, higher B goes up (smaller sy)
  const rbLo = projectPoint(lo, CAMERA_PRESETS.rb, vp);
  const rbHiR = projectPoint(hiR, CAMERA_PRESETS.rb, vp);
  const rbHiB = projectPoint(hiB, CAMERA_PRESETS.rb, vp);
  assert.ok(rbHiR.sx > rbLo.sx + 40, 'R×B preset must map higher R to the right');
  assert.ok(rbHiB.sy < rbLo.sy - 40, 'R×B preset must map higher B upward');

  // R×S front preset: higher R goes right, higher S goes up (smaller sy)
  const rsLo = projectPoint(lo, CAMERA_PRESETS.rs, vp);
  const rsHiR = projectPoint(hiR, CAMERA_PRESETS.rs, vp);
  const rsHiS = projectPoint(hiS, CAMERA_PRESETS.rs, vp);
  assert.ok(rsHiR.sx > rsLo.sx + 40, 'R×S preset must map higher R to the right');
  assert.ok(rsHiS.sy < rsLo.sy - 40, 'R×S preset must map higher S upward');

  assert.ok(Math.abs(shortestAngleDelta(0.1, Math.PI * 2 - 0.1) + 0.2) < 1e-6);
});

test('Score Space deterministic anti-overlap layout handles exact ties, 0-tested data, and Top 100 scale', () => {
  // 100-builder stress fixture including 10 exact coordinate ties and 0 tested entries
  const synthetic = Array.from({ length: 100 }, (_, i) => ({
    id: `builder-${String(i + 1).padStart(3, '0')}`,
    rank: i + 1,
    oliverTested: false,
    scores:
      i < 10
        ? { reproducibility: 20, impact: 20, consistency: 15, oliverBonus: 0, total: 55 }
        : {
            reproducibility: 10 + ((i * 7) % 31),
            impact: [10, 20, 30][i % 3],
            consistency: [10, 15, 20][i % 3],
            oliverBonus: 0,
            total: 40,
          },
  }));

  const firstRun = layoutScoreNodes(synthetic);
  const secondRun = layoutScoreNodes(synthetic);
  assert.deepEqual(firstRun, secondRun, 'layoutScoreNodes must be strictly deterministic');

  // Verify raw scores untouched, bounded offset, cube bounds, and no zero-distance collisions in tie group
  for (const node of firstRun) {
    assert.ok(node.x >= -0.486 && node.x <= 0.486);
    assert.ok(node.y >= -0.486 && node.y <= 0.486);
    assert.ok(node.z >= -0.486 && node.z <= 0.486);
    const offset = Math.hypot(node.x - node.rawX, node.y - node.rawY, node.z - node.rawZ);
    assert.ok(offset <= 0.062, `node ${node.id} offset ${offset} exceeded bound`);
  }

  const ties = firstRun.slice(0, 10);
  for (let i = 0; i < ties.length; i++) {
    for (let j = i + 1; j < ties.length; j++) {
      const dist = Math.hypot(ties[i].x - ties[j].x, ties[i].y - ties[j].y, ties[i].z - ties[j].z);
      assert.ok(dist > 0.01, `tied builders ${ties[i].id} & ${ties[j].id} collapsed at dist=${dist}`);
    }
  }

  // Real current issue dataset check
  const live = validateAllData(path.resolve(process.cwd(), 'data'));
  assert.equal(live.ok, true);
  const latest = live.data.issues[live.data.issues.length - 1];
  const liveNodes = layoutScoreNodes(
    latest.entries.map((e) => ({ id: e.personId, rank: e.rank, scores: e.scores }))
  );
  for (let i = 0; i < liveNodes.length; i++) {
    for (let j = i + 1; j < liveNodes.length; j++) {
      const d = Math.hypot(
        liveNodes[i].x - liveNodes[j].x,
        liveNodes[i].y - liveNodes[j].y,
        liveNodes[i].z - liveNodes[j].z
      );
      assert.ok(d >= 0.03, `live builders ${liveNodes[i].id} & ${liveNodes[j].id} too close (${d})`);
    }
  }
});

test('Score Space hitTestProjectedNodes prioritizes matched nodes over dimmed ghosts', () => {
  const ghost = { sx: 100, sy: 100, depth: 0.4, radius: 5, matched: false, node: { id: 'ghost' } };
  const active = { sx: 106, sy: 103, depth: -0.1, radius: 5, matched: true, node: { id: 'active' } };
  const hit = hitTestProjectedNodes([ghost, active], 101, 101, 20);
  assert.equal(hit?.node.id, 'active');
  assert.equal(hitTestProjectedNodes([ghost, active], 240, 240, 20), null);
});

test('monthly-core buildScaffoldIssue enforces freeze window, rubricVersion, no overwrite, and watchlist promotions', () => {
  assert.equal(defaultFreezeDateForIssue('2027-01'), '2026-12-25');
  assert.equal(defaultFreezeDateForIssue('2027-03'), '2027-02-25');

  const live = validateAllData(path.resolve(process.cwd(), 'data'));
  assert.equal(live.ok, true);
  const wl = [
    {
      id: '2026-w51',
      candidates: [
        {
          id: 'rising-star',
          name: 'Rising Star',
          handle: '@rising',
          estimatedScore: { reproducibility: 24, impact: 15, consistency: 10, total: 49 },
        },
        {
          id: 'early-seed',
          name: 'Early Seed',
          handle: '@seed',
          estimatedScore: { reproducibility: 10, impact: 10, consistency: 10, total: 30 },
        },
      ],
    },
  ];

  const latest = live.data.issues[live.data.issues.length - 1];
  const nextId = nextMonthId(latest.id);
  const { issue, watchlistCandidates } = buildScaffoldIssue({
    issueId: nextId,
    existingIssues: live.data.issues,
    watchlists: wl,
  });
  assert.equal(issue.id, nextId);
  assert.equal(issue.issueNumber, latest.issueNumber + 1);
  assert.equal(issue.status, 'draft');
  assert.equal(issue.rubricVersion, '1.0');
  assert.equal(issue.periodEnd, defaultFreezeDateForIssue(nextId));
  assert.equal(issue.publishedAt, `${nextId}-01`);
  assert.equal(issue.entries.length, latest.entries.length);
  assert.equal(watchlistCandidates.find((c) => c.id === 'rising-star')?.meetsCutoff, true);
  assert.equal(watchlistCandidates.find((c) => c.id === 'early-seed')?.meetsCutoff, false);

  // Must refuse overwriting existing issue or backfilling older month
  assert.throws(() => buildScaffoldIssue({ issueId: latest.id, existingIssues: live.data.issues }));
  assert.throws(() => buildScaffoldIssue({ issueId: '2026-11', existingIssues: live.data.issues }));
});

test('monthly-core parseGitHubRepoUrl parses repo roots and rejects non-repo paths', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/obra/superpowers'), {
    owner: 'obra',
    repo: 'superpowers',
    fullName: 'obra/superpowers',
  });
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/yetone/avante.nvim.git'), {
    owner: 'yetone',
    repo: 'avante.nvim',
    fullName: 'yetone/avante.nvim',
  });
  assert.equal(parseGitHubRepoUrl('https://github.com/obra/superpowers/issues/12'), null);
  assert.equal(parseGitHubRepoUrl('https://x.com/poteto/status/1'), null);
});

test('monthly-core auditMonthlyIssue flags score swings, extrapolation caps, strictEn, and silent historical rewrites', () => {
  const live = validateAllData(path.resolve(process.cwd(), 'data'));
  assert.equal(live.ok, true);
  const prev = live.data.issues[0];
  const next = structuredClone(prev);
  next.id = '2027-01';
  next.issueNumber = 2;
  next.rubricVersion = '1.0';
  next.periodStart = '2026-09-26';
  next.periodEnd = '2026-12-25';
  // Simulate a +12 point swing on #3 karpathy and drop #11 theo
  next.entries[2].scores.consistency = 20;
  next.entries[2].scores.total = 78;
  next.entries = next.entries.slice(0, 10);

  const report = auditMonthlyIssue({
    issue: next,
    previousIssue: prev,
    peopleMap: live.data.peopleMap,
    watchlists: [],
    strictEn: true,
  });
  assert.equal(report.droppedEntries.length, 1);
  assert.equal(report.droppedEntries[0].personId, 'theo');
  assert.equal(report.largeScoreSwings.some((x) => x.personId === 'karpathy' && x.deltaTotal === 10), true);
  assert.ok(report.extrapolationFlags.length >= 1, 'should flag S=20 entries with 样本外推 for Rubric v1.0 review');
  const md = formatAuditMarkdown(report);
  assert.ok(md.includes('2027-01') && md.includes('karpathy'));

  // Historical immutability detector: silent edit fails, edit with new correction passes
  const silentAfter = structuredClone(prev);
  silentAfter.entries[0].scores.total = 90;
  const silentViolations = detectSilentHistoricalEdits([
    { issueId: '2026-12', latestIssueId: '2027-01', before: prev, after: silentAfter },
  ]);
  assert.equal(silentViolations.length, 1);

  const correctedAfter = structuredClone(silentAfter);
  correctedAfter.corrections = [{ date: '2027-01-10', summary: '公开勘误说明示例文字。' }];
  const correctedViolations = detectSilentHistoricalEdits([
    { issueId: '2026-12', latestIssueId: '2027-01', before: prev, after: correctedAfter },
  ]);
  assert.equal(correctedViolations.length, 0);
});

test('importRankingData preserves draft status by default and blocks overwriting frozen published issues', () => {
  const tmp = makeTempDir('allin2088-import-freeze-');
  const src1 = path.join(tmp, 'src1');
  const dataDir = path.join(tmp, 'data');
  try {
    makeUpstreamFixture(src1, '2026-12');
    const draftRes = importRankingData({ sourceDir: src1, dataDir, cleanMode: false });
    assert.equal(draftRes.status, 'draft');

    // Explicit publish promotes to published
    const pubRes = importRankingData({ sourceDir: src1, dataDir, cleanMode: false, publish: true });
    assert.equal(pubRes.status, 'published');

    // Subsequent re-import of already-published month is blocked unless allowOverwritePublished is true
    assert.throws(
      () => importRankingData({ sourceDir: src1, dataDir, cleanMode: false }),
      /冻结的正式发布状态/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('visits-core computes Asia/Shanghai date rollover, filters bots, guards cross-origin POST, and normalizes counts', () => {
  assert.equal(getShanghaiDate(new Date('2026-12-09T15:59:59Z')), '2026-12-09');
  assert.equal(getShanghaiDate(new Date('2026-12-09T16:00:00Z')), '2026-12-10');

  assert.equal(isLikelyBot(''), true);
  assert.equal(isLikelyBot(null), true);
  assert.equal(isLikelyBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), true);
  assert.equal(isLikelyBot('curl/8.7.1'), true);
  assert.equal(isLikelyBot('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36'), true);
  assert.equal(isLikelyBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), false);
  assert.equal(isLikelyBot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), false);

  assert.equal(isAllowedVisitOrigin('https://allin2088.com', 'same-origin', 'https://allin2088.com'), true);
  assert.equal(isAllowedVisitOrigin(null, null, 'https://allin2088.com'), true);
  assert.equal(isAllowedVisitOrigin(null, 'none', 'https://allin2088.com'), true);
  assert.equal(isAllowedVisitOrigin('https://evil.example', 'cross-site', 'https://allin2088.com'), false);
  assert.equal(isAllowedVisitOrigin('https://evil.example', null, 'https://allin2088.com'), false);
  assert.equal(isAllowedVisitOrigin('https://allin2088.com', 'cross-site', 'https://allin2088.com'), false);

  assert.equal(normalizeCount(42), 42);
  assert.equal(normalizeCount(42.9), 42);
  assert.equal(normalizeCount('18'), 18);
  assert.equal(normalizeCount(-5), 0);
  assert.equal(normalizeCount(null), 0);
  assert.equal(normalizeCount(Number.NaN), 0);

  assert.equal(getShanghaiDateOffset(7, new Date('2026-12-13T04:00:00Z')), '2026-12-07');
  assert.equal(normalizeAnalyticsPath('/'), '/');
  assert.equal(normalizeAnalyticsPath('/models/claude-fable-5.2?m=1#cost'), '/models/claude-fable-5.2/');
  assert.equal(normalizeAnalyticsPath('/en/models/compare'), '/en/models/compare/');
  assert.equal(normalizeAnalyticsPath('/prompts'), '/prompts/');
  assert.equal(normalizeAnalyticsPath('/wp-admin/evil.php'), null);
  assert.equal(normalizeAnalyticsPath('/people/../../../etc/passwd'), null);

  assert.equal(extractReferrerHost('', 'https://allin2088.com'), 'direct');
  assert.equal(extractReferrerHost('https://www.google.com/search?q=ai', 'https://allin2088.com'), 'google.com');
  assert.equal(extractReferrerHost('https://allin2088.com/models/', 'https://allin2088.com'), 'internal');
  assert.equal(extractReferrerHost('https://www.allin2088.com/en/', 'https://allin2088.com'), 'internal');
  assert.equal(extractReferrerHost('javascript:alert(1)', 'https://allin2088.com'), 'direct');

  assert.deepEqual(normalizeEventPayload({ event: 'copy_prompt', target: 'prompt-poteto-1' }), {
    event: 'copy_prompt',
    target: 'prompt-poteto-1',
  });
  assert.equal(normalizeEventPayload({ event: 'evil_event', target: 'x' }), null);
  assert.deepEqual(normalizeEventPayload({ event: 'outbound_click', target: 'github.com<script>' }), {
    event: 'outbound_click',
    target: 'github.comscript',
  });
});

test('models-core computes blended price, monthly cost, Pareto frontier, CI overlap, and cross-link clusters', () => {
  assert.equal(computeBlendedPrice(8, 40), 16);
  assert.equal(computeBlendedPrice(null, 40), null);
  assert.equal(estimateMonthlyCost({ inputPricePerM: 3, outputPricePerM: 15 }, 40, 10, 0), 270);
  assert.equal(estimateMonthlyCost({ inputPricePerM: 3, outputPricePerM: 15 }, 40, 10, 50), 216);
  assert.equal(estimateMonthlyCost({ inputPricePerM: null, outputPricePerM: 15 }, 40, 10, 0), null);

  const fixture = [
    { id: 'm1', name: 'Top Closed', rank: 1, organization: 'LabA', country: 'USA', eciScore: 173, eciCiLow: 170, eciCiHigh: 176, isOpenWeights: false, inputPricePerM: 8, outputPricePerM: 40 },
    { id: 'm2', name: 'Value Fast', rank: 2, organization: 'LabB', country: 'USA', eciScore: 171, eciCiLow: 168, eciCiHigh: 174, isOpenWeights: false, inputPricePerM: 3, outputPricePerM: 15 },
    { id: 'm3', name: 'Dominated Pricy', rank: 3, organization: 'LabA', country: 'USA', eciScore: 168, eciCiLow: 165, eciCiHigh: 170, isOpenWeights: false, inputPricePerM: 10, outputPricePerM: 50 },
    { id: 'm4', name: 'Open China', rank: 4, organization: 'LabC', country: 'China', eciScore: 164, eciCiLow: 161, eciCiHigh: 166, isOpenWeights: true, inputPricePerM: 0.5, outputPricePerM: 2 },
    { id: 'm5', name: 'Unpriced Open', rank: 5, organization: 'LabC', country: 'China', eciScore: 160, eciCiLow: 158, eciCiHigh: 162, isOpenWeights: true, inputPricePerM: null, outputPricePerM: null },
  ];

  assert.equal(compareEciConfidence(fixture[0], fixture[1]), 'overlap');
  assert.equal(compareEciConfidence(fixture[0], fixture[3]), 'a-higher');
  assert.equal(compareEciConfidence(fixture[3], fixture[0]), 'b-higher');

  const { ids: paretoIds, frontier } = computeParetoFrontier(fixture);
  assert.deepEqual([...paretoIds].sort(), ['m1', 'm2', 'm4']);
  assert.deepEqual(frontier.map((m) => m.id), ['m4', 'm2', 'm1']);

  const rel = buildModelRelationsMap(fixture);
  assert.equal(rel.get('m1').prevRank, null);
  assert.equal(rel.get('m1').nextRank.id, 'm2');
  assert.deepEqual(rel.get('m1').sameLab.map((m) => m.id), ['m3']);
  assert.ok(rel.get('m1').cheaperPeers.some((m) => m.id === 'm2'));

  const presets = buildFeaturedComparePresets(fixture);
  assert.ok(presets.some((p) => p.id === 'flagship-top3'));
  assert.ok(presets.some((p) => p.id === 'flagship-vs-open'));
  assert.ok(presets.some((p) => p.id === 'flagship-vs-china'));
});

test('badge-core renders valid XML-escaped SVG badges and launch-kit builds multi-platform copy', () => {
  assert.ok(estimateBadgeTextWidth('AI实践榜') > estimateBadgeTextWidth('AI'));
  const personSvg = buildPersonBadgeSvg({
    name: 'Alice <Dev> & Co',
    rank: 1,
    total: 86,
    hasFieldTest: true,
    locale: 'en',
  });
  assert.ok(personSvg.startsWith('<svg '));
  assert.ok(personSvg.includes('#01 · 86/100 · ◆ Field-Tested'));
  assert.ok(personSvg.includes('Alice &lt;Dev&gt; &amp; Co'));
  assert.ok(personSvg.includes('#9F1D22'));

  const modelSvg = buildModelBadgeSvg({
    name: 'TestModel',
    rank: 2,
    eciScore: 171.58,
    inputPricePerM: 3,
    outputPricePerM: 15,
    isPareto: true,
  });
  assert.ok(modelSvg.includes('allin2088 ECI'));
  assert.ok(modelSvg.includes('#02 · 171.6 · $3/$15 · Pareto'));
  assert.ok(modelSvg.includes('#146C43'));

  assert.equal(normalizeAnalyticsPath('/submit'), '/submit/');
  assert.deepEqual(normalizeEventPayload({ event: 'copy_badge', target: 'person-md:poteto' }), {
    event: 'copy_badge',
    target: 'person-md:poteto',
  });

  const live = validateAllData(path.resolve(process.cwd(), 'data'));
  assert.equal(live.ok, true);
  const kit = buildMonthlyLaunchKit({
    site: live.data.site,
    issue: live.data.issues[live.data.issues.length - 1],
    peopleMap: live.data.peopleMap,
    models: live.data.models,
  });
  assert.ok(kit.includes('English X Launch Thread'));
  assert.ok(kit.includes('badge/en/people/poteto.svg'));
  assert.ok(kit.includes('Show HN'));
  assert.ok(kit.includes('中文多平台发榜主稿'));
});
