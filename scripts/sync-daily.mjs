import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelsLeaderboardSchema, digestSchema } from './lib/validate-core.mjs';
import {
  CHINA_HF_LABS,
  EPOCH_ECI_CSV_URL,
  OPENROUTER_MODELS_URL,
  PRIMARY_DIGEST_SOURCES,
  buildDigestDataset,
  buildModelsDataset,
  maybeEnrichDigestWithLlm,
  parseCnHfModels,
  parseHfDailyPapers,
  parseRssOrAtom,
} from './lib/sync-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');

const FETCH_HEADERS = {
  'Accept-Encoding': 'gzip, deflate, br',
  'User-Agent': 'allin2088-sync/1.0 (+https://allin2088.com)',
};

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS, signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function writeJsonAtomic(targetPath, data) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmpPath, targetPath);
}

async function syncModels({ strict = false } = {}) {
  const outPath = path.join(dataDir, 'models.json');
  try {
    const [eciRes, orRes] = await Promise.allSettled([
      fetchWithTimeout(EPOCH_ECI_CSV_URL, 20000),
      fetchWithTimeout(OPENROUTER_MODELS_URL, 20000),
    ]);

    if (eciRes.status !== 'fulfilled') {
      throw new Error(`Epoch AI ECI 拉取失败: ${eciRes.reason?.message ?? eciRes.reason}`);
    }

    let openRouterPayload = { data: [] };
    if (orRes.status === 'fulfilled') {
      openRouterPayload = JSON.parse(orRes.value);
    } else {
      console.warn(`[SYNC WARN] OpenRouter 目录拉取失败，价格将标为未获取: ${orRes.reason?.message ?? orRes.reason}`);
    }

    const dataset = buildModelsDataset(eciRes.value, openRouterPayload, new Date().toISOString());
    const parsed = modelsLeaderboardSchema.safeParse(dataset);
    if (!parsed.success) {
      throw new Error(`模型榜 Schema 校验失败: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }

    writeJsonAtomic(outPath, parsed.data);
    const radarCnt = parsed.data.recentReleases?.length ?? 0;
    console.log(
      `[SYNC MODELS OK] 收录 ${parsed.data.stats.totalModels} 个模型（含官方价 ${parsed.data.stats.pricedCount} 个 · 开源权重 ${parsed.data.stats.openWeightsCount} 个 · 国产 ${parsed.data.stats.chineseLabCount} 个 · 近期新模型雷达 ${radarCnt} 个）-> data/models.json`
    );
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!strict && fs.existsSync(outPath)) {
      console.warn(`[SYNC MODELS FALLBACK] ${msg}，保留现有 data/models.json`);
      return false;
    }
    throw err;
  }
}

async function syncDigest({ strict = false, noLlm = false } = {}) {
  const outPath = path.join(dataDir, 'digest.json');
  try {
    const settled = await Promise.allSettled(
      PRIMARY_DIGEST_SOURCES.map(async (source) => {
        if (source.kind === 'hf-cn-models') {
          const orgSettled = await Promise.allSettled(
            CHINA_HF_LABS.map(async (lab) => {
              const url = `https://huggingface.co/api/models?author=${encodeURIComponent(lab.author)}&sort=createdAt&direction=-1&limit=6`;
              const body = await fetchWithTimeout(url, 15000);
              return { lab, models: JSON.parse(body) };
            })
          );
          const orgPayloads = orgSettled
            .filter((r) => r.status === 'fulfilled')
            .map((r) => r.value);
          if (orgPayloads.length === 0) throw new Error('全部国产厂商 Hugging Face API 请求失败');
          const items = parseCnHfModels(orgPayloads, source, new Date().toISOString());
          return { source, status: 'ok', items };
        }
        const body = await fetchWithTimeout(source.feedUrl, 15000);
        const items =
          source.kind === 'hf-papers'
            ? parseHfDailyPapers(JSON.parse(body), source)
            : parseRssOrAtom(body, source);
        return { source, status: 'ok', items };
      })
    );

    const sourceResults = settled.map((r, idx) => {
      const source = PRIMARY_DIGEST_SOURCES[idx];
      if (r.status === 'fulfilled') return r.value;
      console.warn(`[SYNC DIGEST SOURCE WARN] ${source.id} (${source.feedUrl}): ${r.reason?.message ?? r.reason}`);
      return { source, status: 'error', items: [] };
    });

    const okSources = sourceResults.filter((s) => s.status === 'ok').length;
    let dataset = buildDigestDataset(sourceResults, new Date().toISOString());
    if (dataset.items.length === 0) {
      throw new Error(`全部 ${PRIMARY_DIGEST_SOURCES.length} 个一手信源均未返回有效条目`);
    }

    if (!noLlm) {
      dataset = await maybeEnrichDigestWithLlm(dataset, process.env);
    }

    const parsed = digestSchema.safeParse(dataset);
    if (!parsed.success) {
      throw new Error(`精选动态 Schema 校验失败: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }

    writeJsonAtomic(outPath, parsed.data);
    const cnCount = parsed.data.items.filter((i) => i.region === 'cn').length;
    console.log(
      `[SYNC DIGEST OK] 同步 ${parsed.data.items.length} 条精选（国内 AI ${cnCount} 条 · 海外 ${parsed.data.items.length - cnCount} 条 · 信源成功 ${okSources}/${PRIMARY_DIGEST_SOURCES.length} · LLM 增强: ${parsed.data.aiSummarized ? '是' : '否'}）-> data/digest.json`
    );
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!strict && fs.existsSync(outPath)) {
      console.warn(`[SYNC DIGEST FALLBACK] ${msg}，保留现有 data/digest.json`);
      return false;
    }
    throw err;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const onlyArg = args.find((a) => a.startsWith('--only='))?.slice('--only='.length) ?? 'all';
  const strict = args.includes('--strict');
  const noLlm = args.includes('--no-llm');

  if (onlyArg === 'all' || onlyArg === 'models') {
    await syncModels({ strict });
  }
  if (onlyArg === 'all' || onlyArg === 'digest') {
    await syncDigest({ strict, noLlm });
  }
}

main().catch((err) => {
  console.error(`[SYNC FAILED] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
