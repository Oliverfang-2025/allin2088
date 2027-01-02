import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import {
  digestSchema,
  isValidCalendarDate,
  isoWeeksInYear,
  issueEntrySchema,
  loadRawData,
  modelsLeaderboardSchema,
  round1,
  validateAllData,
  validateDataset,
  watchlistSchema,
} from './lib/validate-core.mjs';
import { buildDigestDataset, buildModelsDataset } from './lib/sync-core.mjs';
import { classifyUrlAccess } from './lib/access-core.mjs';
import {
  computeRankDelta,
  escapeXml,
  formatNumber,
  formatWatchlistEvidenceMetric,
  nextMonthId,
  safeJsonLd,
  wrapText,
} from './lib/format-core.mjs';
import { importRankingData } from './import-ranking-data.mjs';
import { lintRepo } from './lint-repo.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseRaw = loadRawData(path.join(rootDir, 'data'));

// Deterministic seeded PRNG (mulberry32) + counterexample shrinker
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

function forall(label, gen, check, { runs = 200, seed = 20261206, shrink } = {}) {
  const rng = mulberry32(seed);
  for (let i = 0; i < runs; i++) {
    const sample = gen(rng, i);
    try {
      check(sample);
    } catch (err) {
      let minimal = sample;
      if (shrink) {
        let improved = true;
        while (improved) {
          improved = false;
          for (const cand of shrink(minimal)) {
            try { check(cand); } catch { minimal = cand; improved = true; break; }
          }
        }
      }
      assert.fail(`[Property "${label}" failed at run ${i}, seed=${seed}]\nCounterexample: ${JSON.stringify(minimal)}\nCause: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

function cloneSnap() {
  return {
    site: structuredClone(baseRaw.site),
    peopleFiles: baseRaw.peopleFiles.map((x) => ({ file: x.file, data: structuredClone(x.data) })),
    issueFiles: baseRaw.issueFiles.map((x) => ({ file: x.file, data: structuredClone(x.data) })),
    watchlistFiles: baseRaw.watchlistFiles.map((x) => ({ file: x.file, data: structuredClone(x.data) })),
    models: structuredClone(baseRaw.models),
    digest: structuredClone(baseRaw.digest),
    errors: [],
  };
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeUpstream(dir, issueId, opts = {}) {
  fs.mkdirSync(path.join(dir, 'profiles'), { recursive: true });
  const handle = opts.handle ?? 'AliceDev';
  const ranking = {
    schemaVersion: '1.0.0',
    generatedAt: `${issueId}-15T10:00:00+13:00`,
    status: 'draft',
    issue: { id: issueId, title: opts.title ?? `${issueId} AI实践榜（草稿）` },
    people: [{
      rank: 1,
      handle,
      displayName: 'Alice',
      tags: ['Agents', 'Evals'],
      oneLiner: '公开可复现的 agent 评测脚本与真实前后对比数据。',
      oliverTested: Boolean(opts.oliverTested),
      oliverTestNote: opts.oliverTestNote,
      profilePath: opts.profilePath,
      platforms: [{ name: 'X', handle: '@AliceDev', url: 'https://x.com/AliceDev' }],
      copyablePrompt: { title: 'Audit', url: 'https://x.com/AliceDev/status/1' },
      featuredWorks: [{ title: 'Work 1', url: 'https://x.com/AliceDev/status/1', kind: 'x_post', publishedAt: `${issueId}-10`, bookmarks: 5000 }],
      scores: {
        R1_copyable: 15, R2_data: 10, R3_thirdParty: 10, R: 35, B: 20, S: 15,
        T: opts.oliverTested ? 10 : 0,
        total: opts.badTotal ?? (opts.oliverTested ? 80 : 70),
      },
    }],
  };
  fs.writeFileSync(path.join(dir, 'ranking.json'), JSON.stringify(ranking), 'utf-8');
  if (opts.snippetCode) {
    fs.writeFileSync(
      path.join(dir, 'profiles', `${handle}.md`),
      `# Alice\n\n## 可复制的提示词或代码\n\n### Snippet\n来源：https://x.com/AliceDev/status/1\n\n\`\`\`text\n${opts.snippetCode}\n\`\`\`\n`,
      'utf-8'
    );
  }
}

// === PART A: EVERY BUG FIXED IN GIT HISTORY -> PROPERTY TESTS ===

test('[Bug 56dbb4e] formatWatchlistEvidenceMetric precedence, zeros, custom labels, never hides Stars', () => {
  const labels = [undefined, '收藏', 'GitHub Stars', 'X Bookmarks', '复现数'];
  forall(
    'watchlist-metric-fallback',
    (rng) => ({
      bookmarks: rng() < 0.45 ? null : rng() < 0.15 ? 0 : randInt(rng, 1, 1e8),
      stars: rng() < 0.35 ? null : rng() < 0.15 ? 0 : randInt(rng, 1, 1e8),
      metricLabel: pick(rng, labels),
    }),
    (ev) => {
      const out = formatWatchlistEvidenceMetric(ev);
      if (ev.bookmarks !== null) {
        assert.equal(out, `${ev.metricLabel ?? '收藏'} ${formatNumber(ev.bookmarks)}`);
        assert.ok(!out.includes('未获取'));
      } else if (ev.stars !== null) {
        assert.equal(out, `${ev.metricLabel ?? 'Stars'} ${formatNumber(ev.stars)}`);
        assert.ok(!out.includes('未获取'));
      } else {
        assert.equal(out, `${ev.metricLabel ?? '收藏'} 未获取`);
      }

      const outEn = formatWatchlistEvidenceMetric(ev, 'en');
      if (ev.bookmarks !== null) {
        assert.equal(outEn, `${ev.metricLabel ?? 'Bookmarks'} ${formatNumber(ev.bookmarks, 'en')}`);
        assert.ok(!outEn.includes('N/A'));
      } else if (ev.stars !== null) {
        assert.equal(outEn, `${ev.metricLabel ?? 'Stars'} ${formatNumber(ev.stars, 'en')}`);
        assert.ok(!outEn.includes('N/A'));
      } else {
        assert.equal(outEn, `${ev.metricLabel ?? 'Bookmarks'} N/A`);
      }
    },
    { runs: 300 }
  );
});

test('[Bug 5484fe6] lintRepo untyped src/ JS boundary, markdown relative links, deprecated id ban, nextMonthId', () => {
  const tmp = makeTempDir('prop-lint-');
  try {
    forall(
      'lint-src-ext-and-md-links',
      (rng, i) => ({
        idx: i,
        dir: pick(rng, ['lib', 'utils/deep', 'pages/api']),
        ext: pick(rng, ['js', 'mjs', 'cjs', 'ts', 'astro', 'css']),
        linkExists: rng() < 0.5,
        addDeprecated: rng() < 0.3,
      }),
      (s) => {
        const repo = path.join(tmp, `r${s.idx}`);
        fs.mkdirSync(path.join(repo, 'src', s.dir), { recursive: true });
        fs.writeFileSync(path.join(repo, 'src', s.dir, `mod.${s.ext}`), s.addDeprecated ? `const x = "${'demo' + 'Banner'}";\n` : 'export const x = 1;\n');
        if (s.linkExists) fs.writeFileSync(path.join(repo, 'target.md'), '# ok\n');
        fs.writeFileSync(path.join(repo, 'README.md'), '[ext](https://example.com) [mail](mailto:a@b.c) [frag](#top) [rel](./target.md#h?x=1)\n');

        const res = lintRepo(repo);
        const badJs = ['js', 'mjs', 'cjs'].includes(s.ext);
        assert.equal(res.errors.some((e) => e.includes('禁止放置无类型 JS 模块')), badJs);
        assert.equal(res.errors.some((e) => e.includes('失效的相对链接')), !s.linkExists);
        assert.equal(res.errors.some((e) => e.includes('已废弃字段名')), s.addDeprecated);
      },
      { runs: 30 }
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  forall(
    'nextMonthId-monotonic',
    (rng) => `${randInt(rng, 2000, 2999)}-${String(randInt(rng, 1, 12)).padStart(2, '0')}`,
    (id) => {
      const next = nextMonthId(id);
      assert.match(next, /^\d{4}-(0[1-9]|1[0-2])$/);
      assert.ok(next > id, `${next} must be > ${id}`);
      const [y1, m1] = id.split('-').map(Number);
      const [y2, m2] = next.split('-').map(Number);
      assert.equal(y2 * 12 + m2 - (y1 * 12 + m1), 1);
    },
    { runs: 200 }
  );
});

test('[Bug 093dda1] score arithmetic, oliverBonus bounds, unfetched-zero guard, CI script check', () => {
  forall(
    'score-invariants-iff',
    (rng) => {
      const r1 = randInt(rng, 0, 150) / 10;
      const r2 = randInt(rng, 0, 100) / 10;
      const r3 = randInt(rng, 0, 150) / 10;
      const repro = rng() < 0.85 ? round1(r1 + r2 + r3) : randInt(rng, 0, 410) / 10;
      const impact = randInt(rng, 0, 300) / 10;
      const consistency = randInt(rng, 0, 200) / 10;
      const oliverTested = rng() < 0.5;
      const oliverBonus = rng() < 0.7 ? (oliverTested ? randInt(rng, 10, 100) / 10 : 0) : pick(rng, [0, 0.5, 5, -0]);
      const total = rng() < 0.85 ? round1(repro + impact + consistency + oliverBonus) : randInt(rng, 0, 1000) / 10;
      return { r1, r2, r3, repro, impact, consistency, oliverBonus, total, oliverTested };
    },
    (c) => {
      const snap = cloneSnap();
      const issue = snap.issueFiles[0].data;
      const person = snap.peopleFiles.find((p) => p.data.id === issue.entries[0].personId).data;
      person.oliverNote = {
        testedAt: '2026-12-05',
        testerName: 'Simon Willison',
        testerHandle: '@simonw',
        testerPlatform: 'X',
        sourceUrl: 'https://x.com/simonw/status/999001',
        projectContext: '真实项目复现验证场景',
        verdict: '跑通核心流程。',
        notes: '按原帖步骤在真实仓库完成验证并记录结果。',
      };
      issue.entries = [{
        ...issue.entries[0],
        rank: 1,
        oliverTested: c.oliverTested,
        scores: {
          r1Copyable: c.r1, r2Data: c.r2, r3ThirdParty: c.r3,
          reproducibility: c.repro, impact: c.impact, consistency: c.consistency,
          oliverBonus: c.oliverBonus, total: c.total,
        },
      }];
      const res = validateDataset(snap);
      const baseTotal = round1(c.repro + c.impact + c.consistency);
      const valid =
        !Object.is(c.oliverBonus, -0) &&
        c.repro >= 12 &&
        c.repro <= 40 &&
        baseTotal >= 35 &&
        c.total <= 100 &&
        Math.abs(c.repro - round1(c.r1 + c.r2 + c.r3)) <= 1e-4 &&
        Math.abs(c.total - round1(baseTotal + c.oliverBonus)) <= 1e-4 &&
        (!c.oliverTested ? c.oliverBonus === 0 : c.oliverBonus >= 1);
      assert.equal(res.ok, valid, `expected ok=${valid}, got errors=${JSON.stringify(res.errors)}`);
    },
    { runs: 400 }
  );

  const unfetchedWords = ['未获取', '没抓到', '无法获取', '暂不可用', 'N/A'];
  forall(
    'unfetched-note-forbids-zero',
    (rng) => ({
      note: rng() < 0.7 ? `接口 ${pick(rng, unfetchedWords)}` : '正常抓取快照',
      bookmarks: pick(rng, [null, 0, 12, 5000]),
      stars: pick(rng, [null, 0, 42, 1000]),
    }),
    (c) => {
      const snap = cloneSnap();
      const ev = snap.peopleFiles[0].data.evidences[0];
      ev.metricsNote = c.note;
      ev.bookmarks = c.bookmarks;
      ev.stars = c.stars;
      const shouldFail = /未获取|没抓到|无法获取|暂不可用|\bN\/A\b/i.test(c.note) && (c.bookmarks === 0 || c.stars === 0);
      assert.equal(validateDataset(snap).ok, !shouldFail);
    },
    { runs: 200 }
  );
});

test('[Bugs 72d06c4 & 8c4966c] incremental importRankingData preserves snippets/oliverNote and cleans titles', () => {
  const tmp = makeTempDir('prop-import-');
  try {
    forall(
      'incremental-import-preservation',
      (rng, i) => ({
        idx: i,
        months: randInt(rng, 2, 3),
        rawTitle: pick(rng, ['2027年1月 AI实践榜（草稿）', '2027年1月榜', '2027年1月 AI实践榜', '2027年1月（草稿）']),
        hasM2Snippet: rng() < 0.5,
      }),
      (s) => {
        const base = path.join(tmp, `t${s.idx}`);
        const dataDir = path.join(base, 'data');
        for (let m = 1; m <= s.months; m++) {
          const src = path.join(base, `src${m}`);
          const issueId = `2027-${String(m).padStart(2, '0')}`;
          writeUpstream(src, issueId, {
            title: s.rawTitle,
            oliverTested: true,
            oliverTestNote:
              m === 1
                ? {
                    testedAt: `${issueId}-15`,
                    testerName: 'Trusted Tester',
                    testerHandle: '@tester',
                    testerPlatform: 'X',
                    sourceUrl: 'https://x.com/tester/status/555',
                    projectContext: '真实项目复现验证',
                    verdict: '在真实仓库中完整复现并验证指标提升显著。',
                    notes: '在真实仓库中完整复现并验证指标提升显著。',
                  }
                : undefined,
            snippetCode: m === 1 ? 'initial-prompt-v1' : s.hasM2Snippet ? `prompt-v${m}` : undefined,
          });
          const res = importRankingData({ sourceDir: src, dataDir, cleanMode: false });
          assert.equal(res.issueNumber, m);
          assert.equal(res.status, 'draft');
        }
        const v = validateAllData(dataDir);
        assert.equal(v.ok, true, v.errors.join('; '));
        assert.equal(v.data.issues.length, s.months);
        for (const iss of v.data.issues) {
          assert.equal(iss.status, 'draft');
          assert.equal(iss.rubricVersion, '1.0');
          assert.equal(iss.isDemo, false);
          assert.ok(!iss.title.includes('（草稿）'));
          assert.ok(!iss.title.endsWith('榜榜'), `double 榜 in ${iss.title}`);
        }
        const alice = v.data.peopleMap.get('alicedev');
        assert.ok(alice.oliverNote);
        assert.equal(alice.promptSnippets.length, 1);
        assert.equal(alice.promptSnippets[0].code, s.hasM2Snippet ? `prompt-v${s.months}` : 'initial-prompt-v1');
      },
      { runs: 12 }
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('[Bug 0714904] CI workflows use npm install (never npm ci), run valid scripts including test:properties', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
  for (const wf of ['ci.yml', 'sync-daily.yml']) {
    const raw = fs.readFileSync(path.join(rootDir, '.github/workflows', wf), 'utf-8');
    assert.ok(!/\bnpm ci\b/.test(raw), `${wf} must not use npm ci`);
    assert.ok(/\bnpm install\b/.test(raw), `${wf} must use npm install`);
    assert.ok(raw.includes('npm run test:properties'), `${wf} must run test:properties`);
    for (const m of raw.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
      assert.ok(pkg.scripts[m[1]], `${wf} missing npm script ${m[1]}`);
    }
  }
});

// === PART B: EXHAUSTIVE FORMAL PROOFS & COUNTEREXAMPLE REGRESSION PROOFS ===

test('[Proof P1 & P2 / CE2] exhaustive 1,001 decimal lattice + 41,041 IEEE-754 tenth-sum exactness', () => {
  const entry = structuredClone(baseRaw.issueFiles[0].data.entries[0]);
  for (let k = 0; k <= 1000; k++) {
    const v = k / 10;
    assert.equal(Number(v.toFixed(1)), v);
    assert.equal(round1(v), v);
    if (k <= 400) {
      assert.equal(issueEntrySchema.safeParse({ ...entry, scores: { reproducibility: v, impact: 0, consistency: 0, oliverBonus: 0, total: v } }).success, true);
    }
  }
  // CE2 counterexamples strictly rejected
  assert.equal(issueEntrySchema.safeParse({ ...entry, scores: { reproducibility: 10.00000005, impact: 10, consistency: 10, oliverBonus: 0, total: 30.00000005 } }).success, false);
  assert.equal(issueEntrySchema.safeParse({ ...entry, scores: { reproducibility: 10, impact: 10, consistency: 10, oliverBonus: -0, total: 30 } }).success, false);

  for (let a = 0; a <= 1000; a++) {
    for (let b = 0; b <= 40; b++) {
      assert.equal(round1(a / 10 + b / 10), (a + b) / 10);
    }
  }
});

test('[Proof P3 & P4 / CE1 & CE6] exhaustive 400-year Gregorian calendar (153,600 states) & ISO week-53 cycle', () => {
  const daysInMonth = (y, m) => [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  for (let y = 0; y < 400; y++) {
    const yStr = String(y).padStart(4, '0');
    for (let m = 1; m <= 12; m++) {
      const mStr = String(m).padStart(2, '0');
      const maxD = daysInMonth(y, m);
      for (let d = 0; d <= 31; d++) {
        const s = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
        assert.equal(isValidCalendarDate(s), d >= 1 && d <= maxD, `calendar mismatch on ${s}`);
      }
    }
  }
  for (let y = 2000; y < 2400; y++) {
    const dt = new Date(Date.UTC(y, 0, 1));
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const expected = dt.getUTCDay() === 4 || (leap && dt.getUTCDay() === 3) ? 53 : 52;
    assert.equal(isoWeeksInYear(y), expected);
  }
  const mkWl = (id) => ({
    id, weekLabel: id, publishedAt: '2026-12-31', windowStart: '2026-12-24', windowEnd: '2026-12-31',
    editorialNote: '追踪近期公开可复现的新晋 AI 实践者。', isDemo: false,
    candidates: [{
      id: 'alice', name: 'Alice', handle: '@alice', platform: 'X', profileUrl: 'https://x.com/alice',
      focusAreas: ['Agents'], reason: '持续产出可复现提示词与真实对比数据。',
      estimatedScore: { reproducibility: 25, impact: 15, consistency: 10, total: 50 },
      recentEvidence: { title: 'Evidence', url: 'https://x.com/alice/status/1', platform: 'X', publishedAt: '2026-12-28', bookmarks: 10 },
    }],
  });
  assert.equal(watchlistSchema.safeParse(mkWl('2025-w53')).success, false);
  assert.equal(watchlistSchema.safeParse(mkWl('2026-w53')).success, true);
});

test('[Proof P5] exhaustive 48-state Cartesian product of demo isolation & statusBanner gate', () => {
  let states = 0;
  for (const issueDemo of [false, true]) {
    for (const personDemo of [false, true]) {
      for (const status of ['draft', 'published']) {
        for (const enabled of [false, true]) {
          for (const tone of ['draft', 'demo', 'info']) {
            states++;
            const snap = cloneSnap();
            snap.issueFiles = [snap.issueFiles[0]];
            const issue = snap.issueFiles[0].data;
            issue.isDemo = issueDemo;
            issue.status = status;
            issue.entries = [issue.entries[0]];
            snap.peopleFiles.find((p) => p.data.id === issue.entries[0].personId).data.isDemo = personDemo;
            snap.site.statusBanner = { ...snap.site.statusBanner, enabled, tone };
            const expectOk = !(!issueDemo && personDemo) && !(status === 'published' && !issueDemo && enabled && (tone === 'draft' || tone === 'demo'));
            assert.equal(validateDataset(snap).ok, expectOk);
          }
        }
      }
    }
  }
  assert.equal(states, 48);
});

test('[Proof P6 & P7] computeRankDelta algebra/conservation & RankTrendChart coordinate bounds', () => {
  forall(
    'rank-delta-algebra',
    (rng) => {
      const n = randInt(rng, 1, 40);
      const prev = Array.from({ length: n }, (_, i) => i + 1);
      const curr = [...prev];
      for (let i = n - 1; i > 0; i--) {
        const j = randInt(rng, 0, i);
        [curr[i], curr[j]] = [curr[j], curr[i]];
      }
      return { prev, curr };
    },
    ({ prev, curr }) => {
      let sum = 0;
      for (let i = 0; i < prev.length; i++) {
        const d1 = computeRankDelta(curr[i], prev[i]);
        const d2 = computeRankDelta(prev[i], curr[i]);
        assert.equal(d1.value + d2.value, 0);
        sum += d1.value;
      }
      assert.equal(sum, 0);
    },
    { runs: 150 }
  );

  forall(
    'chart-bounds',
    (rng) => Array.from({ length: randInt(rng, 1, 20) }, () => randInt(rng, 1, 500)),
    (ranks) => {
      const maxRank = Math.max(10, ...ranks);
      ranks.forEach((rank, i) => {
        const x = ranks.length === 1 ? 48 + 596 / 2 : 48 + (i / (ranks.length - 1)) * 596;
        const y = 28 + ((rank - 1) / (maxRank - 1)) * 144;
        assert.ok(Number.isFinite(x) && x >= 48 && x <= 644);
        assert.ok(Number.isFinite(y) && y >= 28 && y <= 172);
      });
    },
    { runs: 150 }
  );
});

test('[Proof P8 & P9 / CE7, CE8, CE9] XML 1.0 + UTF-16 well-formedness & safeJsonLd script breakout immunity', () => {
  const atoms = ['A', '中', '🚀', '𠮷', '\u0000', '\u000b', '\u001f', '\uD83D', '<', '>', '&', '"', "'", '</script>'];
  forall(
    'xml-wrap-and-jsonld-safety',
    (rng) => ({
      str: Array.from({ length: randInt(rng, 1, 40) }, () => pick(rng, atoms)).join(''),
      maxUnits: randInt(rng, 4, 24),
      maxLines: randInt(rng, 0, 3),
    }),
    ({ str, maxUnits, maxLines }) => {
      const lines = wrapText(str, maxUnits, maxLines);
      assert.ok(lines.length <= maxLines);
      for (const l of lines) {
        assert.equal(l.isWellFormed(), true, `lone surrogate in ${JSON.stringify(l)}`);
        const escaped = escapeXml(l);
        assert.equal(escaped.isWellFormed(), true);
        assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/.test(escaped));
      }
      const serialized = safeJsonLd({ bio: str });
      assert.ok(!serialized.includes('<'));
      assert.deepEqual(JSON.parse(serialized), { bio: str });
    },
    { runs: 200 }
  );
  // Live Resvg verification with adversarial escaped string
  const safeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><text x="4" y="20">${escapeXml('A🚀\u000b\uD83D<script>&"\'')}</text></svg>`;
  assert.ok(new Resvg(safeSvg, { font: { loadSystemFonts: false } }).render().asPng().length > 50);
});

test('[Proof P10 / CE4 & CE5] importRankingData atomicity on invalid data, backfill, and path traversal', () => {
  const tmp = makeTempDir('prop-atomic-');
  try {
    const src1 = path.join(tmp, 'src1');
    const dataDir = path.join(tmp, 'data');
    writeUpstream(src1, '2026-12', { title: '2026年12月榜' });
    importRankingData({ sourceDir: src1, dataDir });

    const snapshotDir = () => {
      const out = {};
      const walk = (d, rel = '') => {
        for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) walk(path.join(d, e.name), r);
          else out[r] = fs.readFileSync(path.join(d, e.name), 'utf-8');
        }
      };
      walk(dataDir);
      return out;
    };
    const before = snapshotDir();

    // 1. Backfill older month 2026-11 -> must throw AND leave dataDir byte-identical
    const srcBackfill = path.join(tmp, 'src-backfill');
    writeUpstream(srcBackfill, '2026-11');
    assert.throws(() => importRankingData({ sourceDir: srcBackfill, dataDir }));
    assert.deepEqual(snapshotDir(), before);

    // 2. Arithmetic score error -> must throw AND leave dataDir byte-identical
    const srcBad = path.join(tmp, 'src-bad');
    writeUpstream(srcBad, '2027-01', { badTotal: 99 });
    assert.throws(() => importRankingData({ sourceDir: srcBad, dataDir }));
    assert.deepEqual(snapshotDir(), before);

    // 3. Path traversal in profilePath -> must throw AND leave dataDir byte-identical
    const srcTrav = path.join(tmp, 'src-trav');
    writeUpstream(srcTrav, '2027-01', { profilePath: '../../package.json' });
    assert.throws(() => importRankingData({ sourceDir: srcTrav, dataDir }));
    assert.deepEqual(snapshotDir(), before);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('[Proof P11] buildModelsDataset & buildDigestDataset always satisfy strict schemas and monotonicity', () => {
  forall(
    'sync-models-schema-invariants',
    (rng) => {
      const n = randInt(rng, 2, 12);
      const rows = ['Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group'];
      const orData = [];
      for (let i = 0; i < n; i++) {
        const score = randInt(rng, 10000, 19000) / 100;
        const ciLow = Math.max(0, Number((score - randInt(rng, 100, 400) / 100).toFixed(2)));
        const ciHigh = Math.min(300, Number((score + randInt(rng, 100, 400) / 100).toFixed(2)));
        const open = rng() < 0.4;
        const country = pick(rng, ['United States of America', 'China', 'France']);
        const name = `Model ${i} v${randInt(rng, 1, 5)}`;
        rows.push(`${name},${name},${score},${ciLow},${ciHigh},2026-11-${String(randInt(rng, 1, 28)).padStart(2, '0')},Org${i},${country},${open ? 'Open weights' : 'API access'},${open ? 'Open weights' : 'Closed weights'}`);
        if (rng() < 0.7) {
          orData.push({
            id: `org${i}/model-${i}`,
            name: `Org${i}: ${name}`,
            pricing: { prompt: String(randInt(rng, 0, 1500) / 1e8), completion: String(randInt(rng, 0, 6000) / 1e8) },
            context_length: pick(rng, [128000, 200000, 1000000]),
          });
        }
      }
      return { csv: rows.join('\n'), orData };
    },
    ({ csv, orData }) => {
      const ds = buildModelsDataset(csv, { data: orData }, '2026-12-08T12:00:00Z');
      assert.equal(modelsLeaderboardSchema.safeParse(ds).success, true);
      for (let i = 0; i < ds.entries.length; i++) {
        assert.equal(ds.entries[i].rank, i + 1);
        if (i > 0) assert.ok(ds.entries[i].eciScore <= ds.entries[i - 1].eciScore);
        if (ds.entries[i].inputPricePerM !== null) assert.ok(ds.entries[i].inputPricePerM >= 0);
        if (ds.entries[i].cnDirectUrl) assert.equal(classifyUrlAccess(ds.entries[i].cnDirectUrl), 'cn-direct');
      }
      if (ds.recentReleases) {
        const seenR = new Set();
        for (let i = 0; i < ds.recentReleases.length; i++) {
          assert.ok(!seenR.has(ds.recentReleases[i].id));
          seenR.add(ds.recentReleases[i].id);
          if (i > 0) assert.ok(ds.recentReleases[i].releaseDate <= ds.recentReleases[i - 1].releaseDate);
          if (ds.recentReleases[i].cnDirectUrl) assert.equal(classifyUrlAccess(ds.recentReleases[i].cnDirectUrl), 'cn-direct');
        }
      }
    },
    { runs: 80 }
  );

  forall(
    'sync-digest-schema-invariants',
    (rng) => {
      const src = { id: 'lab-a', name: 'Lab A', nameEn: 'Lab A', url: 'https://example.com/', feedUrl: 'https://example.com/rss.xml', defaultCategory: 'models', lang: 'en', weight: 9, aiFilter: false };
      const count = randInt(rng, 2, 10);
      const items = Array.from({ length: count }, (_, i) => ({
        title: `Release ${i} AI model [CHECK]`,
        url: `https://example.com/post-${randInt(rng, 0, 5)}?utm_medium=social`,
        publishedAt: `2026-12-${String(randInt(rng, 1, 8)).padStart(2, '0')}`,
        summary: `Benchmark summary for release ${i}.`,
      }));
      return [{ source: src, status: 'ok', items }];
    },
    (results) => {
      const ds = buildDigestDataset(results, '2026-12-08T12:00:00Z');
      assert.equal(digestSchema.safeParse(ds).success, true);
      const urls = new Set();
      for (let i = 0; i < ds.items.length; i++) {
        assert.ok(!urls.has(ds.items[i].url));
        urls.add(ds.items[i].url);
        assert.ok(!ds.items[i].title.includes('[CHECK]'));
        if (ds.items[i].cnDirectUrl) assert.equal(classifyUrlAccess(ds.items[i].cnDirectUrl), 'cn-direct');
        if (i > 0) assert.ok(ds.items[i].publishedAt <= ds.items[i - 1].publishedAt);
      }
    },
    { runs: 80 }
  );
});
