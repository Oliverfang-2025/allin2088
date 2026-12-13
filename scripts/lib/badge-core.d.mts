export declare function estimateBadgeTextWidth(text: string): number;
export declare function renderFlatBadgeSvg(opts: {
  leftText: string;
  rightText: string;
  leftBg?: string;
  rightBg?: string;
  title?: string;
}): string;
export declare function buildPersonBadgeSvg(opts: {
  name: string;
  rank: number | null;
  total: number | null;
  hasFieldTest: boolean;
  locale?: 'zh' | 'en';
}): string;
export declare function buildModelBadgeSvg(opts: {
  name: string;
  rank: number;
  eciScore: number;
  inputPricePerM: number | null;
  outputPricePerM: number | null;
  isPareto: boolean;
}): string;
