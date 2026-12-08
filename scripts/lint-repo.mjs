import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRootDir = path.resolve(__dirname, '..');
const ALWAYS_SKIP = new Set(['node_modules', 'dist', '.git', '.astro', '.wrangler', '_ranking-data']);
const DEPRECATED_ID = 'demo' + 'Banner';
const DEPRECATED_EXEMPT = new Set([
  'scripts/lint-repo.mjs',
  'scripts/test-unit.mjs',
  'scripts/test-properties.mjs',
  'package-lock.json',
]);

function loadIgnoreRules(rootDir) {
  const ignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(ignorePath)) return [];
  const rules = [];
  for (const raw of fs.readFileSync(ignorePath, 'utf-8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    const pat = (negated ? line.slice(1) : line).replace(/\/+$/, '');
    const re = new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
    rules.push({ negated, pat, re });
  }
  return rules;
}

function isIgnored(name, rel, rules) {
  let ignored = false;
  for (const r of rules) {
    if (r.re.test(name) || r.re.test(rel)) ignored = !r.negated;
  }
  return ignored;
}

function walkFiles(rootDir) {
  const rules = loadIgnoreRules(rootDir);
  const results = [];
  const walk = (dir, rel = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ALWAYS_SKIP.has(entry.name)) continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (isIgnored(entry.name, nextRel, rules)) continue;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), nextRel);
      else results.push(nextRel);
    }
  };
  walk(rootDir);
  return results;
}

export function lintRepo(rootDir = defaultRootDir) {
  const errors = [];
  const files = walkFiles(rootDir);
  const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;

  for (const rel of files) {
    if (rel.startsWith('src/') && /\.(?:js|mjs|cjs)$/.test(rel)) {
      errors.push(`${rel}: src/ 目录下禁止放置无类型 JS 模块；请改用 TypeScript (.ts) 或将共享核心置于 scripts/lib/ 并由 src/lib/*.ts 提供显式类型封装`);
    }
    const checkMd = rel.endsWith('.md');
    const checkDep = !DEPRECATED_EXEMPT.has(rel);
    if (!checkMd && !checkDep) continue;

    const abs = path.join(rootDir, rel);
    const content = fs.readFileSync(abs, 'utf-8');
    if (checkDep && content.includes(DEPRECATED_ID)) {
      errors.push(`${rel}: 仍包含已废弃字段名 "${DEPRECATED_ID}"（现已统一为 statusBanner）`);
    }
    if (checkMd) {
      for (const m of content.matchAll(MD_LINK_RE)) {
        const href = m[1].trim();
        if (!href || /^(https?:|mailto:|#)/.test(href)) continue;
        const target = href.split('#')[0].split('?')[0];
        if (!fs.existsSync(path.resolve(path.dirname(abs), target))) {
          errors.push(`${rel}: 失效的相对链接 (${href})`);
        }
      }
    }
  }

  const siteJsonPath = path.join(rootDir, 'data/site.json');
  const astroConfigPath = path.join(rootDir, 'astro.config.mjs');
  if (fs.existsSync(siteJsonPath) && fs.existsSync(astroConfigPath)) {
    const siteJson = JSON.parse(fs.readFileSync(siteJsonPath, 'utf-8'));
    const siteMatch = fs.readFileSync(astroConfigPath, 'utf-8').match(/site:\s*['"]([^'"]+)['"]/);
    if (!siteMatch || siteMatch[1].replace(/\/$/, '') !== siteJson.domain.replace(/\/$/, '')) {
      errors.push(`astro.config.mjs [site] (${siteMatch?.[1] ?? 'missing'}) 与 data/site.json [domain] (${siteJson.domain}) 不一致`);
    }
  }

  const wranglerPath = path.join(rootDir, 'wrangler.jsonc');
  if (fs.existsSync(wranglerPath) && !/"directory"\s*:\s*"\.\/dist"/.test(fs.readFileSync(wranglerPath, 'utf-8'))) {
    errors.push('wrangler.jsonc: assets.directory 必须指向 "./dist"');
  }

  const pkgPath = path.join(rootDir, 'package.json');
  const workflowsDir = path.join(rootDir, '.github/workflows');
  if (fs.existsSync(pkgPath) && fs.existsSync(workflowsDir)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    for (const file of fs.readdirSync(workflowsDir).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))) {
      const wfRaw = fs.readFileSync(path.join(workflowsDir, file), 'utf-8');
      for (const m of wfRaw.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
        if (!pkg.scripts?.[m[1]]) errors.push(`.github/workflows/${file} 引用了不存在的 npm script: "${m[1]}"`);
      }
      for (const line of wfRaw.split(/\r?\n/)) {
        if (/^\s*if\s*:/.test(line) && /\bsecrets\./.test(line)) {
          errors.push(`.github/workflows/${file}: step/job 的 if 条件中不能直接引用 secrets.*，请通过 env 传入并在 run 中判断`);
        }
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
