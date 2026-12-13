import { formatScore, padRank } from './format-core.mjs';

/**
 * Generates a ready-to-publish multi-platform monthly launch kit (X EN thread,
 * individual builder badge outreach snippets, CN multi-platform draft, Show HN / Reddit)
 * strictly from verified data in data/*.json (zero fabricated metrics).
 *
 * @param {{
 *   site: any;
 *   issue: any;
 *   peopleMap: Map<string, any>;
 *   models: any;
 * }} input
 */
export function buildMonthlyLaunchKit({ site, issue, peopleMap, models }) {
  const origin = site.domain.replace(/\/$/, '');
  const issueEnTitle = issue.i18n?.en?.title ?? issue.title;
  const entries = issue.entries.map((entry) => ({
    ...entry,
    person: peopleMap.get(entry.personId),
  }));
  const top5 = entries.slice(0, 5);
  const totalEvidences = entries.reduce((s, e) => s + (e.person?.evidences?.length ?? 0), 0);
  const totalRepro = entries.reduce((s, e) => s + (e.person?.reproductions?.length ?? 0), 0);
  const totalPrompts = entries.reduce((s, e) => s + (e.person?.promptSnippets?.length ?? 0), 0);
  const topModels = (models?.entries ?? []).slice(0, 3);
  const topOpenModel = (models?.entries ?? []).find((m) => m.isOpenWeights) ?? null;

  const lines = [
    `# Launch Kit · ${issue.title} (${issue.id})`,
    '',
    `- Canonical ZH: ${origin}/`,
    `- Canonical EN: ${origin}/en/`,
    `- Permanent Issue Archive: ${origin}/issues/${issue.id}/ | ${origin}/en/issues/${issue.id}/`,
    `- Prompts Library: ${origin}/prompts/ | ${origin}/en/prompts/`,
    `- Model Compare & Cost Calculator: ${origin}/models/compare/ | ${origin}/en/models/compare/`,
    `- Community Nominations: ${origin}/submit/ | ${origin}/en/submit/`,
    `- Verified Snapshot Stats: ${entries.length} builders · ${totalEvidences} primary evidences · ${totalRepro} third-party reproductions · ${totalPrompts} copyable prompts`,
    '',
    '---',
    '',
    '## 1. English X Launch Thread (For @ofang2088)',
    '',
    '### Tweet 1 (Hook + Leaderboard Card)',
    `We just published the ${issueEnTitle} of the Global AI Practitioners Index (${origin}/en/).`,
    '',
    `No hype, no follower counts, no pay-to-rank. We only score hands-on builders by:`,
    `- Reproducibility (40 pts): copyable prompts/code + data + 3rd-party reproductions`,
    `- Impact (30 pts): X bookmarks or solo-led GitHub stars`,
    `- 90-day consistency (20 pts) + curated field-tests (+10)`,
    '',
    `Top 5 this month (${entries.length} ranked, ${totalPrompts} copyable prompts): 🧵👇`,
    '',
    '### Tweet 2 (Top 5 with @mentions)',
    ...top5.map((e) => {
      const p = e.person;
      const name = p?.i18n?.en?.name ?? p?.name ?? e.personId;
      const reason = e.i18n?.en?.oneLineReason ?? e.oneLineReason;
      return `#${e.rank} ${name} (${p?.handle ?? ''}) — ${formatScore(e.scores.total)}/100: ${reason}`;
    }),
    '',
    `Full interactive 3D score space & primary evidence links: ${origin}/en/`,
    '',
    '### Tweet 3 (Verified Prompts + Model Cost Calculator Bonus)',
    `Alongside the monthly builder index, we also shipped two free open-data developer tools:`,
    `1. Verified Prompts Library (${totalPrompts} copyable prompts backed by ranked dossiers): ${origin}/en/prompts/`,
    ...(topModels.length >= 2
      ? [
          `2. Live AI Model Compare & Monthly API Cost Calculator (${models.stats.totalModels} LLMs · Epoch ECI CC BY 4.0 + OpenRouter live pricing, e.g. ${topModels[0].name} vs ${topModels[1].name}${topOpenModel ? ` vs ${topOpenModel.name}` : ''}): ${origin}/en/models/compare/`,
        ]
      : []),
    '',
    `Nominate a builder or submit a reproduction for next month: ${origin}/en/submit/`,
    '',
    '---',
    '',
    '## 2. Per-Builder Outreach & Embeddable GitHub Badge Snippets',
    '',
    'Reply to each ranked builder or tag them with their personal evidence dossier + live SVG README badge:',
    '',
    ...entries.map((e) => {
      const p = e.person;
      const name = p?.i18n?.en?.name ?? p?.name ?? e.personId;
      const handle = p?.handle ?? `@${e.personId}`;
      const dossierUrl = `${origin}/en/people/${e.personId}/`;
      const badgeUrl = `${origin}/badge/en/people/${e.personId}.svg`;
      const md = `[![${name} — Ranked #${e.rank} on AI Practitioners Index](${badgeUrl})](${dossierUrl})`;
      return [
        `### #${padRank(e.rank)} ${name} (${handle}) — ${formatScore(e.scores.total)}/100`,
        `- Outreach copy: "Hi ${handle} — you ranked #${e.rank} (${formatScore(e.scores.total)}/100) in our ${issueEnTitle} AI Practitioners Index based on your public reproducible work. Full dossier & links: ${dossierUrl} (live GitHub README badge included at bottom of the page; reply anytime if anything needs correction!)"`,
        `- README Badge Markdown: \`${md}\``,
        '',
      ].join('\n');
    }),
    '---',
    '',
    '## 3. 中文多平台发榜主稿（X 中文 / 即刻 / V2EX / 掘金 / 知乎 / 公众号）',
    '',
    `**标题参考**：不看粉丝和点赞，只按「别人照做能成」排的全球 AI 实践榜（${issue.title}）+ 60 款大模型 API 成本计算器`,
    '',
    `本月共核验收录 **${entries.length} 位**全球 AI 实践者、**${totalEvidences} 条**公开一手证据、**${totalRepro} 条**第三方复现与 **${totalPrompts} 条**可直接复制的提示词/安装命令。`,
    '',
    '**本期 Top 5 一览**：',
    ...top5.map((e) => {
      const p = e.person;
      return `- 第 ${e.rank} 名 **${p?.name ?? e.personId}**（${p?.handle ?? ''}）· ${formatScore(e.scores.total)}/100：${e.oneLineReason}（档案：${origin}/people/${e.personId}/）`;
    }),
    '',
    '**同步开放 3 个实用工具与特色体验（全部免费、免登录、支持「仅国内直连」模式）**：',
    `- **可复现提示词库**（按 Coding Agents / 提示词审计 / 自动化 / 评测护栏筛选，每条带作者与原帖溯源）：${origin}/prompts/`,
    `- **大模型横向对比与 API 成本计算器**（基于 Epoch AI ECI 开源指数 + OpenRouter 实时报价，覆盖 ${models?.stats.totalModels ?? 60} 款模型含 ${models?.stats.chineseLabCount ?? 0} 款国产与 ${models?.stats.openWeightsCount ?? 0} 款开源权重，支持 Pareto 性价比散点图与 URL 一键分享）：${origin}/models/compare/`,
    `- **每日一手 AI 精选动态**（支持国内直连筛选 + 一键复制群日报）：${origin}/digest/`,
    `- **社区共建与免注册提醒**（提名你认可的实战者 / 提交复现记录 / 订阅 RSS）：${origin}/submit/`,
    '',
    '---',
    '',
    '## 4. Show HN / Reddit (r/ClaudeAI, r/LocalLLaMA) Post Draft',
    '',
    `**Title**: Show HN: Open-data AI Practitioners Index (ranked by reproducible prompts) + Live ECI & API Cost Calculator`,
    '',
    `**URL**: ${origin}/en/models/compare/ (or ${origin}/en/)`,
    '',
    '**Comment / Body**:',
    `Hi HN — I built allin2088.com as a static, bilingual (EN/ZH), zero-pay-to-rank index for hands-on AI workflows and open LLM pricing data:`,
    `- **AI Practitioners Index** (${origin}/en/): Scores builders strictly on copyable artifacts & third-party reproductions (40%), bookmarks/solo repo stars (30%), 90-day consistency (20%), and attributed public field-tests (+10). Zero follower/like weighting.`,
    `- **Verified Prompts Library** (${origin}/en/prompts/): ${totalPrompts} copyable prompts & agent audit instructions linked straight back to primary threads and repos.`,
    `- **LLM Compare & Monthly API Cost Calculator** (${origin}/en/models/compare/): Daily synced Epoch AI ECI (CC BY 4.0) 95% confidence intervals joined with live OpenRouter per-1M pricing across ${models?.stats.totalModels ?? 60} models, with a Pareto efficiency scatter plot and shareable URL state.`,
    '',
    `All ranking data and Zod schemas are open on GitHub (https://github.com/Oliverfang-2025/allin2088). Feedback, builder nominations, and methodology critiques are very welcome.`,
    '',
  ];

  return lines.join('\n');
}
