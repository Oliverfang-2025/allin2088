import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const errors = [];

function listTrackedFiles() {
  try {
    const out = execFileSync('git', ['ls-files'], { cwd: rootDir, encoding: 'utf-8' });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    // Fallback when run outside a git worktree
    const results = [];
    const walk = (dir, rel = '') => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', '.git', '.astro', '.wrangler', '_ranking-data'].includes(entry.name)) {
          continue;
        }
        const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(abs, nextRel);
        else results.push(nextRel);
      }
    };
    walk(rootDir);
    return results;
  }
}

const trackedFiles = listTrackedFiles();

// 1. Check relative markdown links in all tracked .md files resolve to real files
const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;
for (const rel of trackedFiles.filter((f) => f.endsWith('.md'))) {
  const abs = path.join(rootDir, rel);
  if (!fs.existsSync(abs)) continue;
  const content = fs.readFileSync(abs, 'utf-8');
  let m;
  while ((m = MD_LINK_RE.exec(content)) !== null) {
    const href = m[1].trim();
    if (!href || /^(https?:|mailto:|#)/.test(href)) continue;
    const cleanTarget = href.split('#')[0].split('?')[0];
    const resolved = path.resolve(path.dirname(abs), cleanTarget);
    if (!fs.existsSync(resolved)) {
      errors.push(`${rel}: 失效的相对链接 (${href})`);
    }
  }
}

// 2. Check no stale demoBanner identifier in tracked files (renamed to statusBanner)
for (const rel of trackedFiles) {
  if (rel === 'scripts/lint-repo.mjs' || rel === 'package-lock.json') continue;
  const abs = path.join(rootDir, rel);
  if (!fs.existsSync(abs)) continue;
  const content = fs.readFileSync(abs, 'utf-8');
  if (content.includes('demoBanner')) {
    errors.push(`${rel}: 仍包含已废弃字段名 "demoBanner"（现已统一为 statusBanner）`);
  }
}

// 3. Check site.json domain matches astro.config.mjs site
const siteJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/site.json'), 'utf-8'));
const astroConfig = fs.readFileSync(path.join(rootDir, 'astro.config.mjs'), 'utf-8');
const siteMatch = astroConfig.match(/site:\s*['"]([^'"]+)['"]/);
if (!siteMatch || siteMatch[1].replace(/\/$/, '') !== siteJson.domain.replace(/\/$/, '')) {
  errors.push(
    `astro.config.mjs [site] (${siteMatch?.[1] ?? 'missing'}) 与 data/site.json [domain] (${siteJson.domain}) 不一致`
  );
}

// 4. Check wrangler.jsonc assets.directory points to ./dist
const wranglerRaw = fs.readFileSync(path.join(rootDir, 'wrangler.jsonc'), 'utf-8');
if (!/"directory"\s*:\s*"\.\/dist"/.test(wranglerRaw)) {
  errors.push('wrangler.jsonc: assets.directory 必须指向 "./dist"');
}

// 5. Check every `npm run <script>` in .github/workflows/ci.yml exists in package.json
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const ciPath = path.join(rootDir, '.github/workflows/ci.yml');
if (fs.existsSync(ciPath)) {
  const ciRaw = fs.readFileSync(ciPath, 'utf-8');
  const scriptRe = /\bnpm run ([a-zA-Z0-9:_-]+)/g;
  let m;
  while ((m = scriptRe.exec(ciRaw)) !== null) {
    if (!pkg.scripts?.[m[1]]) {
      errors.push(`.github/workflows/ci.yml 引用了不存在的 npm script: "${m[1]}"`);
    }
  }
}

if (errors.length > 0) {
  console.error(`\n[REPO LINT FAILED] 发现 ${errors.length} 处仓库一致性问题:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`[REPO LINT PASSED] 检查 ${trackedFiles.length} 个受控文件，配置与链接一致性全部通过。`);
