import {
  WORKLOAD_PRESETS,
  buildFeaturedComparePresets,
  buildModelRelationsMap,
  compareEciConfidence,
  computeBlendedPrice,
  computeParetoFrontier,
  estimateMonthlyCost,
  type ComparePreset,
  type ModelRelations,
  type WorkloadPreset,
} from '../../scripts/lib/models-core.mjs';
import type { ModelEntry } from './schema';
import type { Locale } from './i18n';

export {
  WORKLOAD_PRESETS,
  buildFeaturedComparePresets,
  buildModelRelationsMap,
  compareEciConfidence,
  computeBlendedPrice,
  computeParetoFrontier,
  estimateMonthlyCost,
  type ComparePreset,
  type ModelRelations,
  type WorkloadPreset,
};

export function fmtModelUsd(val: number | null | undefined, locale: Locale): string {
  if (val === null || val === undefined) return locale === 'en' ? 'N/A' : '未获取';
  if (val === 0) return '$0';
  if (val >= 1) return `$${val.toFixed(2).replace(/\.00$/, '')}`;
  return `$${val.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function fmtMonthlyUsd(val: number | null | undefined, locale: Locale): string {
  if (val === null || val === undefined) return locale === 'en' ? 'N/A' : '未获取';
  if (val === 0) return '$0.00';
  if (val >= 1000) return `$${Math.round(val).toLocaleString('en-US')}`;
  if (val >= 100) return `$${val.toFixed(1).replace(/\.0$/, '')}`;
  return `$${val.toFixed(2)}`;
}

export function fmtModelContext(val: number | null | undefined, locale: Locale): string {
  if (val === null || val === undefined) return locale === 'en' ? 'N/A' : '未获取';
  if (val >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, '')}M`;
  }
  return `${Math.round(val / 1000)}K`;
}

export function getModelPricePercentile(entries: ModelEntry[], target: ModelEntry): number | null {
  const myBlended = computeBlendedPrice(target.inputPricePerM, target.outputPricePerM);
  if (myBlended === null) return null;
  const priced = entries
    .map((e) => computeBlendedPrice(e.inputPricePerM, e.outputPricePerM))
    .filter((v): v is number => v !== null);
  if (priced.length === 0) return null;
  const moreExpensive = priced.filter((p) => p > myBlended).length;
  return Math.round((moreExpensive / priced.length) * 100);
}
