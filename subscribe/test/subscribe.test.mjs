import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const subRoot = path.resolve(import.meta.dirname, '..');

test('wrangler.jsonc enforces observability, zero workers.dev exposure, and free-tier safety cap', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(subRoot, 'wrangler.jsonc'), 'utf-8'));
  assert.equal(cfg.workers_dev, false);
  assert.equal(cfg.preview_urls, false);
  assert.equal(cfg.observability?.enabled, true);
  assert.equal(cfg.observability?.traces?.enabled, true);
  assert.equal(cfg.routes?.[0]?.pattern, 'subscribe.allin2088.com');
  assert.equal(cfg.routes?.[0]?.custom_domain, true);
  assert.ok(Number(cfg.vars?.DAILY_EMAIL_CAP) <= 280, 'DAILY_EMAIL_CAP must stay below Brevo 300/day free cap');
  assert.equal(cfg.triggers?.crons?.[0], '35 0 * * *');
});

test('TypeScript strict typecheck passes', () => {
  execSync('npx tsc --noEmit', { cwd: subRoot, stdio: 'pipe' });
});

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test('local wrangler dev E2E: SSRF guard, Double Opt-in email, webhook, idempotent dispatch, cap & unsubscribe', async () => {
  const port = 8791;
  const baseUrl = `http://127.0.0.1:${port}`;
  const toLocalUrl = (u) => {
    const parsed = new URL(u);
    return `${baseUrl}${parsed.pathname}${parsed.search}`;
  };
  const persistDir = path.join(subRoot, '.wrangler', `test-state-${process.pid}`);
  fs.rmSync(persistDir, { recursive: true, force: true });

  execSync(`npx wrangler d1 migrations apply allin2088-subscribe-db --local --persist-to "${persistDir}"`, {
    cwd: subRoot,
    stdio: 'pipe',
  });

  const wranglerBin = path.join(subRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const child = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      persistDir,
      '--var',
      'DEV_MODE:1',
      '--var',
      'DEV_DRY_RUN:1',
      '--var',
      'DISPATCH_SECRET:test-secret-xyz',
      '--var',
      'DAILY_EMAIL_CAP:1',
    ],
    { cwd: subRoot, stdio: 'pipe' }
  );
  let logs = '';
  child.stdout?.on('data', (d) => { logs += d.toString(); });
  child.stderr?.on('data', (d) => { logs += d.toString(); });

  try {
    try {
      await waitForServer(`${baseUrl}/api/health`, 25000);
    } catch (err) {
      throw new Error(`${err instanceof Error ? err.message : String(err)}\nWrangler logs:\n${logs.slice(-1200)}`);
    }

    // 1. Health & CORS check
    const health = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://allin2088.com' },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('access-control-allow-origin'), 'https://allin2088.com');
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.dailyEmailCap, 1);

    // 2. Email subscribe -> Double Opt-in confirm (2 subscribers to verify DAILY_EMAIL_CAP=1!)
    const sub1 = await fetch(`${baseUrl}/api/subscribe/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://allin2088.com' },
      body: JSON.stringify({ email: 'reader1@example.com', frequency: 'daily', region: 'all', locale: 'zh' }),
    });
    assert.equal(sub1.status, 201);
    const sub1Data = await sub1.json();
    assert.ok(sub1Data.devConfirmUrl);

    const confirm1 = await fetch(toLocalUrl(sub1Data.devConfirmUrl));
    assert.equal(confirm1.status, 200);
    assert.ok((await confirm1.text()).includes('已正式生效'));

    const sub2 = await fetch(`${baseUrl}/api/subscribe/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader2@example.com', frequency: 'daily', region: 'cn', locale: 'en' }),
    });
    assert.equal(sub2.status, 201);
    const sub2Data = await sub2.json();
    const confirm2 = await fetch(toLocalUrl(sub2Data.devConfirmUrl));
    assert.equal(confirm2.status, 200);

    // 3. Webhook SSRF rejections
    for (const badUrl of [
      'http://open.feishu.cn/open-apis/bot/v2/hook/abcdef123456',
      'https://169.254.169.254/latest/meta-data/',
      'https://open.feishu.cn.evil.com/open-apis/bot/v2/hook/abcdef123456',
      'https://evil.example/hook',
    ]) {
      const badRes = await fetch(`${baseUrl}/api/subscribe/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'feishu', webhookUrl: badUrl, frequency: 'daily', region: 'all' }),
      });
      assert.equal(badRes.status, 400, `SSRF URL must be rejected: ${badUrl}`);
    }

    // 4. Valid Feishu webhook subscribe
    const whRes = await fetch(`${baseUrl}/api/subscribe/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'feishu',
        webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/12345678-abcd-efgh',
        label: '测试研发群',
        frequency: 'daily',
        region: 'all',
      }),
    });
    assert.equal(whRes.status, 201);
    const whData = await whRes.json();
    assert.ok(whData.devUnsubscribeUrl);

    // 5. Unauthorized dispatch rejected
    const unauth = await fetch(`${baseUrl}/api/dispatch`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    // 6. Authorized dispatch respects DAILY_EMAIL_CAP=1 and sends webhook
    const sampleDigest = {
      siteUrl: 'https://allin2088.com',
      capturedDate: '2026-12-08',
      cnItems: [{ id: 'a1', title: '国产新模型发布', summary: '摘要内容', source: '量子位', category: 'models', region: 'cn', publishedAt: '2026-12-08', url: 'https://example.com/cn1' }],
      globalItems: [{ id: 'g1', title: 'Global Lab Launch', summary: 'Summary', source: 'OpenAI News', category: 'models', region: 'global', publishedAt: '2026-12-08', url: 'https://example.com/g1' }],
      enItems: [{ id: 'g1', title: 'Global Lab Launch', summary: 'Summary', source: 'OpenAI News', category: 'models', region: 'global', publishedAt: '2026-12-08', url: 'https://example.com/g1' }],
      topModels: [{ rank: 1, name: 'Claude Fable 5.2', organization: 'Anthropic', eciScore: 172.87, inputPricePerM: 8, outputPricePerM: 40, sourceUrl: 'https://openrouter.ai/anthropic/claude-fable-5.2' }],
      recentModels: [],
    };
    const disp1 = await fetch(`${baseUrl}/api/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-secret-xyz' },
      body: JSON.stringify({ digest: sampleDigest }),
    });
    assert.equal(disp1.status, 200);
    const d1 = await disp1.json();
    assert.equal(d1.ok, true);
    assert.equal(d1.email.sent, 1, 'must respect DAILY_EMAIL_CAP=1');
    assert.equal(d1.email.skippedCap, 1, 'second email must be skipped by cap');
    assert.equal(d1.webhook.sent, 1);

    // 7. Idempotent re-dispatch on same date sends 0 webhooks and 0 emails (budget already exhausted)
    const disp2 = await fetch(`${baseUrl}/api/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-secret-xyz' },
      body: JSON.stringify({ digest: sampleDigest }),
    });
    const d2 = await disp2.json();
    assert.equal(d2.webhook.sent, 0, 'webhook must not double-send on same date');
    assert.equal(d2.email.sent, 0, 'email must not exceed daily cap');

    // 8. One-click unsubscribe (POST RFC 8058 + GET webhook)
    const unsubEmail = await fetch(toLocalUrl(sub1Data.devUnsubscribeUrl), { method: 'POST' });
    assert.equal(unsubEmail.status, 200);
    const unsubWh = await fetch(toLocalUrl(whData.devUnsubscribeUrl));
    assert.equal(unsubWh.status, 200);
  } finally {
    if (process.platform === 'win32' && child.pid) {
      try { execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' }); } catch {}
    } else {
      child.kill('SIGTERM');
    }
    fs.rmSync(persistDir, { recursive: true, force: true });
  }
});
