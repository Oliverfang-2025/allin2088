import { signDingTalk, signFeishu, type WebhookProvider } from './security';
import {
  buildBrevoDigestEmail,
  buildDailyWebhookPayload,
  dailyDigestPayloadSchema,
  type BrevoEmailPayload,
  type DailyDigestPayload,
} from './templates';

export interface SubscribeEnv extends Env {
  BREVO_API_KEY?: string;
  DISPATCH_SECRET?: string;
  TURNSTILE_SECRET?: string;
  DEV_MODE?: string;
  DEV_DRY_RUN?: string;
}

interface EmailRow {
  id: string;
  email: string;
  locale: 'zh' | 'en';
  frequency: 'daily' | 'weekly';
  region: 'all' | 'cn' | 'global';
  unsubscribe_token: string;
  last_sent_date: string | null;
}

interface WebhookRow {
  id: string;
  provider: WebhookProvider;
  webhook_url: string;
  signing_secret: string;
  frequency: 'daily' | 'weekly';
  region: 'all' | 'cn' | 'global';
  manage_token: string;
  consecutive_failures: number;
  last_sent_date: string | null;
}

export async function sendBrevoEmail(
  env: SubscribeEnv,
  payload: BrevoEmailPayload
): Promise<{ ok: true; dryRun?: boolean } | { ok: false; error: string }> {
  if (env.DEV_DRY_RUN === '1') {
    console.log(JSON.stringify({ event: 'brevo_dry_run', to: payload.to[0]?.email, subject: payload.subject }));
    return { ok: true, dryRun: true };
  }
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: '邮件通道尚未配置 BREVO_API_KEY' };
  }
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 240);
      return { ok: false, error: `Brevo HTTP ${res.status}: ${txt}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Brevo 网络请求失败' };
  }
}

export async function postWebhook(
  env: SubscribeEnv,
  opts: { provider: WebhookProvider; webhookUrl: string; signingSecret: string; payload: Record<string, unknown> }
): Promise<{ ok: true; dryRun?: boolean } | { ok: false; error: string }> {
  if (env.DEV_DRY_RUN === '1') {
    console.log(JSON.stringify({ event: 'webhook_dry_run', provider: opts.provider, urlHost: new URL(opts.webhookUrl).hostname }));
    return { ok: true, dryRun: true };
  }

  let targetUrl = opts.webhookUrl;
  const bodyObj: Record<string, unknown> = { ...opts.payload };

  if (opts.provider === 'feishu' && opts.signingSecret) {
    const tsSec = String(Math.floor(Date.now() / 1000));
    bodyObj.timestamp = tsSec;
    bodyObj.sign = await signFeishu(tsSec, opts.signingSecret);
  } else if (opts.provider === 'dingtalk' && opts.signingSecret) {
    const tsMs = String(Date.now());
    const sign = await signDingTalk(tsMs, opts.signingSecret);
    const u = new URL(targetUrl);
    u.searchParams.set('timestamp', tsMs);
    u.searchParams.set('sign', sign);
    targetUrl = u.toString();
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify(bodyObj),
    });
    if (!res.ok) {
      return { ok: false, error: `Webhook HTTP ${res.status}` };
    }
    const text = await res.text();
    try {
      const json = JSON.parse(text) as { code?: number; StatusCode?: number; errcode?: number; msg?: string; errmsg?: string };
      const code = json.code ?? json.StatusCode ?? json.errcode ?? 0;
      if (code !== 0) {
        return { ok: false, error: `机器人返回错误 (${code}): ${json.msg ?? json.errmsg ?? '未知错误'}` };
      }
    } catch {
      // Non-JSON 2xx accepted
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Webhook 投递超时或失败' };
  }
}

export async function runDispatch(
  env: SubscribeEnv,
  opts: { overrideDigest?: unknown; forceWeekly?: boolean; selfOrigin: string }
): Promise<{
  ok: boolean;
  date: string;
  email: { sent: number; failed: number; skippedCap: number };
  webhook: { sent: number; failed: number };
  error?: string;
}> {
  let rawDaily: unknown = opts.overrideDigest;
  if (!rawDaily) {
    try {
      const res = await fetch(env.DIGEST_JSON_URL, {
        headers: { Accept: 'application/json', 'User-Agent': 'allin2088-subscribe/1.0' },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      rawDaily = await res.json();
    } catch (err) {
      return {
        ok: false,
        date: new Date().toISOString().slice(0, 10),
        email: { sent: 0, failed: 0, skippedCap: 0 },
        webhook: { sent: 0, failed: 0 },
        error: `拉取 daily.json 失败: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const parsedDaily = dailyDigestPayloadSchema.safeParse(rawDaily);
  if (!parsedDaily.success) {
    return {
      ok: false,
      date: new Date().toISOString().slice(0, 10),
      email: { sent: 0, failed: 0, skippedCap: 0 },
      webhook: { sent: 0, failed: 0 },
      error: 'daily.json 结构校验失败',
    };
  }
  const daily: DailyDigestPayload = parsedDaily.data;
  const dateStr = daily.capturedDate;
  const isMonday = opts.forceWeekly === true || new Date(`${dateStr}T00:00:00Z`).getUTCDay() === 1;
  const freqCondition = isMonday ? "frequency IN ('daily', 'weekly')" : "frequency = 'daily'";

  // Keep total outbound HTTP subrequests <= 40 per invocation (Workers Free limit is 50)
  let remainingSubrequests = 40;

  // 1. Webhooks first (zero external billing, unlimited groups)
  let whSent = 0;
  let whFailed = 0;
  const webhooksRes = await env.DB.prepare(
    `SELECT id, provider, webhook_url, signing_secret, frequency, region, manage_token, consecutive_failures, last_sent_date
     FROM webhook_subscribers
     WHERE status = 'active' AND ${freqCondition} AND (last_sent_date IS NULL OR last_sent_date < ?)
     ORDER BY created_at ASC LIMIT 20`
  )
    .bind(dateStr)
    .all<WebhookRow>();

  const nowIso = new Date().toISOString();
  for (const wh of webhooksRes.results ?? []) {
    if (remainingSubrequests <= 0) break;
    remainingSubrequests--;
    const unsubUrl = `${opts.selfOrigin}/api/unsubscribe?type=webhook&token=${encodeURIComponent(wh.manage_token)}`;
    const payload = buildDailyWebhookPayload(wh.provider, { daily, region: wh.region, unsubscribeUrl: unsubUrl });
    const delivery = await postWebhook(env, {
      provider: wh.provider,
      webhookUrl: wh.webhook_url,
      signingSecret: wh.signing_secret,
      payload,
    });
    if (delivery.ok) {
      whSent++;
      await env.DB.prepare(
        'UPDATE webhook_subscribers SET last_sent_date = ?, consecutive_failures = 0, updated_at = ? WHERE id = ?'
      )
        .bind(dateStr, nowIso, wh.id)
        .run();
    } else {
      whFailed++;
      const nextFails = (wh.consecutive_failures || 0) + 1;
      const nextStatus = nextFails >= 5 ? 'paused' : 'active';
      await env.DB.prepare(
        'UPDATE webhook_subscribers SET consecutive_failures = ?, status = ?, updated_at = ? WHERE id = ?'
      )
        .bind(nextFails, nextStatus, nowIso, wh.id)
        .run();
    }
  }

  // 2. Emails with hard DAILY_EMAIL_CAP guard (default 280 < Brevo 300/day free cap)
  const cap = Math.max(0, Number(env.DAILY_EMAIL_CAP ?? '280') || 280);
  const sentTodayRow = await env.DB.prepare(
    "SELECT COALESCE(SUM(sent_count), 0) AS total FROM dispatch_logs WHERE dispatch_date = ? AND channel = 'email'"
  )
    .bind(dateStr)
    .first<{ total: number }>();
  const alreadySentToday = Number(sentTodayRow?.total ?? 0);
  const emailBudget = Math.max(0, cap - alreadySentToday);

  const emailsRes = await env.DB.prepare(
    `SELECT id, email, locale, frequency, region, unsubscribe_token, last_sent_date
     FROM email_subscribers
     WHERE status = 'active' AND ${freqCondition} AND (last_sent_date IS NULL OR last_sent_date < ?)
     ORDER BY created_at ASC LIMIT 40`
  )
    .bind(dateStr)
    .all<EmailRow>();

  const pendingEmails = emailsRes.results ?? [];
  let emSent = 0;
  let emFailed = 0;
  let emSkippedCap = 0;

  for (const sub of pendingEmails) {
    if (emSent >= emailBudget) {
      emSkippedCap++;
      continue;
    }
    if (remainingSubrequests <= 0) break;
    remainingSubrequests--;
    const unsubUrl = `${opts.selfOrigin}/api/unsubscribe?type=email&token=${encodeURIComponent(sub.unsubscribe_token)}`;
    const payload = buildBrevoDigestEmail({
      senderName: env.BREVO_SENDER_NAME,
      senderEmail: env.BREVO_SENDER_EMAIL,
      toEmail: sub.email,
      locale: sub.locale,
      region: sub.region,
      daily,
      unsubscribeUrl: unsubUrl,
    });
    const delivery = await sendBrevoEmail(env, payload);
    if (delivery.ok) {
      emSent++;
      await env.DB.prepare('UPDATE email_subscribers SET last_sent_date = ?, updated_at = ? WHERE id = ?')
        .bind(dateStr, nowIso, sub.id)
        .run();
    } else {
      emFailed++;
    }
  }

  // Persist dispatch logs
  if (emSent > 0 || emFailed > 0 || emSkippedCap > 0) {
    await env.DB.prepare(
      'INSERT INTO dispatch_logs (id, dispatch_date, channel, sent_count, failed_count, skipped_cap_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(crypto.randomUUID(), dateStr, 'email', emSent, emFailed, emSkippedCap, nowIso)
      .run();
  }
  if (whSent > 0 || whFailed > 0) {
    await env.DB.prepare(
      'INSERT INTO dispatch_logs (id, dispatch_date, channel, sent_count, failed_count, skipped_cap_count, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    )
      .bind(crypto.randomUUID(), dateStr, 'webhook', whSent, whFailed, nowIso)
      .run();
  }

  console.log(
    JSON.stringify({
      event: 'daily_dispatch_complete',
      date: dateStr,
      email: { sent: emSent, failed: emFailed, skippedCap: emSkippedCap, dailyCap: cap },
      webhook: { sent: whSent, failed: whFailed },
    })
  );

  return {
    ok: true,
    date: dateStr,
    email: { sent: emSent, failed: emFailed, skippedCap: emSkippedCap },
    webhook: { sent: whSent, failed: whFailed },
  };
}
