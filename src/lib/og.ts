import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { EnrichedIssue, PersonProfile } from './data';
import type { SiteConfig, WeeklyWatchlist } from './schema';
import { formatIssueCode, formatScore, padRank } from './format';

const FONT_CANDIDATES = [
  // Project-local fonts (recommended for Linux/CI environments)
  path.resolve(process.cwd(), 'src/assets/fonts/NotoSansSC-Bold.ttf'),
  path.resolve(process.cwd(), 'src/assets/fonts/NotoSansSC-Regular.ttf'),
  path.resolve(process.cwd(), 'src/assets/fonts/NotoSerifSC-Bold.ttf'),
  // Windows fonts
  'C:\\Windows\\Fonts\\msyhbd.ttc',
  'C:\\Windows\\Fonts\\msyh.ttc',
  'C:\\Windows\\Fonts\\simhei.ttf',
  'C:\\Windows\\Fonts\\NotoSerif-Bold.ttf',
  'C:\\Windows\\Fonts\\consolab.ttf',
  // macOS fonts
  '/System/Library/Fonts/PingFang.ttc',
  '/System/Library/Fonts/Hiragino Sans GB.ttc',
  // Linux fonts
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansSC-Bold.ttf',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
];

let cachedFontFiles: string[] | null = null;

function resolveFontFiles(): string[] {
  if (cachedFontFiles) return cachedFontFiles;
  cachedFontFiles = FONT_CANDIDATES.filter((p) => fs.existsSync(p));
  return cachedFontFiles;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function visualLength(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  return code > 0x2e80 ? 2 : 1.05;
}

function wrapText(text: string, maxUnitsPerLine: number, maxLines: number): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = '';
  let units = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = visualLength(ch);
    if (units + w > maxUnitsPerLine && current.length > 0) {
      lines.push(current);
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
        return lines;
      }
      current = ch;
      units = w;
    } else {
      current += ch;
      units += w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

const SANS_STACK = 'Microsoft YaHei, Noto Sans SC, SimHei, PingFang SC, sans-serif';
const SERIF_STACK = 'Noto Serif, Microsoft YaHei, SimHei, Georgia, serif';
const MONO_STACK = 'Consolas, Microsoft YaHei, monospace';

function renderSvgToPng(svg: string): Uint8Array {
  const fontFiles = resolveFontFiles();
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: 'Microsoft YaHei',
    },
  });
  return resvg.render().asPng();
}

function baseFrame(innerContent: string, topRightMeta: string, footerLeft: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F7F8FA" />
  <rect x="0" y="0" width="1200" height="72" fill="#0B2D52" />
  <rect x="44" y="18" width="36" height="36" fill="#FFFFFF" fill-opacity="0.12" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.2" />
  <text x="62" y="42" text-anchor="middle" fill="#FFFFFF" font-family="${SERIF_STACK}" font-size="18" font-weight="700">AI</text>
  <rect x="70" y="44" width="7" height="7" fill="#9F1D22" />
  <text x="96" y="37" fill="#FFFFFF" font-family="${SANS_STACK}" font-size="21" font-weight="700">AI实践榜</text>
  <text x="96" y="56" fill="#CBD5E1" font-family="${MONO_STACK}" font-size="11" letter-spacing="1.6">ALLIN2088.COM · AI PRACTITIONERS INDEX</text>
  <text x="1156" y="42" text-anchor="end" fill="#E2E8F0" font-family="${MONO_STACK}" font-size="15" font-weight="700">${escapeXml(topRightMeta)}</text>

  <rect x="44" y="96" width="1112" height="456" fill="#FFFFFF" stroke="#DCE1E8" stroke-width="1.5" />
  <rect x="44" y="96" width="1112" height="4" fill="#0B2D52" />
  ${innerContent}

  <line x1="44" y1="578" x2="1156" y2="578" stroke="#CBD3DE" stroke-width="1" />
  <text x="44" y="606" fill="#475569" font-family="${SANS_STACK}" font-size="15">${escapeXml(footerLeft)}</text>
  <text x="1156" y="606" text-anchor="end" fill="#0B2D52" font-family="${MONO_STACK}" font-size="15" font-weight="700">allin2088.com · @ofang2088</text>
</svg>`;
}

export function renderDefaultOg(site: SiteConfig, latestIssue: EnrichedIssue): Uint8Array {
  const taglineLines = wrapText(site.tagline, 80, 2);
  const top3 = latestIssue.entries.slice(0, 3);

  const rows = top3
    .map((e, i) => {
      const y = 344 + i * 62;
      const badgeSvg = e.oliverTested
        ? `<rect x="866" y="${y + 11}" width="122" height="28" fill="#FDF2F2" stroke="#9F1D22" stroke-width="1.5" />
           <text x="927" y="${y + 30}" text-anchor="middle" fill="#9F1D22" font-family="${SANS_STACK}" font-size="13" font-weight="700">◆ Oliver 实测</text>`
        : e.person.isBenchmark
          ? `<rect x="876" y="${y + 11}" width="112" height="28" fill="#FEF9EC" stroke="#9A6700" stroke-width="1.2" />
             <text x="932" y="${y + 30}" text-anchor="middle" fill="#9A6700" font-family="${SANS_STACK}" font-size="13" font-weight="700">一号位标杆</text>`
          : `<rect x="890" y="${y + 11}" width="98" height="28" fill="#EFF2F6" stroke="#CBD3DE" stroke-width="1" />
             <text x="939" y="${y + 30}" text-anchor="middle" fill="#475569" font-family="${SANS_STACK}" font-size="12.5" font-weight="600">证据认证</text>`;

      return `
      <rect x="76" y="${y}" width="1048" height="50" fill="${i === 0 ? '#F8FAFC' : '#FFFFFF'}" stroke="#DCE1E8" stroke-width="1" />
      <rect x="76" y="${y}" width="4" height="50" fill="${i === 0 ? '#9A6700' : '#0B2D52'}" />
      <text x="104" y="${y + 32}" fill="${i === 0 ? '#9A6700' : '#0D1626'}" font-family="${MONO_STACK}" font-size="22" font-weight="700">#${padRank(e.rank)}</text>
      <text x="176" y="${y + 31}" fill="#0D1626" font-family="${SANS_STACK}" font-size="20" font-weight="700">${escapeXml(e.person.name)}</text>
      <text x="410" y="${y + 30}" fill="#64748B" font-family="${MONO_STACK}" font-size="16">${escapeXml(e.person.handle)}</text>
      ${badgeSvg}
      <text x="1098" y="${y + 32}" text-anchor="end" fill="#0B2D52" font-family="${MONO_STACK}" font-size="22" font-weight="700">${formatScore(e.scores.total)}</text>`;
    })
    .join('');

  const statusSuffix = latestIssue.status === 'draft' ? ' · DRAFT' : '';
  const inner = `
    <text x="76" y="152" fill="#0B2D52" font-family="${MONO_STACK}" font-size="14" font-weight="700" letter-spacing="1.2">ISSUE ${String(latestIssue.issueNumber).padStart(2, '0')} · ${formatIssueCode(latestIssue.id)} MONTHLY EDITION${statusSuffix}</text>
    <text x="76" y="214" fill="#0D1626" font-family="${SANS_STACK}" font-size="42" font-weight="700">${escapeXml(site.siteName)} · ${escapeXml(latestIssue.title)}${latestIssue.status === 'draft' ? '（草稿）' : ''}</text>
    ${taglineLines
      .map(
        (line, idx) =>
          `<text x="76" y="${258 + idx * 30}" fill="#475569" font-family="${SANS_STACK}" font-size="20">${escapeXml(line)}</text>`
      )
      .join('')}
    <text x="76" y="330" fill="#64748B" font-family="${SANS_STACK}" font-size="14" font-weight="700">本期前列实践者（100 分制：可复现 40 · 受益规模 30 · 持续性 20 · Oliver 实测 +10）</text>
    ${rows}
  `;

  return renderSvgToPng(
    baseFrame(
      inner,
      `ISSUE ${String(latestIssue.issueNumber).padStart(2, '0')} · ${latestIssue.id}${statusSuffix}`,
      `指标抓取：${latestIssue.publishedAt} · 共 ${latestIssue.stats.totalPeople} 位候选、${latestIssue.stats.totalEvidences} 条公开证据`
    )
  );
}

export function renderIssueOg(site: SiteConfig, issue: EnrichedIssue): Uint8Array {
  return renderDefaultOg(site, issue);
}

export function renderPersonOg(profile: PersonProfile): Uint8Array {
  const { person, latestEntry, latestIssueTitle, latestIssueStatus, reproductionCount } = profile;
  const reason = latestEntry ? latestEntry.oneLineReason : person.bio;
  const reasonLines = wrapText(reason, 72, 2);
  const score = latestEntry?.scores;

  const sealSvg = latestEntry?.oliverTested
    ? `<rect x="854" y="136" width="262" height="54" fill="#FDF2F2" stroke="#9F1D22" stroke-width="2" />
       <rect x="859" y="141" width="252" height="44" fill="none" stroke="#9F1D22" stroke-opacity="0.4" stroke-width="1" />
       <text x="985" y="170" text-anchor="middle" fill="#9F1D22" font-family="${SANS_STACK}" font-size="20" font-weight="700">◆ Oliver 亲手实测认证</text>`
    : person.isBenchmark
      ? `<rect x="886" y="136" width="230" height="50" fill="#FEF9EC" stroke="#9A6700" stroke-width="1.8" />
         <text x="1001" y="168" text-anchor="middle" fill="#9A6700" font-family="${SANS_STACK}" font-size="19" font-weight="700">★ 一号位标杆 · 证据认证</text>`
      : `<rect x="910" y="138" width="206" height="48" fill="#EFF2F6" stroke="#94A3B8" stroke-width="1.5" />
         <text x="1013" y="168" text-anchor="middle" fill="#475569" font-family="${SANS_STACK}" font-size="18" font-weight="700">公开证据核验认证</text>`;

  const scoreBoxes = score
    ? `
      <rect x="76" y="388" width="220" height="126" fill="#0B2D52" />
      <text x="98" y="422" fill="#CBD5E1" font-family="${SANS_STACK}" font-size="15">综合总分 / ${latestEntry?.oliverTested ? '100' : '90'}</text>
      <text x="98" y="486" fill="#FFFFFF" font-family="${MONO_STACK}" font-size="54" font-weight="700">${formatScore(score.total)}</text>

      <rect x="316" y="388" width="188" height="126" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2" />
      <text x="338" y="424" fill="#475569" font-family="${SANS_STACK}" font-size="15">可复现（/40）</text>
      <text x="338" y="480" fill="#0B2D52" font-family="${MONO_STACK}" font-size="38" font-weight="700">${formatScore(score.reproducibility)}</text>

      <rect x="520" y="388" width="188" height="126" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2" />
      <text x="542" y="424" fill="#475569" font-family="${SANS_STACK}" font-size="15">受益规模（/30）</text>
      <text x="542" y="480" fill="#2F6690" font-family="${MONO_STACK}" font-size="38" font-weight="700">${formatScore(score.impact)}</text>

      <rect x="724" y="388" width="188" height="126" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2" />
      <text x="746" y="424" fill="#475569" font-family="${SANS_STACK}" font-size="15">持续性（/20）</text>
      <text x="746" y="480" fill="#475569" font-family="${MONO_STACK}" font-size="38" font-weight="700">${formatScore(score.consistency)}</text>

      <rect x="928" y="388" width="188" height="126" fill="${score.oliverBonus > 0 ? '#FDF2F2' : '#F7F8FA'}" stroke="${score.oliverBonus > 0 ? '#D99B9E' : '#DCE1E8'}" stroke-width="1.2" />
      <text x="950" y="424" fill="${score.oliverBonus > 0 ? '#9F1D22' : '#475569'}" font-family="${SANS_STACK}" font-size="15">实测加成（/+10）</text>
      <text x="950" y="480" fill="${score.oliverBonus > 0 ? '#9F1D22' : '#64748B'}" font-family="${MONO_STACK}" font-size="38" font-weight="700">${score.oliverBonus > 0 ? `+${formatScore(score.oliverBonus)}` : '待测'}</text>
    `
    : '';

  const rankLabel = latestEntry
    ? `${latestIssueTitle ?? '最新月榜'} · 第 ${padRank(latestEntry.rank)} 名${latestIssueStatus === 'draft' ? ' · 候选草稿' : ''}`
    : '实践者公开档案';

  const metaLine = `${person.handle}  ·  代表作品 ${person.evidences.length} 条${reproductionCount > 0 ? `  ·  第三方复现 ${reproductionCount} 条` : ''}`;

  const inner = `
    <text x="76" y="154" fill="#0B2D52" font-family="${SANS_STACK}" font-size="18" font-weight="700">${escapeXml(rankLabel)}</text>
    ${sealSvg}
    <text x="76" y="226" fill="#0D1626" font-family="${SANS_STACK}" font-size="46" font-weight="700">${escapeXml(person.name)}</text>
    <text x="76" y="264" fill="#64748B" font-family="${MONO_STACK}" font-size="20">${escapeXml(metaLine)}</text>
    ${reasonLines
      .map(
        (line, idx) =>
          `<text x="76" y="${312 + idx * 32}" fill="#334155" font-family="${SANS_STACK}" font-size="21">${escapeXml(line)}</text>`
      )
      .join('')}
    ${scoreBoxes}
  `;

  return renderSvgToPng(
    baseFrame(
      inner,
      latestEntry ? `RANK #${padRank(latestEntry.rank)}` : 'PRACTITIONER DOSSIER',
      `指标抓取：${person.metricsCapturedAt ?? '2026-12-05'} · 查看完整公开证据与可复制提示词`
    )
  );
}

export function renderWatchlistOg(watchlist: WeeklyWatchlist): Uint8Array {
  const noteLines = wrapText(watchlist.editorialNote, 82, 2);
  const cards = watchlist.candidates
    .slice(0, 4)
    .map((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 76 + col * 536;
      const y = 326 + row * 104;
      return `
        <rect x="${x}" y="${y}" width="512" height="86" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2" />
        <text x="${x + 20}" y="${y + 34}" fill="#0D1626" font-family="${SANS_STACK}" font-size="20" font-weight="700">${escapeXml(c.name)}</text>
        <text x="${x + 20}" y="${y + 62}" fill="#64748B" font-family="${MONO_STACK}" font-size="14">${escapeXml(c.handle)} · ${escapeXml(c.focusAreas.slice(0, 2).join(' / '))}</text>
        <text x="${x + 492}" y="${y + 34}" text-anchor="end" fill="#64748B" font-family="${SANS_STACK}" font-size="12">预估基础分</text>
        <text x="${x + 492}" y="${y + 64}" text-anchor="end" fill="#0B2D52" font-family="${MONO_STACK}" font-size="24" font-weight="700">${formatScore(c.estimatedScore.total)}</text>
      `;
    })
    .join('');

  const inner = `
    <text x="76" y="152" fill="#0B2D52" font-family="${MONO_STACK}" font-size="14" font-weight="700" letter-spacing="1.2">WEEKLY WATCHLIST · ${watchlist.id.toUpperCase()}</text>
    <text x="76" y="212" fill="#0D1626" font-family="${SANS_STACK}" font-size="42" font-weight="700">新晋观察名单 · ${escapeXml(watchlist.weekLabel)}</text>
    ${noteLines
      .map(
        (line, idx) =>
          `<text x="76" y="${256 + idx * 28}" fill="#475569" font-family="${SANS_STACK}" font-size="19">${escapeXml(line)}</text>`
      )
      .join('')}
    ${cards}
  `;

  return renderSvgToPng(
    baseFrame(
      inner,
      `${watchlist.windowStart} ~ ${watchlist.windowEnd}`,
      '每周追踪高可复现潜力实践者 · 连续达标进入月度正榜'
    )
  );
}
