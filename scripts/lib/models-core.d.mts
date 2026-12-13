export interface WorkloadPreset {
  id: string;
  inputM: number;
  outputM: number;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}

export interface ComparePreset {
  id: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  modelIds: string[];
}

export interface ModelRelations<T> {
  prevRank: T | null;
  nextRank: T | null;
  sameLab: T[];
  similarEci: T[];
  cheaperPeers: T[];
  blendedPrice: number | null;
}

export declare const WORKLOAD_PRESETS: WorkloadPreset[];
export declare function computeBlendedPrice(
  inputPricePerM: number | null | undefined,
  outputPricePerM: number | null | undefined,
  inputWeight?: number
): number | null;
export declare function estimateMonthlyCost(
  model: { inputPricePerM: number | null; outputPricePerM: number | null },
  inputM: number,
  outputM: number,
  cacheHitPct?: number
): number | null;
export declare function compareEciConfidence(
  a: { eciScore: number; eciCiLow: number | null; eciCiHigh: number | null },
  b: { eciScore: number; eciCiLow: number | null; eciCiHigh: number | null }
): 'overlap' | 'a-higher' | 'b-higher' | 'unknown';
export declare function computeParetoFrontier<
  T extends { id: string; eciScore: number; inputPricePerM: number | null; outputPricePerM: number | null },
>(entries: T[]): { ids: Set<string>; frontier: Array<T & { blendedPrice: number }> };
export declare function buildModelRelationsMap<
  T extends {
    id: string;
    rank: number;
    organization: string;
    eciScore: number;
    isOpenWeights: boolean;
    country: string;
    inputPricePerM: number | null;
    outputPricePerM: number | null;
  },
>(entries: T[]): Map<string, ModelRelations<T>>;
export declare function buildFeaturedComparePresets<
  T extends {
    id: string;
    name: string;
    rank: number;
    isOpenWeights: boolean;
    country: string;
    inputPricePerM: number | null;
    eciScore: number;
  },
>(entries: T[]): ComparePreset[];
