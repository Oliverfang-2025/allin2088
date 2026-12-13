import { escapeXml, formatScore, padRank } from './format-core.mjs';

/**
 * Estimates horizontal pixel width for crisp 11px flat SVG badge text
 * (handles ASCII + CJK double-width glyphs cleanly).
 * @param {string} text
 */
export function estimateBadgeTextWidth(text) {
  let units = 0;
  for (const ch of String(text)) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp > 0x2e80) units += 1.75;
    else if (ch === 'i' || ch === 'l' || ch === '.' || ch === ':' || ch === ' ') units += 0.55;
    else if (ch === 'W' || ch === 'M' || ch === '◆') units += 1.2;
    else units += 0.95;
  }
  return Math.ceil(units * 6.8);
}

/**
 * Renders a Shields-style flat editorial SVG badge (22px height, zero external fonts).
 * @param {{ leftText: string; rightText: string; leftBg?: string; rightBg?: string; title?: string }} opts
 */
export function renderFlatBadgeSvg({
  leftText,
  rightText,
  leftBg = '#0B2D52',
  rightBg = '#2F6690',
  title,
}) {
  const padX = 9;
  const leftW = Math.max(44, estimateBadgeTextWidth(leftText) + padX * 2);
  const rightW = Math.max(54, estimateBadgeTextWidth(rightText) + padX * 2);
  const totalW = leftW + rightW;
  const h = 22;
  const leftCx = (leftW / 2).toFixed(1);
  const rightCx = (leftW + rightW / 2).toFixed(1);
  const safeTitle = escapeXml(title || `${leftText}: ${rightText}`);
  const safeLeft = escapeXml(leftText);
  const safeRight = escapeXml(rightText);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${h}" viewBox="0 0 ${totalW} ${h}" role="img" aria-label="${safeTitle}">`,
    `  <title>${safeTitle}</title>`,
    `  <clipPath id="r"><rect width="${totalW}" height="${h}" rx="2" fill="#fff"/></clipPath>`,
    `  <g clip-path="url(#r)">`,
    `    <rect width="${leftW}" height="${h}" fill="${leftBg}"/>`,
    `    <rect x="${leftW}" width="${rightW}" height="${h}" fill="${rightBg}"/>`,
    `  </g>`,
    `  <g fill="#fff" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif" font-size="11" font-weight="600">`,
    `    <text x="${leftCx}" y="15">${safeLeft}</text>`,
    `    <text x="${rightCx}" y="15">${safeRight}</text>`,
    `  </g>`,
    `</svg>`,
    '',
  ].join('\n');
}

/**
 * Builds an embeddable practitioner ranking SVG badge.
 * @param {{ name: string; rank: number | null; total: number | null; hasFieldTest: boolean; locale?: 'zh' | 'en' }} opts
 */
export function buildPersonBadgeSvg({ name, rank, total, hasFieldTest, locale = 'en' }) {
  const isEn = locale === 'en';
  const leftText = isEn ? 'allin2088.com' : 'AI实践榜 · allin2088';
  const rankPart = rank !== null ? `#${padRank(rank)}` : isEn ? 'Indexed' : '已收录';
  const scorePart = total !== null ? `${formatScore(total)}/100` : '';
  const sealPart = hasFieldTest ? (isEn ? '◆ Field-Tested' : '◆ 精选实测') : isEn ? 'Verified' : '证据认证';
  const rightText = [rankPart, scorePart, sealPart].filter(Boolean).join(' · ');
  const rightBg = hasFieldTest ? '#9F1D22' : '#2F6690';
  const title = isEn
    ? `${name} — ${rankPart} on AI Practitioners Index (${rightText})`
    : `${name} — AI实践榜 ${rightText}`;

  return renderFlatBadgeSvg({ leftText, rightText, leftBg: '#0B2D52', rightBg, title });
}

/**
 * Builds an embeddable live LLM ECI + pricing SVG badge.
 * @param {{ name: string; rank: number; eciScore: number; inputPricePerM: number | null; outputPricePerM: number | null; isPareto: boolean }} opts
 */
export function buildModelBadgeSvg({ name, rank, eciScore, inputPricePerM, outputPricePerM, isPareto }) {
  const fmt = (v) => (v >= 1 ? `$${v.toFixed(2).replace(/\.00$/, '')}` : `$${v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`);
  const pricePart =
    inputPricePerM !== null && outputPricePerM !== null ? `${fmt(inputPricePerM)}/${fmt(outputPricePerM)}` : 'N/A';
  const leftText = 'allin2088 ECI';
  const rightText = `#${padRank(rank)} · ${eciScore.toFixed(1)} · ${pricePart}${isPareto ? ' · Pareto' : ''}`;
  const rightBg = isPareto ? '#146C43' : '#2F6690';
  return renderFlatBadgeSvg({
    leftText,
    rightText,
    leftBg: '#0B2D52',
    rightBg,
    title: `${name} — Rank #${rank}, Epoch ECI ${eciScore.toFixed(2)}, ${pricePart}/1M on allin2088.com`,
  });
}
