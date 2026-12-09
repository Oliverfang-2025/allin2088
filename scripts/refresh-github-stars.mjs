import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllData } from './lib/validate-core.mjs';
import { formatShanghaiDate, parseGitHubRepoUrl } from './lib/monthly-core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(rootDir, 'data');
const dryRun = process.argv.includes('--dry-run');

async function fetchRepoStars(owner, repo) {
  const headers = {
    'User-Agent': 'allin2088-monthly-refresh/1.0',
    Accept: 'application/vnd.github+json',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status, stars: null };
    const json = await res.json();
    if (typeof json.stargazers_count !== 'number') return { ok: false, status: 500, stars: null };
    return { ok: true, status: res.status, stars: json.stargazers_count };
  } catch (err) {
    return { ok: false, status: err instanceof Error ? err.message : 'network_error', stars: null };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const baseline = validateAllData(dataDir);
  if (!baseline.ok) {
    console.error('[REFRESH ABORTED] 现有数据校验失败：\n' + baseline.errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }

  const capturedDate = formatShanghaiDate();
  const peopleDir = path.join(dataDir, 'people');
  const cache = new Map();
  let updatedFiles = 0;
  let updatedRepos = 0;
  let failedRepos = 0;

  for (const person of baseline.data.people) {
    const filePath = path.join(peopleDir, `${person.id}.json`);
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    let touched = false;

    for (const ev of raw.evidences ?? []) {
      const parsed = parseGitHubRepoUrl(ev.url);
      if (!parsed) continue;
      if (!cache.has(parsed.fullName)) {
        cache.set(parsed.fullName, await fetchRepoStars(parsed.owner, parsed.repo));
      }
      const res = cache.get(parsed.fullName);
      if (res.ok && typeof res.stars === 'number') {
        const prev = ev.stars ?? null;
        if (prev !== res.stars || ev.metricsCapturedAt !== capturedDate) {
          ev.stars = res.stars;
          ev.metricsCapturedAt = capturedDate;
          ev.metricsCapturedAtZone = 'Asia/Shanghai';
          touched = true;
          updatedRepos++;
          console.log(`  [UPDATED] ${person.id} · ${parsed.fullName}: ${prev ?? 'null'} -> ${res.stars} (${capturedDate})`);
        } else {
          console.log(`  [UNCHANGED] ${person.id} · ${parsed.fullName}: ${res.stars}`);
        }
      } else {
        failedRepos++;
        console.warn(`  [WARN] ${person.id} · ${parsed.fullName} 获取失败 (${res.status})，保留原值 ${ev.stars ?? 'null'}`);
      }
    }

    if (touched) {
      updatedFiles++;
      if (!dryRun) {
        fs.writeFileSync(filePath, JSON.stringify(raw, null, 2) + '\n', 'utf-8');
      }
    }
  }

  if (!dryRun && updatedFiles > 0) {
    const recheck = validateAllData(dataDir);
    if (!recheck.ok) {
      console.error('[REFRESH VALIDATION FAILED]\n' + recheck.errors.map((e) => `  - ${e}`).join('\n'));
      process.exit(1);
    }
  }

  console.log(
    `[GITHUB REFRESH ${dryRun ? 'DRY-RUN' : 'DONE'}] 更新仓库=${updatedRepos}，涉及人物文件=${updatedFiles}，失败保留原值=${failedRepos}（抓取日期 ${capturedDate} Asia/Shanghai）`
  );
}

main();
