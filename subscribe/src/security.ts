export type WebhookProvider = 'feishu' | 'wecom' | 'dingtalk';

const ALLOWED_ORIGINS_PROD = new Set(['https://allin2088.com', 'https://www.allin2088.com']);
const ALLOWED_ORIGINS_DEV = new Set([
  'https://allin2088.com',
  'https://www.allin2088.com',
  'http://127.0.0.1:4321',
  'http://localhost:4321',
]);

export function resolveCorsHeaders(request: Request, devMode: boolean): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowSet = devMode ? ALLOWED_ORIGINS_DEV : ALLOWED_ORIGINS_PROD;
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
  };
  if (allowSet.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function randomTokenHex(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(da, db);
}

export function validateWebhookUrl(provider: WebhookProvider, rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Webhook 地址格式不合法' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Webhook 必须使用 https:// 协议' };
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, error: 'Webhook 地址不得包含用户名、密码或自定义端口' };
  }
  const host = parsed.hostname.toLowerCase();

  if (provider === 'feishu') {
    const validHost = host === 'open.feishu.cn' || host === 'open.larksuite.com';
    const validPath = /^\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9_-]{8,128}$/.test(parsed.pathname);
    if (!validHost || !validPath || parsed.search || parsed.hash) {
      return { ok: false, error: '仅支持飞书官方 Webhook（https://open.feishu.cn/open-apis/bot/v2/hook/...）' };
    }
    return { ok: true, url: parsed.toString() };
  }

  if (provider === 'wecom') {
    const key = parsed.searchParams.get('key') ?? '';
    const validKey = /^[A-Za-z0-9_-]{8,128}$/.test(key);
    if (host !== 'qyapi.weixin.qq.com' || parsed.pathname !== '/cgi-bin/webhook/send' || !validKey) {
      return { ok: false, error: '仅支持企业微信官方 Webhook（https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...）' };
    }
    return { ok: true, url: `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${encodeURIComponent(key)}` };
  }

  if (provider === 'dingtalk') {
    const token = parsed.searchParams.get('access_token') ?? '';
    const validToken = /^[A-Za-z0-9_-]{16,160}$/.test(token);
    if (host !== 'oapi.dingtalk.com' || parsed.pathname !== '/robot/send' || !validToken) {
      return { ok: false, error: '仅支持钉钉官方 Webhook（https://oapi.dingtalk.com/robot/send?access_token=...）' };
    }
    return { ok: true, url: `https://oapi.dingtalk.com/robot/send?access_token=${encodeURIComponent(token)}` };
  }

  return { ok: false, error: '不支持的机器人平台' };
}

function bytesToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Feishu custom bot signature: base64(HMAC-SHA256(key = `${timestamp}\n${secret}`, message = "")) */
export async function signFeishu(timestampSec: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = enc.encode(`${timestampSec}\n${secret}`);
  const key = await crypto.subtle.importKey('raw', keyMaterial, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new Uint8Array(0));
  return bytesToBase64(sig);
}

/** DingTalk custom bot signature: base64(HMAC-SHA256(key = secret, message = `${timestampMs}\n${secret}`)) */
export async function signDingTalk(timestampMs: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${timestampMs}\n${secret}`));
  return bytesToBase64(sig);
}

export async function verifyTurnstile(
  token: string,
  secret: string,
  expectedHostnamesCsv: string,
  expectedAction: string,
  remoteIp: string
): Promise<boolean> {
  const allowed = new Set(
    expectedHostnamesCsv
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  if (!token || token.length > 2048 || allowed.size === 0) return false;
  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean; action?: string; hostname?: string };
    return (
      data.success === true &&
      (!expectedAction || data.action === expectedAction) &&
      typeof data.hostname === 'string' &&
      allowed.has(data.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

export async function readBoundedJson(
  request: Request,
  maxBytes = 16 * 1024
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  const cl = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(cl) && cl > maxBytes) {
    return { ok: false, status: 413, error: '请求体过大' };
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return { ok: false, status: 400, error: '缺少请求体' };
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413, error: '请求体过大' };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(merged)) };
  } catch {
    return { ok: false, status: 400, error: 'JSON 格式不合法' };
  }
}

export async function checkRateLimit(
  db: D1Database,
  bucketKey: string,
  maxCount = 10,
  windowSec = 3600
): Promise<boolean> {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await db
    .prepare('SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ count: number; reset_at: number }>();

  if (!existing || existing.reset_at <= nowSec) {
    await db
      .prepare('INSERT OR REPLACE INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?)')
      .bind(bucketKey, nowSec + windowSec)
      .run();
    return true;
  }
  if (existing.count >= maxCount) return false;
  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
    .bind(bucketKey)
    .run();
  return true;
}
