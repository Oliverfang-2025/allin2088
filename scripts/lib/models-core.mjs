/**
 * Pure, deterministic model analytics, Pareto value frontier, cost estimation,
 * and cross-linking helpers shared between Astro views and unit tests.
 */

export const WORKLOAD_PRESETS = [
  {
    id: 'light',
    inputM: 5,
    outputM: 1.5,
    labelZh: '个人轻度',
    labelEn: 'Solo Light',
    descZh: '5M 输入 / 1.5M 输出 Token',
    descEn: '5M input / 1.5M output tokens',
  },
  {
    id: 'agent',
    inputM: 40,
    outputM: 10,
    labelZh: 'Coding Agent 日常',
    labelEn: 'Coding Agent Daily',
    descZh: '40M 输入 / 10M 输出 Token',
    descEn: '40M input / 10M output tokens',
  },
  {
    id: 'prod',
    inputM: 200,
    outputM: 50,
    labelZh: '团队 / 生产 API',
    labelEn: 'Team / Production',
    descZh: '200M 输入 / 50M 输出 Token',
    descEn: '200M input / 50M output tokens',
  },
];

/**
 * Computes 3:1 input/output blended USD price per 1M tokens.
 * @param {number | null | undefined} inputPricePerM
 * @param {number | null | undefined} outputPricePerM
 * @param {number} [inputWeight=0.75]
 * @returns {number | null}
 */
export function computeBlendedPrice(inputPricePerM, outputPricePerM, inputWeight = 0.75) {
  if (
    typeof inputPricePerM !== 'number' ||
    !Number.isFinite(inputPricePerM) ||
    typeof outputPricePerM !== 'number' ||
    !Number.isFinite(outputPricePerM)
  ) {
    return null;
  }
  const w = Math.max(0, Math.min(1, inputWeight));
  const val = inputPricePerM * w + outputPricePerM * (1 - w);
  return Math.round(val * 10000) / 10000;
}

/**
 * Estimates monthly USD API spend for given monthly input/output token volumes (in millions).
 * When cacheHitPct > 0, applies standard 90% discount on the cached input share.
 * @param {{ inputPricePerM: number | null; outputPricePerM: number | null }} model
 * @param {number} inputM
 * @param {number} outputM
 * @param {number} [cacheHitPct=0]
 * @returns {number | null}
 */
export function estimateMonthlyCost(model, inputM, outputM, cacheHitPct = 0) {
  if (
    typeof model?.inputPricePerM !== 'number' ||
    !Number.isFinite(model.inputPricePerM) ||
    typeof model?.outputPricePerM !== 'number' ||
    !Number.isFinite(model.outputPricePerM)
  ) {
    return null;
  }
  const inVol = Math.max(0, Number.isFinite(inputM) ? inputM : 0);
  const outVol = Math.max(0, Number.isFinite(outputM) ? outputM : 0);
  const cacheFrac = Math.max(0, Math.min(90, Number.isFinite(cacheHitPct) ? cacheHitPct : 0)) / 100;
  const effectiveInVol = inVol * (1 - cacheFrac) + inVol * cacheFrac * 0.1;
  const total = effectiveInVol * model.inputPricePerM + outVol * model.outputPricePerM;
  return Math.round(total * 100) / 100;
}

/**
 * Determines whether two models' 95% ECI confidence intervals overlap.
 * @param {{ eciScore: number; eciCiLow: number | null; eciCiHigh: number | null }} a
 * @param {{ eciScore: number; eciCiLow: number | null; eciCiHigh: number | null }} b
 * @returns {'overlap' | 'a-higher' | 'b-higher' | 'unknown'}
 */
export function compareEciConfidence(a, b) {
  if (
    a?.eciCiLow == null ||
    a?.eciCiHigh == null ||
    b?.eciCiLow == null ||
    b?.eciCiHigh == null
  ) {
    return 'unknown';
  }
  if (a.eciCiLow > b.eciCiHigh) return 'a-higher';
  if (b.eciCiLow > a.eciCiHigh) return 'b-higher';
  return 'overlap';
}

/**
 * Finds all models on the mathematical ECI-vs-blended-price Pareto frontier:
 * no other priced model achieves both higher-or-equal ECI and lower-or-equal blended price
 * (with at least one strict advantage).
 * @template {{ id: string; eciScore: number; inputPricePerM: number | null; outputPricePerM: number | null }} T
 * @param {T[]} entries
 * @returns {{ ids: Set<string>; frontier: Array<T & { blendedPrice: number }> }}
 */
export function computeParetoFrontier(entries) {
  const priced = entries
    .map((m) => ({
      ...m,
      blendedPrice: computeBlendedPrice(m.inputPricePerM, m.outputPricePerM),
    }))
    .filter((m) => m.blendedPrice !== null);

  const ids = new Set();
  for (const cand of priced) {
    const dominated = priced.some(
      (other) =>
        other.id !== cand.id &&
        other.eciScore >= cand.eciScore &&
        other.blendedPrice <= cand.blendedPrice &&
        (other.eciScore > cand.eciScore || other.blendedPrice < cand.blendedPrice)
    );
    if (!dominated) ids.add(cand.id);
  }

  const frontier = priced
    .filter((m) => ids.has(m.id))
    .sort((a, b) => a.blendedPrice - b.blendedPrice || b.eciScore - a.eciScore);

  return { ids, frontier };
}

/**
 * Builds deterministic prev/next rank, same-lab, similar-ECI, and cheaper-alternative
 * cross-link clusters for every model in the leaderboard.
 * @template {{ id: string; rank: number; organization: string; eciScore: number; isOpenWeights: boolean; country: string; inputPricePerM: number | null; outputPricePerM: number | null }} T
 * @param {T[]} entries
 */
export function buildModelRelationsMap(entries) {
  const map = new Map();
  const blendedById = new Map(
    entries.map((m) => [m.id, computeBlendedPrice(m.inputPricePerM, m.outputPricePerM)])
  );

  for (let i = 0; i < entries.length; i++) {
    const m = entries[i];
    const myPrice = blendedById.get(m.id);
    const prevRank = i > 0 ? entries[i - 1] : null;
    const nextRank = i < entries.length - 1 ? entries[i + 1] : null;
    const neighborIds = new Set([m.id, prevRank?.id, nextRank?.id].filter(Boolean));

    const sameLab = entries
      .filter((o) => o.id !== m.id && o.organization === m.organization)
      .slice(0, 4);

    const similarEci = entries
      .filter((o) => !neighborIds.has(o.id))
      .map((o) => ({
        model: o,
        eciDiff: Math.abs(o.eciScore - m.eciScore),
        price: blendedById.get(o.id) ?? Number.POSITIVE_INFINITY,
      }))
      .sort((a, b) => a.eciDiff - b.eciDiff || a.price - b.price || a.model.rank - b.model.rank)
      .slice(0, 4)
      .map((x) => x.model);

    const cheaperPeers = entries
      .filter((o) => {
        if (o.id === m.id) return false;
        const p = blendedById.get(o.id);
        if (p === null) return false;
        if (myPrice !== null && p >= myPrice) return false;
        return o.eciScore >= m.eciScore - 15;
      })
      .sort((a, b) => b.eciScore - a.eciScore || (blendedById.get(a.id) ?? 999) - (blendedById.get(b.id) ?? 999))
      .slice(0, 3);

    map.set(m.id, {
      prevRank,
      nextRank,
      sameLab,
      similarEci,
      cheaperPeers,
      blendedPrice: myPrice,
    });
  }

  return map;
}

/**
 * Generates live, data-driven comparison presets from the current leaderboard.
 * @template {{ id: string; name: string; rank: number; isOpenWeights: boolean; country: string; inputPricePerM: number | null; eciScore: number }} T
 * @param {T[]} entries
 */
export function buildFeaturedComparePresets(entries) {
  if (!entries || entries.length < 2) return [];
  const top3 = entries.slice(0, 3);
  const openModels = entries.filter((m) => m.isOpenWeights);
  const chinaModels = entries.filter((m) => m.country === 'China');
  const budgetModels = entries.filter((m) => m.inputPricePerM !== null && m.inputPricePerM <= 2);

  const presets = [];
  const pushUnique = (preset) => {
    const uniqueIds = [...new Set(preset.modelIds)].filter(Boolean);
    if (uniqueIds.length < 2) return;
    presets.push({ ...preset, modelIds: uniqueIds });
  };

  pushUnique({
    id: 'flagship-top3',
    titleZh: '全球旗舰 Top 3 对决',
    titleEn: 'Global Flagship Top 3',
    descZh: `${top3.map((m) => m.name).join(' vs ')}`,
    descEn: `${top3.map((m) => m.name).join(' vs ')}`,
    modelIds: top3.map((m) => m.id),
  });

  if (openModels[0] && entries[0].id !== openModels[0].id) {
    pushUnique({
      id: 'flagship-vs-open',
      titleZh: '闭源 #1 vs 最强开源权重',
      titleEn: '#1 Closed vs Top Open Weights',
      descZh: `${entries[0].name} vs ${openModels[0].name}${openModels[1] ? ` vs ${openModels[1].name}` : ''}`,
      descEn: `${entries[0].name} vs ${openModels[0].name}${openModels[1] ? ` vs ${openModels[1].name}` : ''}`,
      modelIds: [entries[0].id, openModels[0].id, openModels[1]?.id].filter(Boolean),
    });
  }

  if (chinaModels[0]) {
    pushUnique({
      id: 'flagship-vs-china',
      titleZh: '全球 #1 vs 国产主力模型',
      titleEn: 'Global #1 vs Top China Labs',
      descZh: `${entries[0].name} vs ${chinaModels.slice(0, 2).map((m) => m.name).join(' vs ')}`,
      descEn: `${entries[0].name} vs ${chinaModels.slice(0, 2).map((m) => m.name).join(' vs ')}`,
      modelIds: [entries[0].id, ...chinaModels.slice(0, 2).map((m) => m.id)],
    });
  }

  if (openModels.length >= 2) {
    pushUnique({
      id: 'open-weights-top3',
      titleZh: '开源权重 Top 3 对比',
      titleEn: 'Top 3 Open-Weights Models',
      descZh: openModels.slice(0, 3).map((m) => m.name).join(' vs '),
      descEn: openModels.slice(0, 3).map((m) => m.name).join(' vs '),
      modelIds: openModels.slice(0, 3).map((m) => m.id),
    });
  }

  if (chinaModels.length >= 2) {
    pushUnique({
      id: 'china-labs-top3',
      titleZh: '国产大模型 Top 3 对比',
      titleEn: 'Top 3 China-Lab Models',
      descZh: chinaModels.slice(0, 3).map((m) => m.name).join(' vs '),
      descEn: chinaModels.slice(0, 3).map((m) => m.name).join(' vs '),
      modelIds: chinaModels.slice(0, 3).map((m) => m.id),
    });
  }

  if (budgetModels.length >= 2) {
    pushUnique({
      id: 'budget-value-top3',
      titleZh: '高性价比主力（≤ $2/1M）',
      titleEn: 'Best Value Under $2/1M Input',
      descZh: budgetModels.slice(0, 3).map((m) => m.name).join(' vs '),
      descEn: budgetModels.slice(0, 3).map((m) => m.name).join(' vs '),
      modelIds: budgetModels.slice(0, 3).map((m) => m.id),
    });
  }

  return presets;
}
