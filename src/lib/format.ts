export function padRank(rank: number): string {
  return String(rank).padStart(2, '0');
}

export function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('zh-CN').format(n);
}

export function formatNullableNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return '未获取';
  return formatNumber(n);
}

export function formatIssueCode(issueId: string): string {
  return issueId.replace('-', '.');
}

export function formatDateCn(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

export type RankDelta =
  | { kind: 'first'; label: '首期'; value: null }
  | { kind: 'new'; label: 'NEW'; value: null }
  | { kind: 'up'; label: string; value: number }
  | { kind: 'down'; label: string; value: number }
  | { kind: 'same'; label: '—'; value: 0 };

export function computeRankDelta(currentRank: number, previousRank: number | null): RankDelta {
  if (previousRank === null) {
    return { kind: 'new', label: 'NEW', value: null };
  }
  const diff = previousRank - currentRank;
  if (diff > 0) {
    return { kind: 'up', label: `▲ ${diff}`, value: diff };
  }
  if (diff < 0) {
    return { kind: 'down', label: `▼ ${Math.abs(diff)}`, value: diff };
  }
  return { kind: 'same', label: '—', value: 0 };
}
