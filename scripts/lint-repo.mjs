import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRootDir = path.resolve(__dirname, '..');

function walkFiles(rootDir) {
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

function listProjectFiles(rootDir) {
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const files = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((f) => f && !f.startsWith('dist/') && !f.startsWith('.astro/') && !f.startsWith('node_modules/'));
    if (files.length > 0) return files;
  } catch {
    // Fallback outside a git worktree
  }
  return walkFiles(rootDir);
}

export function lintRepo(rootDir = defaultRootDir) {
  const errors = [];
  const files = listProjectFiles(rootDir);

  // 1. Relative markdown links in .md files must resolve to existing files
  const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;
  for (const rel of files.filter((f) => f.endsWith('.md'))) {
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

  // 2. Forbid deprecated demoBanner identifier
  for (const rel of files) {
    if (rel === 'scripts/lint-repo.mjs' || rel === 'scripts/test-unit.mjs' || rel === 'package-lock.json') continue;
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, 'utf-8');
    if (content.includes('demoBanner')) {
      errors.push(`${rel}: 仍包含已废弃字段名 "demoBanner"（现已统一为 statusBanner）`);
    }
  }

  // 3. Forbid untyped JS modules inside src/ (keep src/ strictly .ts/.astro/.css; shared JS belongs in scripts/lib/)
  for (const rel of files) {
    if (rel.startsWith('src/') && /\.(?:js|mjs|cjs)$/.test(rel)) {
      errors.push(
        `${rel}: src/ 目录下禁止放置无类型 JS 模块；请改用 TypeScript (.ts) 或将共享核心置于 scripts/lib/ 并由 src/lib/*.ts 提供显式类型封装`
      );
    }
  }

  // 4. site.json domain must match astro.config.mjs site
  const siteJsonPath = path.join(rootDir, 'data/site.json');
  const astroConfigPath = path.join(rootDir, 'astro.config.mjs');
  if (fs.existsSync(siteJsonPath) && fs.existsSync(astroConfigPath)) {
    const siteJson = JSON.parse(fs.readFileSync(siteJsonPath, 'utf-8'));
    const astroConfig = fs.readFileSync(astroConfigPath, 'utf-8');
    const siteMatch = astroConfig.match(/site:\s*['"]([^'"]+)['"]/);
    if (!siteMatch || siteMatch[1].replace(/\/$/, '') !== siteJson.domain.replace(/\/$/, '')) {
      errors.push(
        `astro.config.mjs [site] (${siteMatch?.[1] ?? 'missing'}) 与 data/site.json [domain] (${siteJson.domain}) 不一致`
      );
    }
  }

  // 5. wrangler.jsonc assets.directory must point to ./dist
  const wranglerPath = path.join(rootDir, 'wrangler.jsonc');
  if (fs.existsSync(wranglerPath)) {
    const wranglerRaw = fs.readFileSync(wranglerPath, 'utf-8');
    if (!/"directory"\s*:\s*"\.\/dist"/.test(wranglerRaw)) {
      errors.push('wrangler.jsonc: assets.directory 必须指向 "./dist"');
    }
  }

  // 6. Every `npm run <script>` in .github/workflows/ci.yml must exist in package.json
  const pkgPath = path.join(rootDir, 'package.json');
  const ciPath = path.join(rootDir, '.github/workflows/ci.yml');
  if (fs.existsSync(pkgPath) && fs.existsSync(ciPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    const ciRaw = fs.readFileSync(ciPath, 'utf-8');
    const scriptRe = /\bnpm run ([a-zA-Z0-9:_-]+)/g;
    let m;
    while ((m = scriptRe.exec(ciRaw)) !== null) {
      if (!pkg.scripts?.[m[1]]) {
        errors.push(`.github/workflows/ci.yml 引用了不存在的 npm script: "${m[1]}"`);
      }
    }
  }

  return { ok: errors.length === 0, errors, fileCount: files.length };
}

if (process.argv[1]?.endsWith('lint-repo.mjs')) {
  const res = lintRepo(defaultRootDir);
  if (!res.ok) {
    console.error(`\n[REPO LINT FAILED] 发现 ${res.errors.length} 处仓库一致性问题:\n`);
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`[REPO LINT PASSED] 检查 ${res.fileCount} 个受控文件，配置、类型边界与链接一致性全部通过。`);
}
