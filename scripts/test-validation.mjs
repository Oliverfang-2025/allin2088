import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRawData, round1, validateAllData, validateDataset } from './lib/validate-core.mjs';
import { nextMonthId } from './lib/format-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDataDir = path.join(rootDir, 'data');

const baselineDisk = validateAllData(sourceDataDir);
if (!baselineDisk.ok) {
  console.error('基线数据未通过校验，无法执行负向测试：', baselineDisk.errors);
  process.exit(1);
}

const baseRaw = loadRawData(sourceDataDir);
const latestIssue = baselineDisk.data.issues[baselineDisk.data.issues.length - 1];
const latestIssueId = latestIssue.id;
const latestIssueNumber = latestIssue.issueNumber;
const firstPersonId = latestIssue.entries[0].personId;
const dynamicNextIssueId = nextMonthId(latestIssueId);

function cloneWith(mutator) {
  const snap = {
    site: baseRaw.site,
    peopleFiles: baseRaw.peopleFiles.map((x) => ({ ...x })),
    issueFiles: baseRaw.issueFiles.map((x) => ({ ...x })),
    watchlistFiles: baseRaw.watchlistFiles.map((x) => ({ ...x })),
    models: baseRaw.models,
    digest: baseRaw.digest,
    errors: [],
  };
  const editFile = (list, file, fn) => {
    const idx = list.findIndex((x) => x.file === file);
    const cloned = structuredClone(list[idx].data);
    fn(cloned);
    list[idx] = { file, data: cloned };
  };
  mutator({
    snap,
    editSite: (fn) => { snap.site = structuredClone(snap.site); fn(snap.site); },
    editPerson: (id, fn) => editFile(snap.peopleFiles, `${id}.json`, fn),
    editIssue: (id, fn) => editFile(snap.issueFiles, `${id}.json`, fn),
    editModels: (fn) => { snap.models = structuredClone(snap.models); fn(snap.models); },
    editDigest: (fn) => { snap.digest = structuredClone(snap.digest); fn(snap.digest); },
  });
  return snap;
}

const makeWatchlist = (overrides = {}) => ({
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
      estimatedScore: { reproducibility: 25, impact: 15, consistency: 10, total: 50 },
      recentEvidence: {
        title: '评测脚本实战',
        url: 'https://x.com/newcomer/status/1',
        platform: 'X',
        publishedAt: '2026-12-08',
        bookmarks: null,
      },
    },
  ],
  ...overrides,
});

const sampleNote = (extra = {}) => ({
  testedAt: '2026-12-05',
  testerName: 'Trusted Creator',
  testerHandle: '@creator',
  testerPlatform: 'X',
  sourceUrl: 'https://x.com/creator/status/123456',
  projectContext: '本地测试项目复现验证',
  verdict: '跑通核心流程。',
  notes: '按原帖步骤在真实仓库里复现并完成验证。',
  ...extra,
});

const cases = [
  ['1. 缺少必填字段（删除实践者 bio）', ({ editPerson }) => editPerson(firstPersonId, (p) => { delete p.bio; }), '[bio]'],
  ['2. 非法 URL 格式（证据链接缺少协议）', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.evidences[0].url = 'not-a-valid-url'; }), 'evidences.0.url'],
  ['3. 可复现分超出 40 上限', ({ editIssue }) => editIssue(latestIssueId, (iss) => { iss.entries[0].scores.reproducibility = 42; iss.entries[0].scores.total = 92; }), '不能大于 40'],
  ['4. R1+R2+R3 子项之和与可复现总分不符', ({ editIssue }) => editIssue(latestIssueId, (iss) => { iss.entries[0].scores.r1Copyable = 10; }), '与 R1+R2+R3'],
  ['5. 未实测却给了 Oliver 加分', ({ editIssue }) => editIssue(latestIssueId, (iss) => { const u = iss.entries.find((e) => !e.oliverTested); u.scores.oliverBonus = 5; u.scores.total = round1(u.scores.total + 5); }), 'oliverTested 为 false 时，oliverBonus 必须为 0'],
  ['6. 总分与四项之和算术不符', ({ editIssue }) => editIssue(latestIssueId, (iss) => { iss.entries[0].scores.total = 99.9; }), '总分 (99.9) 与分项之和'],
  ['7. 引用不存在的 personId', ({ editIssue }) => editIssue(latestIssueId, (iss) => { iss.entries[iss.entries.length - 1].personId = 'ghost-person-404'; }), 'ghost-person-404'],
  ['8. 排名与总分顺序冲突（后一名总分高于前一名）', ({ editIssue }) => editIssue(latestIssueId, (iss) => { [iss.entries[0].scores, iss.entries[1].scores] = [iss.entries[1].scores, iss.entries[0].scores]; [iss.entries[0].oliverTested, iss.entries[1].oliverTested] = [iss.entries[1].oliverTested, iss.entries[0].oliverTested]; }), '排名与总分顺序冲突'],
  ['9. 未知多余字段被 strict 模式拦截', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.unexpectedExtraField = 'typo'; }), 'Unrecognized key'],
  ['10. 文件名与内部 id 不一致', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.id = 'wrong-id-name'; }), '与内部 id (wrong-id-name) 不一致'],
  ['11. oliverTested=true 但 oliverBonus 小于 1', ({ editPerson, editIssue }) => {
    editPerson(firstPersonId, (p) => { p.oliverNote = sampleNote(); });
    editIssue(latestIssueId, (iss) => {
      const s = iss.entries[0].scores;
      iss.entries[0].oliverTested = true;
      s.oliverBonus = 0.5;
      s.total = round1(s.reproducibility + s.impact + s.consistency + 0.5);
    });
  }, 'oliverBonus 必须介于 1–10'],
  ['12. oliverTested=true 但人物档案缺少 oliverNote', ({ editPerson, editIssue }) => {
    editPerson(firstPersonId, (p) => { p.oliverNote = null; });
    editIssue(latestIssueId, (iss) => {
      const s = iss.entries[0].scores;
      iss.entries[0].oliverTested = true;
      s.oliverBonus = 10;
      s.total = round1(s.reproducibility + s.impact + s.consistency + 10);
    });
  }, '缺少 oliverNote 实测记录'],
  ['13. oliverNote.targetEvidenceId 引用不存在的证据编号', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.oliverNote = sampleNote({ targetEvidenceId: 'EV-99' }); }), '引用的证据 EV-99 不在该实践者 evidences 列表中'],
  ['14. 月榜 periodStart 晚于 periodEnd', ({ editIssue }) => editIssue(latestIssueId, (iss) => { iss.periodStart = '2026-12-20'; iss.periodEnd = '2026-12-05'; }), '开始日期晚于结束日期'],
  ['15. 多期月榜 issueNumber 未严格递增', ({ snap }) => {
    const src = snap.issueFiles.find((x) => x.file === `${latestIssueId}.json`).data;
    const next = structuredClone(src);
    next.id = dynamicNextIssueId;
    next.title = `${dynamicNextIssueId} 月榜`;
    snap.issueFiles.push({ file: `${dynamicNextIssueId}.json`, data: next });
  }, `期号 ${latestIssueNumber} 重复`],
  ['16. 非示例月榜引用 isDemo=true 的示例人物', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.isDemo = true; }), '不得引用示例人物'],
  ['17. 已正式发布月榜却仍开启 draft 状态横幅', ({ editSite, editIssue }) => {
    editIssue(latestIssueId, (iss) => { iss.status = 'published'; });
    editSite((s) => { s.statusBanner.enabled = true; s.statusBanner.tone = 'draft'; });
  }, '不得继续开启 tone="draft" 的顶部横幅'],
  ['18. metricsNote 标注未获取但 bookmarks 填了 0 冒充', ({ editPerson }) => editPerson(firstPersonId, (p) => { p.evidences[0].bookmarks = 0; p.evidences[0].metricsNote = '收藏数未获取'; }), 'bookmarks/stars 必须填 null，不得用 0 冒充'],
  ['19. 周观察名单 estimatedScore.total 算术不符', ({ snap }) => {
    const wl = makeWatchlist();
    wl.candidates[0].estimatedScore.total = 60;
    snap.watchlistFiles.push({ file: '2026-w50.json', data: wl });
  }, '预估总分 (60) 与分项之和 (50) 不一致'],
  ['20. 周观察名单 windowStart 晚于 windowEnd', ({ snap }) => {
    snap.watchlistFiles.push({ file: '2026-w50.json', data: makeWatchlist({ windowStart: '2026-12-12' }) });
  }, '开始日期晚于结束日期'],
  ['21. data/site.json 中 topics 存在重复 slug', ({ editSite }) => {
    editSite((s) => {
      if (s.topics?.length) s.topics.push({ ...s.topics[0] });
    });
  }, '存在重复主题 slug'],
  ['22. 实践者 topics 引用了未定义的主题 slug', ({ editPerson }) => {
    editPerson(firstPersonId, (p) => { p.topics = ['nonexistent-topic']; });
  }, '引用了未在 data/site.json 中定义的主题 slug'],
  ['23. data/site.json seo 出现未知字段被 strict 模式拦截', ({ editSite }) => {
    editSite((s) => { s.seo = { unknownTracker: 'abc' }; });
  }, 'Unrecognized key'],
  ['24. data/models.json 后一名 ECI 分数高于前一名', ({ editModels }) => {
    editModels((m) => { m.entries[1].eciScore = Number((m.entries[0].eciScore + 1).toFixed(2)); });
  }, '排名顺序冲突'],
  ['25. data/models.json stats.openWeightsCount 与实际不符', ({ editModels }) => {
    editModels((m) => { m.stats.openWeightsCount = m.stats.openWeightsCount + 1; });
  }, 'stats.openWeightsCount'],
  ['26. data/digest.json 条目引用未定义的 sourceId', ({ editDigest }) => {
    editDigest((d) => { d.items[0].sourceId = 'unknown-source'; });
  }, '未在 sources 中定义'],
  ['27. data/digest.json 存在重复原文链接或乱序日期', ({ editDigest }) => {
    editDigest((d) => { d.items[1].url = d.items[0].url; });
  }, '存在重复原文链接'],
  ['28. data/models.json recentReleases 日期未按倒序排列', ({ editModels }) => {
    editModels((m) => {
      if (m.recentReleases && m.recentReleases.length >= 2) {
        m.recentReleases[1].releaseDate = '2026-12-31';
      }
    });
  }, '必须按日期倒序排列'],
  ['29. data/models.json cnDirectUrl 指向非国内直连域名被拦截', ({ editModels }) => {
    editModels((m) => {
      m.entries[0].cnDirectUrl = 'https://openrouter.ai/openai/gpt-6-astra';
    });
  }, '不在允许的国内直连域名白名单内'],
  ['30. data/digest.json 条目标记 cn-direct 但无国内直连链接被拦截', ({ editDigest }) => {
    editDigest((d) => {
      d.items[0].url = 'https://huggingface.co/some/model';
      d.items[0].cnDirectUrl = null;
      d.items[0].access = 'cn-direct';
    });
  }, '标记为 cn-direct 但 url 与 cnDirectUrl 均非国内直连链接'],
  ['31. oliverNote.cnDirectUrl 指向非国内直连域名被拦截', ({ editPerson }) => {
    editPerson(firstPersonId, (p) => {
      p.oliverNote = sampleNote({
        testerName: 'Trusted Creator',
        testerHandle: '@creator',
        testerPlatform: 'X',
        sourceUrl: 'https://x.com/creator/status/123456',
        cnDirectUrl: 'https://x.com/creator/status/123456',
      });
    });
  }, '不在允许的国内直连域名白名单内'],
  ['32. 可复现分低于 Rubric v1.0 硬门槛 (R < 12) 被拦截', ({ editIssue }) => {
    editIssue(latestIssueId, (iss) => {
      const last = iss.entries[iss.entries.length - 1];
      last.scores = { r1Copyable: 5, r2Data: 5, r3ThirdParty: 0, reproducibility: 10, impact: 15, consistency: 10, oliverBonus: 0, total: 35 };
    });
  }, '未达到 Rubric v1.0 硬门槛 (R >= 12)'],
  ['33. 基础总分低于 Rubric v1.0 硬门槛 (R+B+S < 35) 被拦截', ({ editIssue }) => {
    editIssue(latestIssueId, (iss) => {
      const last = iss.entries[iss.entries.length - 1];
      last.scores = { r1Copyable: 10, r2Data: 2, r3ThirdParty: 0, reproducibility: 12, impact: 10, consistency: 10, oliverBonus: 0, total: 32 };
    });
  }, '未达到 Rubric v1.0 入榜硬门槛 (>= 35)'],
  ['34. 同分条目违反 Rubric v1.0 Tie-Breaker (R -> T -> B -> S) 被拦截', ({ editIssue }) => {
    editIssue(latestIssueId, (iss) => {
      const a = {
        ...iss.entries[0],
        rank: 1,
        oliverTested: false,
        scores: { r1Copyable: 10, r2Data: 10, r3ThirdParty: 0, reproducibility: 20, impact: 30, consistency: 20, oliverBonus: 0, total: 70 },
      };
      const b = {
        ...iss.entries[1],
        rank: 2,
        oliverTested: false,
        scores: { r1Copyable: 15, r2Data: 10, r3ThirdParty: 5, reproducibility: 30, impact: 20, consistency: 20, oliverBonus: 0, total: 70 },
      };
      iss.entries = [a, b];
    });
  }, '违反 Rubric v1.0 同分排序规则'],
  ['35. oliverTested=true 但 oliverNote 缺少 5 要件溯源字段被拦截', ({ editPerson, editIssue }) => {
    editPerson(firstPersonId, (p) => {
      p.oliverNote = {
        testedAt: '2026-12-05',
        projectContext: '无署名实测场景说明',
        verdict: '跑通核心流程。',
        notes: '缺少实测博主署名、账号和出处原帖链接的记录。',
      };
    });
    editIssue(latestIssueId, (iss) => {
      const s = iss.entries[0].scores;
      iss.entries[0].oliverTested = true;
      s.oliverBonus = 10;
      s.total = round1(s.reproducibility + s.impact + s.consistency + 10);
    });
  }, '缺少精选实测必填溯源字段'],
  ['36. 第 2 期月榜缺少 rubricVersion 版本号被拦截', ({ snap }) => {
    const src = snap.issueFiles.find((x) => x.file === `${latestIssueId}.json`).data;
    const next = structuredClone(src);
    next.id = dynamicNextIssueId;
    next.issueNumber = latestIssueNumber + 1;
    next.title = `${dynamicNextIssueId} 月榜`;
    delete next.rubricVersion;
    snap.issueFiles.push({ file: `${dynamicNextIssueId}.json`, data: next });
  }, '必须显式声明评分标准版本号 rubricVersion'],
  ['37. 最新正式月榜包含近 90 天窗口外过期证据的实践者被拦截', ({ editPerson, editIssue }) => {
    editIssue(latestIssueId, (iss) => { iss.status = 'published'; });
    editPerson(firstPersonId, (p) => {
      for (const ev of p.evidences) ev.publishedAt = '2025-01-01';
    });
  }, '在当期 90 天窗口'],
  ['38. 月榜 corrections[].affectedPersonIds 引用不存在的实践者被拦截', ({ editIssue }) => {
    editIssue(latestIssueId, (iss) => {
      iss.corrections = [
        {
          date: '2026-12-09',
          summary: '核实修正某条历史指标归属说明。',
          affectedPersonIds: ['ghost-404'],
        },
      ];
    });
  }, 'corrections[0].affectedPersonIds'],
];

let failedCount = 0;
for (const [name, mutate, expectSubstring] of cases) {
  const res = validateDataset(cloneWith(mutate));
  if (!res.ok && res.errors.some((e) => e.includes(expectSubstring))) {
    console.log(`  [PASS] ${name}`);
  } else {
    failedCount++;
    console.error(`  [FAIL] ${name}\n         期望包含: ${expectSubstring}\n         实际结果: ok=${res.ok}, errors=${JSON.stringify(res.errors)}`);
  }
}

if (failedCount > 0) {
  console.error(`\n负向校验测试失败：${failedCount}/${cases.length} 项未按预期拦截。`);
  process.exit(1);
}
console.log(`\n[ALL ${cases.length}/${cases.length} NEGATIVE VALIDATION TESTS PASSED] 数据防错护栏全部生效。\n`);
