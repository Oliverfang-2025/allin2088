import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { formatNumber, formatScore } from '@/lib/format';
import {
  pickEntryCopy,
  pickEvidenceCopy,
  pickIssueCopy,
  pickPersonCopy,
  pickReproductionCopy,
  pickSnippetCopy,
  pickTopicCopy,
} from '@/lib/i18n';

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const latest = ds.latestIssue;
  const issueEn = pickIssueCopy(latest, 'en');

  const lines: string[] = [
    `# ${ds.site.siteEnglishName} (${ds.site.siteName}) — Full Evidence Dataset`,
    '',
    `- Domain: ${origin}/ (zh-CN) | ${origin}/en/ (en)`,
    `- Latest Edition: Issue #${latest.issueNumber} (${latest.id} · ${issueEn.title} / ${latest.title})`,
    `- Capture Date: ${latest.publishedAt} | 90-Day Window: ${latest.periodStart} to ${latest.periodEnd}`,
    `- Curator: ${ds.site.curator.name} (${ds.site.curator.xHandle})`,
    `- Stats: ${latest.stats.totalPeople} practitioners, ${latest.stats.totalEvidences} public evidence items, ${latest.stats.totalReproductions} independent reproductions, ${latest.stats.testedCount} creator field-tested`,
    '',
    '## Scoring Methodology (100-Point Capped)',
    '- Reproducibility R (0–40): R1 Copyable Prompt/Code (0–15) + R2 Quantified Screenshots/Data (0–10) + R3 Third-Party Reproductions (0–15).',
    '- Impact B (0–30): Higher of top-3 X practice post bookmarks (last 90d) or solo-led practical GitHub repo stars. Followers/likes excluded.',
    '- Consistency S (0–20): Authentic hands-on practice posts in trailing 90 days (excluding reposts, commentary, and own-product launch ads).',
    '- Curated Creator Field-Test Bonus T (0–10): Awarded when backed by a curator-selected, verified public field test from a trusted X or web creator with attributed source link.',
    '',
    '## Curated Topic Hubs',
    ...ds.topics
      .filter((t) => t.isIndexable)
      .map((t) => {
        const en = pickTopicCopy(t, 'en');
        const zh = pickTopicCopy(t, 'zh');
        const members = t.members.map((m) => `${pickPersonCopy(m.person, 'en').name} (${m.person.handle})`).join(', ');
        return `- ${en.name} / ${zh.name} (${origin}/en/topics/${t.slug}/): ${members}`;
      }),
    '',
    `## Complete Practitioner Dossiers (${latest.id})`,
  ];

  for (const entry of latest.entries) {
    const person = entry.person;
    const pEn = pickPersonCopy(person, 'en');
    const eEn = pickEntryCopy(entry, 'en');
    const s = entry.scores;

    lines.push(
      '',
      `### #${entry.rank} ${pEn.name} (${person.handle}) — ${formatScore(s.total)}/100`,
      `- URLs: ${origin}/en/people/${person.id}/ | ${origin}/people/${person.id}/`,
      `- Primary Links: ${person.links.map((l) => `${l.label}: ${l.url}`).join(' ; ')}`,
      `- Scores: Total=${formatScore(s.total)} | R=${formatScore(s.reproducibility)} (R1=${s.r1Copyable ?? 'N/A'}, R2=${s.r2Data ?? 'N/A'}, R3=${s.r3ThirdParty ?? 'N/A'}) | B=${formatScore(s.impact)} | S=${formatScore(s.consistency)} | T=+${formatScore(s.oliverBonus)}`,
      `- Summary (EN): ${eEn.oneLineReason}`,
      `- Summary (ZH): ${entry.oneLineReason}`,
      `- Focus Areas: ${pEn.focusAreas.join(', ')}`,
      `- Metrics Captured: ${person.metricsCapturedAt ?? latest.publishedAt}`
    );

    if (eEn.benefitNote) lines.push(`- Impact Basis: ${eEn.benefitNote}`);
    if (eEn.consistencyNote) lines.push(`- Consistency Basis: ${eEn.consistencyNote}`);

    lines.push('- Public Evidences:');
    for (const ev of person.evidences) {
      const evEn = pickEvidenceCopy(ev, 'en');
      const metrics: string[] = [];
      if (ev.bookmarks !== null) metrics.push(`bookmarks=${formatNumber(ev.bookmarks, 'en')}`);
      if (ev.stars !== null && ev.stars !== undefined) metrics.push(`stars=${formatNumber(ev.stars, 'en')}`);
      if (metrics.length === 0) metrics.push('metrics=N/A');
      lines.push(`  - [${ev.id}] ${evEn.title} (${ev.platform}, ${ev.publishedAt}, ${metrics.join(', ')}): ${ev.url}`);
    }

    if ((person.reproductions?.length ?? 0) > 0) {
      lines.push('- Third-Party Reproductions:');
      for (const rep of person.reproductions ?? []) {
        const rEn = pickReproductionCopy(rep, 'en');
        lines.push(`  - ${rEn.title} (${rep.publishedAt}): ${rep.url}`);
      }
    }

    if ((person.promptSnippets?.length ?? 0) > 0) {
      lines.push('- Copyable Prompts / Commands:');
      for (const snip of person.promptSnippets ?? []) {
        const snEn = pickSnippetCopy(snip, 'en');
        lines.push(`  - ${snEn.title} (source: ${snip.sourceUrl})`);
      }
    }
  }

  if (ds.models) {
    lines.push(
      '',
      `## AI Model Leaderboard (Epoch ECI CC BY 4.0 + OpenRouter Live Pricing · ${ds.models.capturedDate})`,
      `- Canonical URLs: ${origin}/en/models/ | ${origin}/models/ | Compare Tool: ${origin}/en/models/compare/ | ${origin}/models/compare/`,
      `- Prompts Library: ${origin}/en/prompts/ | ${origin}/prompts/ (${ds.promptLibrary.length} verified artifacts)`,
      `- Stats: ${ds.models.stats.totalModels} models (${ds.models.stats.openWeightsCount} open weights, ${ds.models.stats.pricedCount} priced, ${ds.models.stats.chineseLabCount} China labs)`
    );
    for (const m of ds.models.entries.slice(0, 20)) {
      const ci = m.eciCiLow !== null && m.eciCiHigh !== null ? ` [95% CI: ${m.eciCiLow}-${m.eciCiHigh}]` : '';
      const price = m.inputPricePerM !== null && m.outputPricePerM !== null ? `$${m.inputPricePerM}/$${m.outputPricePerM} per 1M` : 'N/A';
      lines.push(`- #${m.rank} ${m.name} (${m.organization}, ${m.releaseDate ?? 'N/A'}): ECI ${m.eciScore}${ci} | ${m.isOpenWeights ? 'Open Weights' : 'Closed API'} | API ${price} | Dossier ${origin}/en/models/${m.id}/ | Source ${m.sourceUrl}`);
    }
  }

  if (ds.digest) {
    lines.push(
      '',
      `## Latest Primary-Source AI Digest (${ds.digest.capturedDate})`,
      `- Canonical URLs: ${origin}/en/digest/ | ${origin}/digest/`
    );
    for (const item of ds.digest.items.slice(0, 15)) {
      lines.push(`- [${item.publishedAt}] ${item.i18n?.en?.title ?? item.title} (${item.sourceNameEn}, ${item.category}): ${item.url}`);
    }
  }

  lines.push('');
  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
