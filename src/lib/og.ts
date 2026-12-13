import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderAsync, type ResvgRenderOptions } from '@resvg/resvg-js';
import { getDataset, type EnrichedIssue, type EnrichedTopic, type PersonProfile } from './data';
import type { DailyDigest, ModelEntry, ModelsLeaderboard, SiteConfig, WeeklyWatchlist } from './schema';
import { computeBlendedPrice, fmtModelContext, fmtModelUsd } from './models';
import { escapeXml, formatIssueCode, formatScore, padRank, wrapText } from './format';
import {
  pickEntryCopy,
  pickIssueCopy,
  pickPersonCopy,
  pickSiteTagline,
  pickTopicCopy,
  pickWatchlistCopy,
  type Locale,
} from './i18n';

type Anchor = 'start' | 'middle' | 'end';
type FontRole = 'sans' | 'sansBold' | 'serif' | 'mono';

interface TtfFont {
  upm: number;
  gid(cp: number): number;
  advance(gid: number): number;
  markup(gid: number, depth?: number): string;
}

const SANS_BOLD_FILES = [
  path.resolve(process.cwd(), 'src/assets/fonts/NotoSansSC-Bold.ttf'),
  'C:\\Windows\\Fonts\\msyhbd.ttc',
  'C:\\Windows\\Fonts\\simhei.ttf',
  '/System/Library/Fonts/PingFang.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansSC-Bold.ttf',
];
const SANS_REG_FILES = [path.resolve(process.cwd(), 'src/assets/fonts/NotoSansSC-Regular.ttf'), 'C:\\Windows\\Fonts\\msyh.ttc', ...SANS_BOLD_FILES];
const SERIF_FILES = [path.resolve(process.cwd(), 'src/assets/fonts/NotoSerifSC-Bold.ttf'), 'C:\\Windows\\Fonts\\NotoSerif-Bold.ttf'];
const MONO_FILES = ['C:\\Windows\\Fonts\\consolab.ttf'];
const CFF_FALLBACK_FILES = [
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/System/Library/Fonts/Hiragino Sans GB.ttc',
];

function loadTtf(filePath: string): TtfFont | null {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  const base = buf.toString('ascii', 0, 4) === 'ttcf' ? buf.readUInt32BE(12) : 0;
  const sfnt = buf.readUInt32BE(base);
  if (sfnt !== 0x00010000 && sfnt !== 0x74727565) return null;

  const tbl: Record<string, number> = {};
  for (let i = 0, n = buf.readUInt16BE(base + 4); i < n; i++) {
    const o = base + 12 + i * 16;
    tbl[buf.toString('ascii', o, o + 4)] = buf.readUInt32BE(o + 8);
  }
  if (!tbl.glyf || !tbl.loca || !tbl.cmap || !tbl.head || !tbl.hhea || !tbl.hmtx) return null;

  const upm = buf.readUInt16BE(tbl.head + 18);
  const locaFmt = buf.readInt16BE(tbl.head + 50);
  const numHMetrics = buf.readUInt16BE(tbl.hhea + 34);
  let fmt4 = -1;
  let fmt12 = -1;
  for (let i = 0, n = buf.readUInt16BE(tbl.cmap + 2); i < n; i++) {
    const sub = tbl.cmap + buf.readUInt32BE(tbl.cmap + 8 + i * 8);
    const fmt = buf.readUInt16BE(sub);
    if (fmt === 12) fmt12 = sub;
    else if (fmt === 4 && fmt4 < 0) fmt4 = sub;
  }

  const gid = (cp: number): number => {
    if (fmt12 >= 0) {
      let lo = 0;
      let hi = buf.readUInt32BE(fmt12 + 12) - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const g = fmt12 + 16 + mid * 12;
        const start = buf.readUInt32BE(g);
        const end = buf.readUInt32BE(g + 4);
        if (cp < start) hi = mid - 1;
        else if (cp > end) lo = mid + 1;
        else return buf.readUInt32BE(g + 8) + (cp - start);
      }
      return 0;
    }
    if (fmt4 >= 0 && cp <= 0xffff) {
      const segs = buf.readUInt16BE(fmt4 + 6) >> 1;
      const endOff = fmt4 + 14;
      const startOff = endOff + segs * 2 + 2;
      const deltaOff = startOff + segs * 2;
      const rangeOff = deltaOff + segs * 2;
      let lo = 0;
      let hi = segs - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const end = buf.readUInt16BE(endOff + mid * 2);
        const start = buf.readUInt16BE(startOff + mid * 2);
        if (cp < start) hi = mid - 1;
        else if (cp > end) lo = mid + 1;
        else {
          const ro = buf.readUInt16BE(rangeOff + mid * 2);
          if (ro === 0) return (cp + buf.readInt16BE(deltaOff + mid * 2)) & 0xffff;
          const g = buf.readUInt16BE(rangeOff + mid * 2 + ro + (cp - start) * 2);
          return g === 0 ? 0 : (g + buf.readInt16BE(deltaOff + mid * 2)) & 0xffff;
        }
      }
    }
    return 0;
  };

  const advance = (g: number): number => buf.readUInt16BE(tbl.hmtx + Math.min(g, numHMetrics - 1) * 4);
  const locaOffset = (g: number): number => (locaFmt ? buf.readUInt32BE(tbl.loca + g * 4) : buf.readUInt16BE(tbl.loca + g * 2) * 2);
  const cache = new Map<number, string>();

  const markup = (g: number, depth = 0): string => {
    if (depth > 8) return '';
    const hit = cache.get(g);
    if (hit !== undefined) return hit;

    const o1 = locaOffset(g);
    const o2 = locaOffset(g + 1);
    if (o1 >= o2 || tbl.glyf + o1 + 10 > buf.length) {
      cache.set(g, '');
      return '';
    }

    let p = tbl.glyf + o1;
    const nContours = buf.readInt16BE(p);
    p += 10;
    let out = '';

    if (nContours > 0) {
      const ends = Array.from({ length: nContours }, () => { const v = buf.readUInt16BE(p); p += 2; return v; });
      const nPts = ends[nContours - 1] + 1;
      p += 2 + buf.readUInt16BE(p);
      const flags = new Uint8Array(nPts);
      for (let i = 0; i < nPts; i++) {
        const f = buf[p++];
        flags[i] = f;
        if (f & 8) for (let r = buf[p++]; r > 0; r--) flags[++i] = f;
      }
      const readAxis = (shortBit: number, signBit: number) => {
        const arr = new Int32Array(nPts);
        for (let i = 0, v = 0; i < nPts; i++) {
          const f = flags[i];
          if (f & shortBit) v += f & signBit ? buf[p++] : -buf[p++];
          else if (!(f & signBit)) { v += buf.readInt16BE(p); p += 2; }
          arr[i] = v;
        }
        return arr;
      };
      const xs = readAxis(2, 16);
      const ys = readAxis(4, 32);

      let d = '';
      for (let c = 0, start = 0; c < nContours; c++) {
        const end = ends[c];
        const len = end - start + 1;
        const pts = Array.from({ length: len }, (_, k) => ({ x: xs[start + k], y: -ys[start + k], on: !!(flags[start + k] & 1) }));
        let first = pts[0];
        let idx0 = 0;
        if (!first.on) {
          const last = pts[len - 1];
          first = last.on ? last : { x: (last.x + first.x) / 2, y: (last.y + first.y) / 2, on: true };
          idx0 = last.on ? len - 1 : -1;
        }
        d += `M${first.x} ${first.y}`;
        const i0 = idx0 === -1 ? 0 : (idx0 + 1) % len;
        for (let s = 0, steps = idx0 === -1 ? len : len - 1; s < steps; s++) {
          const pt = pts[(i0 + s) % len];
          if (pt.on) {
            d += `L${pt.x} ${pt.y}`;
          } else {
            const next = pts[(i0 + s + 1) % len];
            d += next.on
              ? (s++, `Q${pt.x} ${pt.y} ${next.x} ${next.y}`)
              : `Q${pt.x} ${pt.y} ${(pt.x + next.x) / 2} ${(pt.y + next.y) / 2}`;
          }
        }
        d += 'Z';
        start = end + 1;
      }
      out = d ? `<path d="${d}"/>` : '';
    } else if (nContours < 0) {
      let flags = 0x20;
      while (flags & 0x20) {
        flags = buf.readUInt16BE(p);
        const subGid = buf.readUInt16BE(p + 2);
        p += 4;
        let dx = flags & 1 ? buf.readInt16BE(p) : buf.readInt8(p);
        let dy = flags & 1 ? buf.readInt16BE(p + 2) : buf.readInt8(p + 1);
        p += flags & 1 ? 4 : 2;
        if (!(flags & 2)) { dx = 0; dy = 0; }
        let a = 1, b = 0, c = 0, d = 1;
        if (flags & 8) { a = d = buf.readInt16BE(p) / 16384; p += 2; }
        else if (flags & 64) { a = buf.readInt16BE(p) / 16384; d = buf.readInt16BE(p + 2) / 16384; p += 4; }
        else if (flags & 128) {
          a = buf.readInt16BE(p) / 16384; b = buf.readInt16BE(p + 2) / 16384;
          c = buf.readInt16BE(p + 4) / 16384; d = buf.readInt16BE(p + 6) / 16384; p += 8;
        }
        const sub = markup(subGid, depth + 1);
        if (sub) out += `<g transform="matrix(${a},${-b},${-c},${d},${dx},${-dy})">${sub}</g>`;
      }
    }

    cache.set(g, out);
    return out;
  };

  return { upm, gid, advance, markup };
}

interface FontKit {
  mode: 'ttf' | 'fallback';
  fingerprint: string;
  fonts?: Record<FontRole, TtfFont>;
  fallbackFiles: string[];
}

const G = globalThis as unknown as {
  __ogFontKit?: FontKit;
  __ogMemCache?: Map<string, Uint8Array>;
  __ogPrewarmPromise?: Promise<void>;
};

function pickFirstTtf(candidates: string[]) {
  for (const p of candidates) {
    const font = loadTtf(p);
    if (font) return { path: p, font };
  }
  return null;
}

function getFontKit(): FontKit {
  if (G.__ogFontKit) return G.__ogFontKit;
  const bold = pickFirstTtf(SANS_BOLD_FILES);
  if (bold) {
    const reg = pickFirstTtf(SANS_REG_FILES) ?? bold;
    const serif = pickFirstTtf(SERIF_FILES) ?? bold;
    const mono = pickFirstTtf(MONO_FILES) ?? bold;
    const stat = fs.statSync(bold.path);
    return (G.__ogFontKit = {
      mode: 'ttf',
      fingerprint: `ttf-v1:${path.basename(bold.path)}:${stat.size}:${Math.trunc(stat.mtimeMs)}`,
      fonts: { sans: reg.font, sansBold: bold.font, serif: serif.font, mono: mono.font },
      fallbackFiles: [],
    });
  }
  const fallbackFiles = [...CFF_FALLBACK_FILES, ...SANS_BOLD_FILES].filter((p) => fs.existsSync(p)).slice(0, 1);
  return (G.__ogFontKit = { mode: 'fallback', fingerprint: `resvg-v1:${fallbackFiles.map((f) => path.basename(f)).join(',')}`, fallbackFiles });
}

function svgText(content: string, x: number, y: number, size: number, fill: string, role: FontRole = 'sans', anchor: Anchor = 'start', spacing = 0): string {
  const clean = String(content).toWellFormed().replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '');
  const kit = getFontKit();
  if (kit.mode === 'ttf' && kit.fonts) {
    const primary = kit.fonts[role];
    const fallback = role === 'sans' ? kit.fonts.sans : kit.fonts.sansBold;
    const items = Array.from(clean, (ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      const pg = primary.gid(cp);
      const font = pg !== 0 ? primary : fallback;
      const g = pg !== 0 ? pg : fallback.gid(cp);
      return { font, g, adv: (font.advance(g) / font.upm) * size };
    });
    const totalW = items.reduce((s, it) => s + it.adv, 0) + Math.max(0, items.length - 1) * spacing;
    let cx = anchor === 'end' ? x - totalW : anchor === 'middle' ? x - totalW / 2 : x;
    let body = '';
    for (const it of items) {
      const m = it.font.markup(it.g);
      if (m) body += `<g transform="translate(${cx.toFixed(1)},${y}) scale(${(size / it.font.upm).toFixed(5)})">${m}</g>`;
      cx += it.adv + spacing;
    }
    return body ? `<g fill="${fill}">${body}</g>` : '';
  }
  const weight = role === 'sansBold' || role === 'serif' ? '700' : '400';
  const family = role === 'mono' ? 'Consolas, Noto Sans CJK SC, Microsoft YaHei, monospace' : 'Noto Sans CJK SC, Microsoft YaHei, SimHei, sans-serif';
  const extra = `${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${spacing ? ` letter-spacing="${spacing}"` : ''}`;
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${family}" font-size="${size}" font-weight="${weight}"${extra}>${escapeXml(clean)}</text>`;
}

function baseFrame(inner: string, topRight: string, footerLeft: string, locale: Locale = 'zh'): string {
  const brandTitle = locale === 'en' ? 'AI Practitioners Index' : 'AI实践榜';
  const brandSub = locale === 'en' ? 'ALLIN2088.COM · VERIFIED AI BUILDERS RANKING' : 'ALLIN2088.COM · AI PRACTITIONERS INDEX';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F7F8FA"/><rect width="1200" height="72" fill="#0B2D52"/>
  <rect x="44" y="18" width="36" height="36" fill="#FFF" fill-opacity="0.12" stroke="#FFF" stroke-opacity="0.45" stroke-width="1.2"/>
  ${svgText('AI', 62, 42, 18, '#FFF', 'serif', 'middle')}<rect x="70" y="44" width="7" height="7" fill="#9F1D22"/>
  ${svgText(brandTitle, 96, 37, 21, '#FFF', 'sansBold')}
  ${svgText(brandSub, 96, 56, 11, '#CBD5E1', 'mono', 'start', 1.4)}
  ${svgText(topRight, 1156, 42, 15, '#E2E8F0', 'mono', 'end')}
  <rect x="44" y="96" width="1112" height="456" fill="#FFF" stroke="#DCE1E8" stroke-width="1.5"/>
  <rect x="44" y="96" width="1112" height="4" fill="#0B2D52"/>
  ${inner}
  <line x1="44" y1="578" x2="1156" y2="578" stroke="#CBD3DE" stroke-width="1"/>
  ${svgText(footerLeft, 44, 606, 15, '#475569', 'sans')}
  ${svgText('allin2088.com · @ofang2088', 1156, 606, 15, '#0B2D52', 'mono', 'end')}</svg>`;
}

function buildIssueSvg(site: SiteConfig, issue: EnrichedIssue, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const issueCopy = pickIssueCopy(issue, locale);
  const tagline = pickSiteTagline(site, locale);
  const rows = issue.entries.slice(0, 3).map((e, i) => {
    const pCopy = pickPersonCopy(e.person, locale);
    const y = 344 + i * 62;
    const badge = e.hasFieldTest
      ? `<rect x="850" y="${y + 11}" width="138" height="28" fill="#FDF2F2" stroke="#9F1D22" stroke-width="1.5"/>${svgText(isEn ? '◆ Field-Tested' : '◆ 精选实测', 919, y + 30, 13, '#9F1D22', 'sansBold', 'middle')}`
      : e.person.isBenchmark
        ? `<rect x="862" y="${y + 11}" width="126" height="28" fill="#FEF9EC" stroke="#9A6700" stroke-width="1.2"/>${svgText(isEn ? '★ Benchmark' : '一号位标杆', 925, y + 30, 13, '#9A6700', 'sansBold', 'middle')}`
        : `<rect x="876" y="${y + 11}" width="112" height="28" fill="#EFF2F6" stroke="#CBD3DE" stroke-width="1"/>${svgText(isEn ? 'Verified' : '证据认证', 932, y + 30, 12.5, '#475569', 'sans', 'middle')}`;
    return `<rect x="76" y="${y}" width="1048" height="50" fill="${i === 0 ? '#F8FAFC' : '#FFF'}" stroke="#DCE1E8" stroke-width="1"/>
      <rect x="76" y="${y}" width="4" height="50" fill="${i === 0 ? '#9A6700' : '#0B2D52'}"/>
      ${svgText(`#${padRank(e.rank)}`, 104, y + 32, 22, i === 0 ? '#9A6700' : '#0D1626', 'mono')}
      ${svgText(pCopy.name, 176, y + 31, 20, '#0D1626', 'sansBold')}
      ${svgText(e.person.handle, 420, y + 30, 16, '#64748B', 'mono')}${badge}
      ${svgText(formatScore(e.scores.total), 1098, y + 32, 22, '#0B2D52', 'mono', 'end')}`;
  }).join('');
  const suffix = issue.status === 'draft' ? ' · DRAFT' : '';
  const heading = isEn
    ? `${site.siteEnglishName} · ${issueCopy.title}`
    : `${site.siteName} · ${issueCopy.title}${issue.status === 'draft' ? '（草稿）' : ''}`;
  const subHead = isEn
    ? 'Top Ranked Builders (100-Pt Rubric: Reproducibility 40 · Impact 30 · 90d Consistency 20 · Tested +10)'
    : '本期前列实践者（100 分制：可复现 40 · 受益规模 30 · 持续性 20 · 精选实测 +10）';
  const footer = isEn
    ? `Captured: ${issue.publishedAt} · ${issue.stats.totalPeople} practitioners · ${issue.stats.totalEvidences} verified evidence items`
    : `指标抓取：${issue.publishedAt} · 共 ${issue.stats.totalPeople} 位实践者、${issue.stats.totalEvidences} 条公开证据`;
  const inner = `${svgText(`ISSUE ${String(issue.issueNumber).padStart(2, '0')} · ${formatIssueCode(issue.id)} MONTHLY EDITION${suffix}`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 36 : 42, '#0D1626', 'sansBold')}
    ${wrapText(tagline, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, isEn ? 18 : 20, '#475569', 'sans')).join('')}
    ${svgText(subHead, 76, 330, 14, '#64748B', 'sansBold')}${rows}`;
  return baseFrame(inner, `ISSUE ${String(issue.issueNumber).padStart(2, '0')} · ${issue.id}${suffix}`, footer, locale);
}

function buildPersonSvg(profile: PersonProfile, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const { person, latestEntry, latestIssueTitle, latestIssueTitleEn, latestIssueStatus, reproductionCount } = profile;
  const pCopy = pickPersonCopy(person, locale);
  const s = latestEntry?.scores;
  const hasFieldTest = Boolean(latestEntry?.hasFieldTest || (person.oliverNote?.testerName && person.oliverNote?.sourceUrl));
  const seal = hasFieldTest
    ? `<rect x="854" y="136" width="262" height="54" fill="#FDF2F2" stroke="#9F1D22" stroke-width="2"/><rect x="859" y="141" width="252" height="44" fill="none" stroke="#9F1D22" stroke-opacity="0.4" stroke-width="1"/>${svgText(isEn ? '◆ Creator Field-Tested' : '◆ 精选博主实测认证', 985, 170, 19, '#9F1D22', 'sansBold', 'middle')}`
    : person.isBenchmark
      ? `<rect x="886" y="136" width="230" height="50" fill="#FEF9EC" stroke="#9A6700" stroke-width="1.8"/>${svgText(isEn ? '★ #1 Benchmark' : '★ 一号位标杆 · 证据认证', 1001, 168, 18, '#9A6700', 'sansBold', 'middle')}`
      : `<rect x="910" y="138" width="206" height="48" fill="#EFF2F6" stroke="#94A3B8" stroke-width="1.5"/>${svgText(isEn ? 'Evidence Verified' : '公开证据核验认证', 1013, 168, 17, '#475569', 'sansBold', 'middle')}`;
  const testedBoxVal = s
    ? (s.oliverBonus > 0 ? `+${formatScore(s.oliverBonus)}` : hasFieldTest ? (isEn ? 'Logged' : '已收录') : (isEn ? 'Pending' : '待测'))
    : '';
  const testedBoxActive = Boolean(s && (s.oliverBonus > 0 || hasFieldTest));
  const boxes = s
    ? `<rect x="76" y="388" width="220" height="126" fill="#0B2D52"/>${svgText(isEn ? 'Total Score / 100' : '综合总分 / 100', 98, 422, 15, '#CBD5E1', 'sans')}${svgText(formatScore(s.total), 98, 486, 54, '#FFF', 'mono')}` +
      [
        [316, isEn ? 'Repro (/40)' : '可复现（/40）', formatScore(s.reproducibility), '#0B2D52', '#F7F8FA', '#DCE1E8', '#475569'],
        [520, isEn ? 'Impact (/30)' : '受益规模（/30）', formatScore(s.impact), '#2F6690', '#F7F8FA', '#DCE1E8', '#475569'],
        [724, isEn ? '90d Consist (/20)' : '持续性（/20）', formatScore(s.consistency), '#475569', '#F7F8FA', '#DCE1E8', '#475569'],
        [928, isEn ? 'Tested (/+10)' : '实测加成（/+10）', testedBoxVal, testedBoxActive ? '#9F1D22' : '#64748B', testedBoxActive ? '#FDF2F2' : '#F7F8FA', testedBoxActive ? '#D99B9E' : '#DCE1E8', testedBoxActive ? '#9F1D22' : '#475569'],
      ].map(([x, lbl, val, col, bg, bd, lc]) => `<rect x="${x}" y="388" width="188" height="126" fill="${bg}" stroke="${bd}" stroke-width="1.2"/>${svgText(String(lbl), Number(x) + 20, 424, 15, String(lc), 'sans')}${svgText(String(val), Number(x) + 20, 480, isEn && (val === 'Pending' || val === 'Logged') ? 28 : val === '已收录' ? 30 : 38, String(col), 'mono')}`).join('')
    : '';
  const issueLabel = isEn ? (latestIssueTitleEn ?? latestIssueTitle ?? 'Latest Edition') : (latestIssueTitle ?? '最新月榜');
  const rankLabel = latestEntry
    ? isEn
      ? `${issueLabel} · Rank #${padRank(latestEntry.rank)}`
      : `${issueLabel} · 第 ${padRank(latestEntry.rank)} 名${latestIssueStatus === 'draft' ? ' · 候选草稿' : ''}`
    : isEn ? 'Practitioner Evidence Dossier' : '实践者公开档案';
  const metaLine = isEn
    ? `${person.handle}  ·  ${person.evidences.length} ${person.evidences.length === 1 ? 'evidence item' : 'evidence items'}${reproductionCount > 0 ? `  ·  ${reproductionCount} ${reproductionCount === 1 ? 'reproduction' : 'reproductions'}` : ''}`
    : `${person.handle}  ·  代表作品 ${person.evidences.length} 条${reproductionCount > 0 ? `  ·  第三方复现 ${reproductionCount} 条` : ''}`;
  const summaryLine = latestEntry ? pickEntryCopy(latestEntry, locale).oneLineReason : pCopy.bio;
  const footer = isEn
    ? `Captured: ${person.metricsCapturedAt ?? '2026-12-05'} · Full public evidence & copyable prompts`
    : `指标抓取：${person.metricsCapturedAt ?? '2026-12-05'} · 查看完整公开证据与可复制提示词`;
  const inner = `${svgText(rankLabel, 76, 154, 18, '#0B2D52', 'sansBold')}${seal}
    ${svgText(pCopy.name, 76, 224, isEn && pCopy.name.length > 22 ? 38 : 46, '#0D1626', 'sansBold')}${svgText(metaLine, 76, 262, 19, '#64748B', 'mono')}
    ${wrapText(summaryLine, isEn ? 82 : 72, 2).map((l, i) => svgText(l, 76, 310 + i * 31, isEn ? 19 : 21, '#334155', 'sans')).join('')}${boxes}`;
  return baseFrame(inner, latestEntry ? `RANK #${padRank(latestEntry.rank)}` : 'PRACTITIONER DOSSIER', footer, locale);
}

function buildWatchlistSvg(wl: WeeklyWatchlist, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const wlCopy = pickWatchlistCopy(wl, locale);
  const cards = wl.candidates.slice(0, 4).map((c, idx) => {
    const x = 76 + (idx % 2) * 536;
    const y = 326 + Math.floor(idx / 2) * 104;
    const name = isEn ? (c.i18n?.en?.name ?? c.name) : c.name;
    const areas = (isEn ? (c.i18n?.en?.focusAreas ?? c.focusAreas) : c.focusAreas).slice(0, 2).join(' / ');
    return `<rect x="${x}" y="${y}" width="512" height="86" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>
      ${svgText(name, x + 20, y + 34, 20, '#0D1626', 'sansBold')}
      ${svgText(`${c.handle} · ${areas}`, x + 20, y + 62, 14, '#64748B', 'mono')}
      ${svgText(isEn ? 'Est. Base' : '预估基础分', x + 492, y + 34, 12, '#64748B', 'sans', 'end')}
      ${svgText(formatScore(c.estimatedScore.total), x + 492, y + 64, 24, '#0B2D52', 'mono', 'end')}`;
  }).join('');
  const heading = isEn ? `Weekly Watchlist · ${wlCopy.weekLabel}` : `新晋观察名单 · ${wlCopy.weekLabel}`;
  const footer = isEn
    ? 'Weekly tracking of rising reproducible AI builders'
    : '每周追踪高可复现潜力实践者 · 连续达标进入月度正榜';
  const inner = `${svgText(`WEEKLY WATCHLIST · ${wl.id.toUpperCase()}`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 36 : 42, '#0D1626', 'sansBold')}
    ${wrapText(wlCopy.editorialNote, isEn ? 88 : 82, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 19, '#475569', 'sans')).join('')}${cards}`;
  return baseFrame(inner, `${wl.windowStart} ~ ${wl.windowEnd}`, footer, locale);
}

function buildTopicSvg(site: SiteConfig, topic: EnrichedTopic, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const tCopy = pickTopicCopy(topic, locale);
  const rows = topic.members.slice(0, 3).map((m, i) => {
    const pCopy = pickPersonCopy(m.person, locale);
    const y = 344 + i * 62;
    const scoreStr = m.latestEntry ? formatScore(m.latestEntry.scores.total) : '--';
    const rankStr = m.latestEntry ? `#${padRank(m.latestEntry.rank)}` : '--';
    return `<rect x="76" y="${y}" width="1048" height="50" fill="${i === 0 ? '#F8FAFC' : '#FFF'}" stroke="#DCE1E8" stroke-width="1"/>
      <rect x="76" y="${y}" width="4" height="50" fill="${i === 0 ? '#9A6700' : '#0B2D52'}"/>
      ${svgText(rankStr, 104, y + 32, 22, i === 0 ? '#9A6700' : '#0D1626', 'mono')}
      ${svgText(pCopy.name, 176, y + 31, 20, '#0D1626', 'sansBold')}
      ${svgText(m.person.handle, 430, y + 30, 16, '#64748B', 'mono')}
      ${svgText(scoreStr, 1098, y + 32, 22, '#0B2D52', 'mono', 'end')}`;
  }).join('');
  const sub = isEn
    ? `${topic.members.length} Ranked Practitioners · Top Builders in This Topic`
    : `收录 ${topic.members.length} 位上榜实践者 · 本主题前列代表`;
  const footer = isEn
    ? `${site.siteEnglishName} · Curated Topic Hub · ${topic.slug}`
    : `${site.siteName} · 专题聚合索引 · ${topic.slug}`;
  const inner = `${svgText(`TOPIC HUB · ${topic.slug.toUpperCase()}`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(tCopy.name, 76, 212, isEn ? 38 : 40, '#0D1626', 'sansBold')}
    ${wrapText(tCopy.description, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}
    ${svgText(sub, 76, 330, 14, '#64748B', 'sansBold')}${rows}`;
  return baseFrame(inner, `${topic.members.length} ${isEn ? 'BUILDERS' : '位实践者'}`, footer, locale);
}

function formatOgPrice(inP: number | null, outP: number | null, isEn: boolean): string {
  if (inP === null || outP === null) return isEn ? 'Price N/A' : '价格未获取';
  const fmt = (n: number) => (n >= 1 ? n.toFixed(2) : n.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''));
  return `$${fmt(inP)} / $${fmt(outP)}`;
}

function buildModelsSvg(site: SiteConfig, models: ModelsLeaderboard, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const rows = models.entries.slice(0, 3).map((m, i) => {
    const y = 344 + i * 62;
    const price = formatOgPrice(m.inputPricePerM, m.outputPricePerM, isEn);
    const badge = m.isOpenWeights
      ? `<rect x="742" y="${y + 11}" width="112" height="28" fill="#ECF7F1" stroke="#146C43" stroke-width="1.2"/>${svgText(isEn ? 'Open' : '开源权重', 798, y + 30, 12.5, '#146C43', 'sansBold', 'middle')}`
      : `<rect x="742" y="${y + 11}" width="112" height="28" fill="#EFF2F6" stroke="#CBD3DE" stroke-width="1"/>${svgText(isEn ? 'Closed API' : '闭源 API', 798, y + 30, 12.5, '#475569', 'sans', 'middle')}`;
    return `<rect x="76" y="${y}" width="1048" height="50" fill="${i === 0 ? '#F8FAFC' : '#FFF'}" stroke="#DCE1E8" stroke-width="1"/>
      <rect x="76" y="${y}" width="4" height="50" fill="${i === 0 ? '#9A6700' : '#0B2D52'}"/>
      ${svgText(`#${padRank(m.rank)}`, 104, y + 32, 22, i === 0 ? '#9A6700' : '#0D1626', 'mono')}
      ${svgText(m.name.slice(0, 26), 176, y + 31, 20, '#0D1626', 'sansBold')}
      ${svgText(m.organization.slice(0, 18), 520, y + 30, 15, '#64748B', 'mono')}${badge}
      ${svgText(price, 998, y + 30, 14, '#475569', 'mono', 'end')}
      ${svgText(m.eciScore.toFixed(1), 1102, y + 32, 22, '#0B2D52', 'mono', 'end')}`;
  }).join('');
  const heading = isEn ? 'AI Model Leaderboard · ECI & API Pricing' : '大模型实测榜 · Epoch ECI 与实时 API 价格';
  const lead = isEn
    ? `${models.stats.totalModels} ranked LLMs (${models.stats.openWeightsCount} open weights, ${models.stats.pricedCount} with live OpenRouter pricing). Synced daily.`
    : `收录 ${models.stats.totalModels} 个主流模型（开源权重 ${models.stats.openWeightsCount} 个 · 含实时价 ${models.stats.pricedCount} 个 · 国产 ${models.stats.chineseLabCount} 个），每日同步。`;
  const sub = isEn ? 'Top 3 by Epoch Capabilities Index (ECI · CC BY 4.0)' : '当前 Epoch AI 综合能力指数（ECI）前三名';
  const footer = isEn
    ? `${site.siteEnglishName} · Synced ${models.capturedDate} · Epoch AI (CC BY) + OpenRouter`
    : `${site.siteName} · 同步于 ${models.capturedDate} · Epoch AI (CC BY) + OpenRouter`;
  const inner = `${svgText(`MODEL LEADERBOARD · ${models.capturedDate}`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 34 : 38, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}
    ${svgText(sub, 76, 330, 14, '#64748B', 'sansBold')}${rows}`;
  return baseFrame(inner, `${models.stats.totalModels} MODELS`, footer, locale);
}

function buildDigestSvg(site: SiteConfig, digest: DailyDigest, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const items = digest.items.slice(0, 3);
  const rows = items.map((item, i) => {
    const y = 344 + i * 62;
    const title = isEn ? (item.i18n?.en?.title ?? item.title) : item.title;
    const src = isEn ? item.sourceNameEn : item.sourceName;
    const line = wrapText(title, isEn ? 62 : 52, 1)[0] ?? title.slice(0, 48);
    return `<rect x="76" y="${y}" width="1048" height="50" fill="${i === 0 ? '#F8FAFC' : '#FFF'}" stroke="#DCE1E8" stroke-width="1"/>
      <rect x="76" y="${y}" width="4" height="50" fill="#0B2D52"/>
      ${svgText(item.publishedAt.slice(5), 98, y + 31, 15, '#64748B', 'mono')}
      ${svgText(line, 174, y + 31, 18, '#0D1626', 'sansBold')}
      ${svgText(src.slice(0, 20), 1102, y + 30, 14, '#0B2D52', 'mono', 'end')}`;
  }).join('');
  const okCount = digest.sources.filter((s) => s.status === 'ok').length;
  const heading = isEn ? 'AI Daily Digest · Primary Lab & Builder Feed' : 'AI 精选动态 · 一手官方发布与工程实践';
  const lead = isEn
    ? `${digest.items.length} curated primary-source updates across ${okCount} labs, tools, papers, and builders. Direct source links, synced daily.`
    : `直连 ${okCount} 个官方博客、开源社区与实践者一手信源，精选 ${digest.items.length} 条高信噪比动态，每日定时同步。`;
  const sub = isEn ? 'Latest Verified Primary Updates' : '最新一手精选动态';
  const footer = isEn
    ? `${site.siteEnglishName} · Daily Primary Digest · Synced ${digest.capturedDate}`
    : `${site.siteName} · 一手信源每日精选 · 同步于 ${digest.capturedDate}`;
  const inner = `${svgText(`PRIMARY AI DIGEST · ${digest.capturedDate}`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 34 : 38, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}
    ${svgText(sub, 76, 330, 14, '#64748B', 'sansBold')}${rows}`;
  return baseFrame(inner, `${digest.items.length} UPDATES`, footer, locale);
}

function buildSubscribeSvg(site: SiteConfig, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const heading = isEn ? 'Subscribe · Daily AI Digest & Model Alerts' : '免费订阅 · 每日 AI 精选与模型榜推送';
  const lead = isEn
    ? 'Get daily 08:35 CST briefings via Email (Brevo Double Opt-in), Feishu / WeCom / DingTalk Group Bots, or zero-signup RSS feeds.'
    : '每天 08:35 自动送达：支持免费邮箱双确认订阅、飞书 / 企业微信 / 钉钉群机器人卡片推送，以及免注册 RSS 与社群播报稿。';
  const cards = [
    [76, isEn ? 'Email Briefing' : '邮箱订阅', isEn ? 'Daily or Weekly · 1-Click Unsubscribe' : '每日 / 每周 · 双确认 · 一键退订'],
    [438, isEn ? 'Group Bot Webhook' : '飞书 / 企微 / 钉钉', isEn ? 'Interactive Card · Unlimited Group Size' : '官方群机器人卡片 · 0 元不限人数'],
    [800, isEn ? 'RSS & Daily Brief' : 'RSS & 社群播报稿', isEn ? '/digest/rss.xml · Copy-Ready Brief' : '/digest/rss.xml · 一键复制播报'],
  ]
    .map(
      ([x, title, sub]) =>
        `<rect x="${x}" y="352" width="324" height="148" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>
        <rect x="${x}" y="352" width="324" height="4" fill="#0B2D52"/>
        ${svgText(String(title), Number(x) + 20, 404, 22, '#0D1626', 'sansBold')}
        ${wrapText(String(sub), 26, 2).map((l, idx) => svgText(l, Number(x) + 20, 444 + idx * 24, 15, '#475569', 'sans')).join('')}`
    )
    .join('');
  const footer = isEn
    ? `${site.siteEnglishName} · Free Subscription Center · allin2088.com/en/subscribe/`
    : `${site.siteName} · 免费订阅中心 · allin2088.com/subscribe/`;
  const inner = `${svgText('FREE DAILY DISPATCH · 08:35 CST', 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 34 : 38, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}${cards}`;
  return baseFrame(inner, 'FREE PUSH', footer, locale);
}

function buildModelDetailSvg(
  site: SiteConfig,
  model: ModelEntry,
  models: ModelsLeaderboard,
  isPareto: boolean,
  locale: Locale = 'zh'
): string {
  const isEn = locale === 'en';
  const ci =
    model.eciCiLow !== null && model.eciCiHigh !== null
      ? `${model.eciCiLow.toFixed(1)}–${model.eciCiHigh.toFixed(1)}`
      : isEn
        ? 'N/A'
        : '未获取';
  const blended = computeBlendedPrice(model.inputPricePerM, model.outputPricePerM);
  const priceLine =
    model.inputPricePerM !== null && model.outputPricePerM !== null
      ? `${fmtModelUsd(model.inputPricePerM, locale)} / ${fmtModelUsd(model.outputPricePerM, locale)}`
      : isEn
        ? 'N/A'
        : '未获取';
  const badge = isPareto
    ? `<rect x="840" y="136" width="276" height="50" fill="#ECF7F1" stroke="#146C43" stroke-width="1.8"/>${svgText(isEn ? '◆ Pareto Value Frontier' : '◆ Pareto 性价比前沿', 978, 168, 18, '#146C43', 'sansBold', 'middle')}`
    : model.isOpenWeights
      ? `<rect x="896" y="136" width="220" height="50" fill="#ECF7F1" stroke="#146C43" stroke-width="1.6"/>${svgText(isEn ? 'Open Weights' : '开源权重模型', 1006, 168, 18, '#146C43', 'sansBold', 'middle')}`
      : `<rect x="906" y="136" width="210" height="50" fill="#EFF2F6" stroke="#94A3B8" stroke-width="1.4"/>${svgText(isEn ? 'Closed API' : '闭源 API 模型', 1011, 168, 18, '#475569', 'sansBold', 'middle')}`;
  const boxes =
    `<rect x="76" y="378" width="240" height="134" fill="#0B2D52"/>` +
    svgText(isEn ? 'Epoch ECI Score' : 'Epoch ECI 综合分', 98, 412, 15, '#CBD5E1', 'sans') +
    svgText(model.eciScore.toFixed(2), 98, 474, 48, '#FFF', 'mono') +
    svgText(`95% CI: ${ci}`, 98, 499, 13, '#94A3B8', 'mono') +
    [
      [336, isEn ? 'Global Rank' : '全球实测排名', `#${padRank(model.rank)} / ${models.stats.totalModels}`, '#0B2D52'],
      [608, isEn ? 'API Price / 1M (In / Out)' : 'API 价格 / 1M（入 / 出）', priceLine, '#2F6690'],
      [880, isEn ? 'Context · 3:1 Blend' : '上下文 · 3:1 均价', `${fmtModelContext(model.contextLength, locale)} · ${fmtModelUsd(blended, locale)}`, '#0D1626'],
    ]
      .map(
        ([x, lbl, val, col]) =>
          `<rect x="${x}" y="378" width="252" height="134" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>` +
          svgText(String(lbl), Number(x) + 18, 414, 14, '#475569', 'sans') +
          svgText(String(val), Number(x) + 18, 472, String(val).length > 15 ? 24 : 30, String(col), 'mono')
      )
      .join('');
  const meta = `${model.organization} · ${model.country}${model.releaseDate ? ` · ${model.releaseDate}` : ''}`;
  const lead = isEn
    ? `Live Epoch AI ECI benchmark dossier & OpenRouter per-1M-token API pricing for ${model.name}. Compare costs side by side on allin2088.com.`
    : `${model.name} 实时 Epoch ECI 综合能力与 OpenRouter API 定价档案，支持一键横向对比与月度 Token 成本测算。`;
  const footer = isEn
    ? `${site.siteEnglishName} · Synced ${models.capturedDate} · Epoch AI (CC BY 4.0) + OpenRouter`
    : `${site.siteName} · 同步于 ${models.capturedDate} · Epoch AI (CC BY 4.0) + OpenRouter`;
  const inner = `${svgText(`MODEL DOSSIER · RANK #${padRank(model.rank)}`, 76, 152, 15, '#0B2D52', 'mono', 'start', 1.2)}${badge}
    ${svgText(model.name, 76, 224, model.name.length > 20 ? 38 : 44, '#0D1626', 'sansBold')}
    ${svgText(meta, 76, 262, 18, '#64748B', 'mono')}
    ${wrapText(lead, isEn ? 84 : 74, 2).map((l, i) => svgText(l, 76, 308 + i * 28, 18, '#334155', 'sans')).join('')}${boxes}`;
  return baseFrame(inner, `ECI ${model.eciScore.toFixed(1)}`, footer, locale);
}

function buildModelCompareSvg(site: SiteConfig, models: ModelsLeaderboard, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const heading = isEn ? 'AI Model Compare & API Cost Calculator' : '大模型横向对比与 API 成本计算器';
  const lead = isEn
    ? `Compare ${models.stats.totalModels} LLMs side by side across Epoch ECI scores, 95% CI overlap, Pareto value frontier, and monthly token spend.`
    : `横向对比 ${models.stats.totalModels} 款主流大模型的 Epoch ECI 评分、95% 置信区间、Pareto 性价比前沿与月度 API Token 费用。`;
  const top3 = models.entries.slice(0, 3);
  const cols = top3
    .map((m, idx) => {
      const x = 76 + idx * 360;
      const p = formatOgPrice(m.inputPricePerM, m.outputPricePerM, isEn);
      return `<rect x="${x}" y="346" width="332" height="162" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>
        <rect x="${x}" y="346" width="332" height="4" fill="${idx === 0 ? '#9A6700' : '#0B2D52'}"/>
        ${svgText(`#${padRank(m.rank)} · ${m.organization}`, x + 18, 378, 13, '#64748B', 'mono')}
        ${svgText(m.name.slice(0, 22), x + 18, 412, 20, '#0D1626', 'sansBold')}
        ${svgText(`ECI ${m.eciScore.toFixed(2)}`, x + 18, 452, 24, '#0B2D52', 'mono')}
        ${svgText(`${p} / 1M`, x + 18, 486, 15, '#475569', 'mono')}`;
    })
    .join('');
  const footer = isEn
    ? `${site.siteEnglishName} · Live Pricing Synced ${models.capturedDate} · Shareable URL Comparison`
    : `${site.siteName} · 价格同步于 ${models.capturedDate} · 支持一键分享对比链接`;
  const inner = `${svgText(`INTERACTIVE TOOL · ${models.stats.totalModels} MODELS`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 36 : 40, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}${cols}`;
  return baseFrame(inner, 'COMPARE & COST', footer, locale);
}

function buildPromptsSvg(site: SiteConfig, totalPrompts: number, totalAuthors: number, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const heading = isEn ? 'Verified AI Prompts & Agent Workflows' : '可复现 AI 实战提示词与工作流库';
  const lead = isEn
    ? `${totalPrompts} copyable prompts, AGENTS.md audits, and CLI workflows from ${totalAuthors} ranked practitioners—every item backed by primary links and reproductions.`
    : `汇总 ${totalAuthors} 位上榜 AI 实战者公开验证的 ${totalPrompts} 条提示词与工作流命令，全部附原始出处、场景筛选与一键复制。`;
  const cards = [
    [76, isEn ? 'Coding Agents' : 'Coding Agents', isEn ? 'Skills, AGENTS.md audits & IDE workflows' : '技能框架、AGENTS.md 审计与编码流程'],
    [438, isEn ? 'Prompt Engineering' : '提示词与审计', isEn ? 'Copy-paste system prompts with eval proof' : '可直接复制的系统提示词与消融评测'],
    [800, isEn ? 'Primary Provenance' : '100% 证据溯源', isEn ? 'Linked to author dossiers & reproductions' : '每条直连作者档案与社区复现记录'],
  ]
    .map(
      ([x, title, sub]) =>
        `<rect x="${x}" y="352" width="324" height="148" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>
        <rect x="${x}" y="352" width="324" height="4" fill="#0B2D52"/>
        ${svgText(String(title), Number(x) + 20, 404, 21, '#0D1626', 'sansBold')}
        ${wrapText(String(sub), 28, 2).map((l, idx) => svgText(l, Number(x) + 20, 444 + idx * 24, 15, '#475569', 'sans')).join('')}`
    )
    .join('');
  const footer = isEn
    ? `${site.siteEnglishName} · Verified Prompts Library · allin2088.com/en/prompts/`
    : `${site.siteName} · 证据绑定型提示词索引 · allin2088.com/prompts/`;
  const inner = `${svgText(`VERIFIED PROMPTS · ${totalPrompts} ARTIFACTS`, 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 36 : 40, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}${cards}`;
  return baseFrame(inner, `${totalPrompts} PROMPTS`, footer, locale);
}

function buildSubmitSvg(site: SiteConfig, locale: Locale = 'zh'): string {
  const isEn = locale === 'en';
  const heading = isEn ? 'Nominate, Submit Repros & Follow Alerts' : '提名实战者、提交复现与订阅更新';
  const lead = isEn
    ? 'Help expand the global AI Practitioners Index: nominate hands-on builders, log third-party reproductions, or follow monthly releases via RSS, GitHub & X.'
    : '共建全球 AI 实践者权威索引：提交符合 Rubric v1.0 的新实战者与第三方复现链接，或免注册订阅月榜 RSS 与每日社群播报。';
  const cards = [
    [76, isEn ? 'Nominate Builders' : '提名新实践者', isEn ? 'Rubric v1.0 · Zero pay-to-rank' : 'R >= 12 · 零付费上榜透明审核'],
    [438, isEn ? 'Submit Repro (R3)' : '提交复现证据', isEn ? 'Public proof boosts author R3 score' : '真实跑通记录计入第三方复现账本'],
    [800, isEn ? 'Follow & RSS' : '免注册订阅与日报', isEn ? 'RSS · GitHub Watch · Copy Brief' : 'RSS · GitHub 提醒 · 一键复制日报'],
  ]
    .map(
      ([x, title, sub]) =>
        `<rect x="${x}" y="352" width="324" height="148" fill="#F7F8FA" stroke="#DCE1E8" stroke-width="1.2"/>
        <rect x="${x}" y="352" width="324" height="4" fill="#0B2D52"/>
        ${svgText(String(title), Number(x) + 20, 404, 21, '#0D1626', 'sansBold')}
        ${wrapText(String(sub), 28, 2).map((l, idx) => svgText(l, Number(x) + 20, 444 + idx * 24, 15, '#475569', 'sans')).join('')}`
    )
    .join('');
  const footer = isEn
    ? `${site.siteEnglishName} · Community Submissions & Feeds · allin2088.com/en/submit/`
    : `${site.siteName} · 社区提名与免注册订阅中心 · allin2088.com/submit/`;
  const inner = `${svgText('COMMUNITY · NOMINATIONS & ZERO-SIGNUP FEEDS', 76, 152, 14, '#0B2D52', 'mono', 'start', 1.2)}
    ${svgText(heading, 76, 212, isEn ? 36 : 40, '#0D1626', 'sansBold')}
    ${wrapText(lead, isEn ? 88 : 80, 2).map((l, i) => svgText(l, 76, 256 + i * 28, 18, '#475569', 'sans')).join('')}${cards}`;
  return baseFrame(inner, 'SUBMIT & FOLLOW', footer, locale);
}

const CACHE_DIR = path.resolve(process.cwd(), '.astro/og-cache');
const hashSvg = (svg: string) => crypto.createHash('sha256').update(getFontKit().fingerprint).update('\0').update(svg).digest('hex').slice(0, 24);

async function rasterizeSvg(svg: string): Promise<Uint8Array> {
  const mem = (G.__ogMemCache ??= new Map<string, Uint8Array>());
  const key = hashSvg(svg);
  const memHit = mem.get(key);
  if (memHit) return memHit;

  const useDisk = process.env.OG_NO_CACHE !== '1';
  const cacheFile = path.join(CACHE_DIR, `${key}.png`);
  if (useDisk && fs.existsSync(cacheFile)) {
    const png = new Uint8Array(fs.readFileSync(cacheFile));
    mem.set(key, png);
    return png;
  }
  const kit = getFontKit();
  const opts: ResvgRenderOptions = kit.mode === 'ttf'
    ? { fitTo: { mode: 'width', value: 1200 }, font: { loadSystemFonts: false } }
    : { fitTo: { mode: 'width', value: 1200 }, font: { fontFiles: kit.fallbackFiles, loadSystemFonts: kit.fallbackFiles.length === 0 } };
  const png = new Uint8Array((await renderAsync(svg, opts)).asPng());
  mem.set(key, png);
  if (useDisk) { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(cacheFile, png); }
  return png;
}

function prewarmAllOg(): Promise<void> {
  return (G.__ogPrewarmPromise ??= (async () => {
    const ds = getDataset();
    const locales: Locale[] = ['zh', 'en'];
    const svgs = new Set<string>();
    for (const loc of locales) {
      for (const i of ds.issues) svgs.add(buildIssueSvg(ds.site, i, loc));
      for (const p of ds.personProfiles.values()) svgs.add(buildPersonSvg(p, loc));
      for (const w of ds.watchlists) svgs.add(buildWatchlistSvg(w, loc));
      for (const t of ds.topics) svgs.add(buildTopicSvg(ds.site, t, loc));
      if (ds.models) {
        svgs.add(buildModelsSvg(ds.site, ds.models, loc));
        svgs.add(buildModelCompareSvg(ds.site, ds.models, loc));
      }
      if (ds.digest) svgs.add(buildDigestSvg(ds.site, ds.digest, loc));
      if (ds.promptLibrary.length > 0) {
        const authors = new Set(ds.promptLibrary.map((p) => p.profile.person.id)).size;
        svgs.add(buildPromptsSvg(ds.site, ds.promptLibrary.length, authors, loc));
      }
      svgs.add(buildSubscribeSvg(ds.site, loc));
      svgs.add(buildSubmitSvg(ds.site, loc));
    }
    await Promise.all([...svgs].map(rasterizeSvg));
  })());
}

export const renderDefaultOg = async (site: SiteConfig, latestIssue: EnrichedIssue, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildIssueSvg(site, latestIssue, locale)));
export const renderIssueOg = async (site: SiteConfig, issue: EnrichedIssue, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildIssueSvg(site, issue, locale)));
export const renderPersonOg = async (profile: PersonProfile, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildPersonSvg(profile, locale)));
export const renderWatchlistOg = async (watchlist: WeeklyWatchlist, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildWatchlistSvg(watchlist, locale)));
export const renderTopicOg = async (site: SiteConfig, topic: EnrichedTopic, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildTopicSvg(site, topic, locale)));
export const renderModelsOg = async (site: SiteConfig, models: ModelsLeaderboard, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildModelsSvg(site, models, locale)));
export const renderModelDetailOg = async (
  site: SiteConfig,
  model: ModelEntry,
  models: ModelsLeaderboard,
  isPareto: boolean,
  locale: Locale = 'zh'
) => rasterizeSvg(buildModelDetailSvg(site, model, models, isPareto, locale));
export const renderModelCompareOg = async (site: SiteConfig, models: ModelsLeaderboard, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildModelCompareSvg(site, models, locale)));
export const renderPromptsOg = async (
  site: SiteConfig,
  totalPrompts: number,
  totalAuthors: number,
  locale: Locale = 'zh'
) => (await prewarmAllOg(), rasterizeSvg(buildPromptsSvg(site, totalPrompts, totalAuthors, locale)));
export const renderDigestOg = async (site: SiteConfig, digest: DailyDigest, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildDigestSvg(site, digest, locale)));
export const renderSubscribeOg = async (site: SiteConfig, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildSubscribeSvg(site, locale)));
export const renderSubmitOg = async (site: SiteConfig, locale: Locale = 'zh') =>
  (await prewarmAllOg(), rasterizeSvg(buildSubmitSvg(site, locale)));
export const pngResponse = (png: Uint8Array) =>
  new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
