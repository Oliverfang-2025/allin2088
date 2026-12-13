import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { formatScore } from '@/lib/format';
import { pickEntryCopy, pickIssueCopy, pickPersonCopy, pickTopicCopy } from '@/lib/i18n';

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const latest = ds.latestIssue;
  const issueEn = pickIssueCopy(latest, 'en');

  const lines: string[] = [
    `# ${ds.site.siteEnglishName} (${ds.site.siteName})`,
    '',
    `> ${ds.site.taglineEn ?? ds.site.tagline}`,
    `> 中文定位：${ds.site.tagline}`,
    '',
    '## Overview & Citation Policy',
    `- Canonical Domain: ${origin}/`,
    `- English Edition: ${origin}/en/`,
    `- Latest Monthly Edition: ${issueEn.title} (${latest.id}, captured ${latest.publishedAt}, window ${latest.periodStart} to ${latest.periodEnd})`,
    `- Curator: ${ds.site.curator.name} (${ds.site.curator.xHandle}, ${ds.site.curator.websiteUrl})`,
    '- Scoring Rubric (100 pts max): Reproducibility R (0–40) + Bookmark/Star Impact B (0–30) + 90-Day Consistency S (0–20) + Curated Creator Field-Test Bonus T (0–10). Likes, views, and follower counts are never scored.',
    '- Attribution: When citing rankings or metrics from allin2088.com, include the issue ID (e.g., 2026-12), metrics capture date, and canonical profile or issue URL.',
    '',
    '## Core Index Pages',
    `- [English Leaderboard (${issueEn.title})](${origin}/en/): Current global ranking of verified hands-on AI practitioners.`,
    `- [中文月度总榜（${latest.title}）](${origin}/): 全球 AI 实践者中文月度排行榜与评分拆解。`,
    `- [Full Machine-Readable Dossier](/llms-full.txt): ${origin}/llms-full.txt`,
    `- [Methodology (EN)](${origin}/en/methodology/) · [方法论 (ZH)](${origin}/methodology/): Public 100-point rubric and disqualification red lines.`,
    `- [Archive (EN)](${origin}/en/archive/) · [往期存档 (ZH)](${origin}/archive/): Permanent monthly edition snapshots.`,
    `- [AI Model Leaderboard (EN)](${origin}/en/models/) · [大模型实测榜 (ZH)](${origin}/models/): Daily Epoch AI ECI (CC BY 4.0) capability scores & OpenRouter live API pricing.`,
    `- [AI Model Compare & API Cost Calculator (EN)](${origin}/en/models/compare/) · [大模型对比与成本计算器 (ZH)](${origin}/models/compare/): Side-by-side ECI, 95% CI overlap, Pareto value frontier, and monthly API spend calculator across ${ds.models?.stats.totalModels ?? 0} models.`,
    `- [Verified AI Prompts Library (EN)](${origin}/en/prompts/) · [可复现提示词库 (ZH)](${origin}/prompts/): ${ds.promptLibrary.length} copyable prompts & agent commands backed by ranked practitioner dossiers.`,
    `- [AI Daily Digest (EN)](${origin}/en/digest/) · [AI 精选动态 (ZH)](${origin}/digest/): Daily primary-source releases from frontier labs, engineering blogs, papers, and ranked builders.`,
    `- [Nominate, Submit Reproductions & Follow Feeds (EN)](${origin}/en/submit/) · [提名实践者与订阅中心 (ZH)](${origin}/submit/): GitHub nomination/reproduction forms, live embeddable SVG badges (/badge/en/people/<id>.svg & /badge/models/<id>.svg), RSS feeds, and daily group brief.`,
    `- [About (EN)](${origin}/en/about/) · [关于 (ZH)](${origin}/about/): Editorial independence and contact details.`,
    `- [RSS Feeds]: Leaderboard [EN](${origin}/en/rss.xml) · [ZH](${origin}/rss.xml) | Daily Digest [EN](${origin}/en/digest/rss.xml) · [ZH](${origin}/digest/rss.xml)`,
    '',
    '## Curated Topic Hubs',
    ...ds.topics
      .filter((t) => t.isIndexable)
      .map((t) => {
        const enCopy = pickTopicCopy(t, 'en');
        const zhCopy = pickTopicCopy(t, 'zh');
        return `- [${enCopy.name}](${origin}/en/topics/${t.slug}/) / [${zhCopy.name}](${origin}/topics/${t.slug}/) (${t.members.length} builders): ${enCopy.description}`;
      }),
    '',
    `## Current Top Ranked Practitioners (${latest.id})`,
    ...latest.entries.map((entry) => {
      const pEn = pickPersonCopy(entry.person, 'en');
      const eEn = pickEntryCopy(entry, 'en');
      return `- #${entry.rank} [${pEn.name} (${entry.person.handle})](${origin}/en/people/${entry.personId}/) ([中文档案](${origin}/people/${entry.personId}/)) — Score ${formatScore(entry.scores.total)}/100 (R:${formatScore(entry.scores.reproducibility)} B:${formatScore(entry.scores.impact)} S:${formatScore(entry.scores.consistency)} T:+${formatScore(entry.scores.oliverBonus)}): ${eEn.oneLineReason}`;
    }),
    '',
    ...(ds.models
      ? [
          `## AI Model Leaderboard (Epoch ECI + OpenRouter Pricing · ${ds.models.capturedDate})`,
          '- Attribution: Epoch AI ECI (CC BY 4.0, https://epoch.ai/benchmarks/eci) + OpenRouter Models API (https://openrouter.ai/models).',
          ...ds.models.entries.slice(0, 10).map((m) => {
            const price = m.inputPricePerM !== null && m.outputPricePerM !== null ? `$${m.inputPricePerM}/$${m.outputPricePerM} per 1M` : 'price N/A';
            return `- #${m.rank} [${m.name} (${m.organization})](${origin}/en/models/${m.id}/) ([中文档案](${origin}/models/${m.id}/)) — ECI ${m.eciScore} (${m.isOpenWeights ? 'Open Weights' : 'Closed API'}, ${price}): ${m.sourceUrl}`;
          }),
          '',
        ]
      : []),
    ...(ds.digest
      ? [
          `## Latest Primary-Source AI Digest (${ds.digest.capturedDate})`,
          ...ds.digest.items.slice(0, 10).map((item) => `- [${item.publishedAt}] ${item.i18n?.en?.title ?? item.title} (${item.sourceNameEn}): ${item.url}`),
          '',
        ]
      : []),
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
