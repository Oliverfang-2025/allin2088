const zhNumberFormat = new Intl.NumberFormat('zh-CN');

export function formatNumber(n) {
  return zhNumberFormat.format(n);
}

export function formatNullableNumber(n) {
  if (n === null || n === undefined) return '未获取';
  return formatNumber(n);
}

/**
 * 格式化周观察候选人近期代表证据指标：
 * - 优先展示非空 bookmarks（默认标签「收藏」）
 * - 当 bookmarks 缺失且 stars 非空时，展示 stars（默认标签「Stars」）
 * - 两者皆不可用时，保留「未获取」
 */
export function formatWatchlistEvidenceMetric(evidence) {
  if (evidence.bookmarks !== null && evidence.bookmarks !== undefined) {
    return `${evidence.metricLabel ?? '收藏'} ${formatNumber(evidence.bookmarks)}`;
  }
  if (evidence.stars !== null && evidence.stars !== undefined) {
    return `${evidence.metricLabel ?? 'Stars'} ${formatNumber(evidence.stars)}`;
  }
  return `${evidence.metricLabel ?? '收藏'} 未获取`;
}
