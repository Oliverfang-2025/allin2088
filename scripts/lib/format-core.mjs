const zhNumberFormat = new Intl.NumberFormat('zh-CN');
const enNumberFormat = new Intl.NumberFormat('en-US');
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const XML_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;

export function formatNumber(n, locale = 'zh') {
  return (locale === 'en' ? enNumberFormat : zhNumberFormat).format(n);
}

export function formatNullableNumber(n, locale = 'zh') {
  if (n === null || n === undefined) return locale === 'en' ? 'N/A' : '未获取';
  return formatNumber(n, locale);
}

export function formatWatchlistEvidenceMetric(evidence, locale = 'zh') {
  const isEn = locale === 'en';
  const defaultBookmarkLabel = isEn ? 'Bookmarks' : '收藏';
  const missingLabel = isEn ? 'N/A' : '未获取';
  if (evidence.bookmarks !== null && evidence.bookmarks !== undefined) {
    return `${evidence.metricLabel ?? defaultBookmarkLabel} ${formatNumber(evidence.bookmarks, locale)}`;
  }
  if (evidence.stars !== null && evidence.stars !== undefined) {
    return `${evidence.metricLabel ?? 'Stars'} ${formatNumber(evidence.stars, locale)}`;
  }
  return `${evidence.metricLabel ?? defaultBookmarkLabel} ${missingLabel}`;
}

export function padRank(rank) {
  return String(rank).padStart(2, '0');
}

export function formatScore(score) {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function formatIssueCode(issueId) {
  return issueId.replace('-', '.');
}

export function formatDateCn(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return !y || !m || !d ? dateStr : `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

export function formatDateEn(dateStr) {
  const [y, m, d] = dateStr.split('-');
  const mIdx = Number(m) - 1;
  if (!y || !m || !d || mIdx < 0 || mIdx > 11) return dateStr;
  return `${EN_MONTHS[mIdx]} ${Number(d)}, ${y}`;
}

export function nextMonthId(issueId) {
  const [y, m] = issueId.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function computeRankDelta(currentRank, previousRank) {
  if (previousRank === null) return { kind: 'new', label: 'NEW', value: null };
  const diff = previousRank - currentRank;
  if (diff > 0) return { kind: 'up', label: `▲ ${diff}`, value: diff };
  if (diff < 0) return { kind: 'down', label: `▼ ${Math.abs(diff)}`, value: diff };
  return { kind: 'same', label: '—', value: 0 };
}

export function escapeXml(str) {
  return String(str)
    .toWellFormed()
    .replace(XML_CTRL_RE, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function visualLength(ch) {
  return (ch.codePointAt(0) ?? 0) > 0x2e80 ? 2 : 1.05;
}

export function wrapText(text, maxUnitsPerLine, maxLines) {
  if (maxLines < 1) return [];
  const chars = Array.from(String(text).toWellFormed().trim());
  const lines = [];
  let cur = [];
  let units = 0;

  for (const ch of chars) {
    const w = visualLength(ch);
    if (units + w > maxUnitsPerLine && cur.length > 0) {
      if (lines.length + 1 >= maxLines) {
        while (cur.length > 0 && units + 1.5 > maxUnitsPerLine) {
          if (cur.length === 1 && maxUnitsPerLine < 1.5) break;
          units -= visualLength(cur.pop());
        }
        lines.push(`${cur.join('')}…`);
        return lines;
      }
      lines.push(cur.join(''));
      cur = [ch];
      units = w;
    } else {
      cur.push(ch);
      units += w;
    }
  }
  if (cur.length > 0) lines.push(cur.join(''));
  return lines.slice(0, maxLines);
}

export function safeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
