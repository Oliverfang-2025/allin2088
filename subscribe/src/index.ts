import { postWebhook, runDispatch, sendBrevoEmail, type SubscribeEnv } from './dispatch';
import {
  checkRateLimit,
  randomTokenHex,
  readBoundedJson,
  resolveCorsHeaders,
  timingSafeEqualStr,
  validateWebhookUrl,
  verifyTurnstile,
} from './security';
import {
  buildBrevoConfirmEmail,
  buildWelcomeWebhookPayload,
  emailSubscribeSchema,
  renderActionHtml,
  webhookSubscribeSchema,
} from './templates';

const BASE_SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function jsonResp(data: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...BASE_SECURITY_HEADERS,
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function htmlResp(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      ...BASE_SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
    },
  });
}

function getClientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? 'unknown';
}

export default {
  async fetch(request: Request, env: SubscribeEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const devMode = env.DEV_MODE === '1';
    const cors = resolveCorsHeaders(request, devMode);
    const selfOrigin = url.origin;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...BASE_SECURITY_HEADERS, ...cors } });
    }

    if (pathname === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', {
        headers: { ...BASE_SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    if (request.method === 'GET' && pathname === '/api/health') {
      return jsonResp(
        {
          ok: true,
          emailEnabled: Boolean(env.BREVO_API_KEY?.trim() || env.DEV_DRY_RUN === '1'),
          webhookEnabled: true,
          turnstileEnabled: Boolean(env.TURNSTILE_SECRET?.trim()),
          dailyEmailCap: Number(env.DAILY_EMAIL_CAP ?? '280') || 280,
        },
        200,
        cors
      );
    }

    try {
      // 1. POST /api/subscribe/email (Double Opt-in via Brevo Free Tier)
      if (request.method === 'POST' && pathname === '/api/subscribe/email') {
        const ip = getClientIp(request);
        if (!devMode && !(await checkRateLimit(env.DB, `email:${ip}`, 10, 3600))) {
          return jsonResp({ error: '请求过于频繁，请 1 小时后再试。' }, 429, cors);
        }

        const bodyRes = await readBoundedJson(request, 16 * 1024);
        if (!bodyRes.ok) return jsonResp({ error: bodyRes.error }, bodyRes.status, cors);

        const parsed = emailSubscribeSchema.safeParse(bodyRes.data);
        if (!parsed.success) {
          return jsonResp({ error: parsed.error.issues[0]?.message ?? '参数不合法' }, 400, cors);
        }
        const v = parsed.data;

        if (env.TURNSTILE_SECRET?.trim()) {
          const ok = await verifyTurnstile(
            v.turnstileToken ?? '',
            env.TURNSTILE_SECRET.trim(),
            env.TURNSTILE_HOSTNAMES ?? 'allin2088.com,www.allin2088.com',
            'subscribe_email',
            ip
          );
          if (!ok) return jsonResp({ error: '人机验证未通过，请刷新后重试。' }, 403, cors);
        }

        const now = new Date().toISOString();
        const existing = await env.DB.prepare(
          'SELECT id, status, unsubscribe_token FROM email_subscribers WHERE email = ?'
        )
          .bind(v.email)
          .first<{ id: string; status: string; unsubscribe_token: string }>();

        const confirmToken = randomTokenHex(24);
        const unsubToken = existing?.unsubscribe_token || randomTokenHex(24);
        const subId = existing?.id || crypto.randomUUID();

        if (existing) {
          await env.DB.prepare(
            `UPDATE email_subscribers
             SET locale = ?, frequency = ?, region = ?, status = ?, confirm_token = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(
              v.locale,
              v.frequency,
              v.region,
              existing.status === 'active' ? 'active' : 'pending',
              confirmToken,
              now,
              subId
            )
            .run();

          if (existing.status === 'active') {
            return jsonResp(
              {
                ok: true,
                alreadyActive: true,
                message:
                  v.locale === 'en'
                    ? 'Your email is already active—preferences updated!'
                    : '该邮箱已在订阅列表中，已为你更新推送偏好！',
              },
              200,
              cors
            );
          }
        } else {
          await env.DB.prepare(
            `INSERT INTO email_subscribers (id, email, locale, frequency, region, status, confirm_token, unsubscribe_token, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
          )
            .bind(subId, v.email, v.locale, v.frequency, v.region, confirmToken, unsubToken, now, now)
            .run();
        }

        const confirmUrl = `${selfOrigin}/api/confirm?token=${encodeURIComponent(confirmToken)}`;
        const unsubscribeUrl = `${selfOrigin}/api/unsubscribe?type=email&token=${encodeURIComponent(unsubToken)}`;
        const mailRes = await sendBrevoEmail(
          env,
          buildBrevoConfirmEmail({
            senderName: env.BREVO_SENDER_NAME,
            senderEmail: env.BREVO_SENDER_EMAIL,
            toEmail: v.email,
            locale: v.locale,
            frequency: v.frequency,
            confirmUrl,
            unsubscribeUrl,
            siteOrigin: env.SITE_ORIGIN,
          })
        );

        if (!mailRes.ok) {
          console.error(JSON.stringify({ event: 'confirm_email_failed', error: mailRes.error }));
          return jsonResp(
            {
              error:
                v.locale === 'en'
                  ? 'Email delivery service is not configured yet. Please try RSS or Group Bot push.'
                  : `确认邮件发送失败（${mailRes.error}），可先使用群机器人或免注册 RSS。`,
            },
            503,
            cors
          );
        }

        console.log(JSON.stringify({ event: 'email_subscribe_pending', locale: v.locale, frequency: v.frequency }));
        return jsonResp(
          {
            ok: true,
            message:
              v.locale === 'en'
                ? 'Confirmation email sent! Please click the link in your inbox to activate.'
                : '确认邮件已发送！请前往邮箱点击确认链接即可生效。',
            ...(env.DEV_DRY_RUN === '1' ? { devConfirmUrl: confirmUrl, devUnsubscribeUrl: unsubscribeUrl } : {}),
          },
          201,
          cors
        );
      }

      // 2. GET /api/confirm?token=...
      if (request.method === 'GET' && pathname === '/api/confirm') {
        const token = (url.searchParams.get('token') ?? '').trim();
        if (!/^[a-f0-9]{32,96}$/i.test(token)) {
          return htmlResp(
            renderActionHtml({
              title: '无效确认链接',
              heading: '确认链接无效或已过期',
              message: '请返回订阅页重新填写邮箱获取新的确认链接。',
              ctaHref: `${env.SITE_ORIGIN}/subscribe/`,
              ctaLabel: '返回订阅页 →',
            }),
            400
          );
        }
        const row = await env.DB.prepare('SELECT id, locale FROM email_subscribers WHERE confirm_token = ?')
          .bind(token)
          .first<{ id: string; locale: 'zh' | 'en' }>();
        if (!row) {
          return htmlResp(
            renderActionHtml({
              title: '未找到订阅记录',
              heading: '确认链接已失效',
              message: '该确认链接可能已被使用或已过期，如需修改偏好请重新提交邮箱。',
              ctaHref: `${env.SITE_ORIGIN}/subscribe/`,
              ctaLabel: '前往订阅页 →',
            }),
            404
          );
        }

        const now = new Date().toISOString();
        await env.DB.prepare(
          "UPDATE email_subscribers SET status = 'active', confirmed_at = ?, updated_at = ?, confirm_token = ? WHERE id = ?"
        )
          .bind(now, now, randomTokenHex(24), row.id)
          .run();

        const isEn = row.locale === 'en';
        return htmlResp(
          renderActionHtml({
            title: isEn ? 'Subscription Confirmed' : '订阅已生效',
            heading: isEn ? 'You are subscribed!' : '邮箱订阅已正式生效！',
            message: isEn
              ? 'Your email has been verified. Briefings will arrive at 08:35 CST with 1-click unsubscribe in every issue.'
              : '你的邮箱已确认成功，下一个推送日北京时间 08:35 将自动送达。每封邮件底部均带一键退订。',
            ctaHref: `${env.SITE_ORIGIN}${isEn ? '/en/digest/' : '/digest/'}`,
            ctaLabel: isEn ? 'Read Today’s AI Digest →' : '查看今日 AI 精选 →',
          }),
          200
        );
      }

      // 3. GET / POST /api/unsubscribe?type=email|webhook&token=...
      if ((request.method === 'GET' || request.method === 'POST') && pathname === '/api/unsubscribe') {
        const token = (url.searchParams.get('token') ?? '').trim();
        const type = url.searchParams.get('type') === 'webhook' ? 'webhook' : 'email';
        if (!/^[a-f0-9]{32,96}$/i.test(token)) {
          return htmlResp(
            renderActionHtml({
              title: '退订链接无效',
              heading: '退订链接无效',
              message: '未识别到有效的退订凭证。',
              ctaHref: env.SITE_ORIGIN,
              ctaLabel: '返回首页 →',
            }),
            400
          );
        }

        const now = new Date().toISOString();
        if (type === 'webhook') {
          await env.DB.prepare(
            "UPDATE webhook_subscribers SET status = 'unsubscribed', updated_at = ? WHERE manage_token = ?"
          )
            .bind(now, token)
            .run();
        } else {
          await env.DB.prepare(
            "UPDATE email_subscribers SET status = 'unsubscribed', updated_at = ? WHERE unsubscribe_token = ?"
          )
            .bind(now, token)
            .run();
        }

        if (request.method === 'POST') {
          return jsonResp({ ok: true, unsubscribed: true }, 200, cors);
        }
        return htmlResp(
          renderActionHtml({
            title: '已退订',
            heading: '已为你退订推送',
            message: '之后不会再向该渠道发送每日精选推送。若未来想重新开启，随时可以回到订阅页重新绑定。',
            ctaHref: `${env.SITE_ORIGIN}/digest/`,
            ctaLabel: '返回 AI 精选动态 →',
          }),
          200
        );
      }

      // 4. POST /api/subscribe/webhook (Feishu / WeCom / DingTalk with strict SSRF allowlist + instant welcome test card)
      if (request.method === 'POST' && pathname === '/api/subscribe/webhook') {
        const ip = getClientIp(request);
        if (!devMode && !(await checkRateLimit(env.DB, `webhook:${ip}`, 10, 3600))) {
          return jsonResp({ error: '请求过于频繁，请 1 小时后再试。' }, 429, cors);
        }

        const bodyRes = await readBoundedJson(request, 16 * 1024);
        if (!bodyRes.ok) return jsonResp({ error: bodyRes.error }, bodyRes.status, cors);

        const parsed = webhookSubscribeSchema.safeParse(bodyRes.data);
        if (!parsed.success) {
          return jsonResp({ error: parsed.error.issues[0]?.message ?? '参数不合法' }, 400, cors);
        }
        const v = parsed.data;

        if (env.TURNSTILE_SECRET?.trim()) {
          const ok = await verifyTurnstile(
            v.turnstileToken ?? '',
            env.TURNSTILE_SECRET.trim(),
            env.TURNSTILE_HOSTNAMES ?? 'allin2088.com,www.allin2088.com',
            'subscribe_webhook',
            ip
          );
          if (!ok) return jsonResp({ error: '人机验证未通过，请刷新后重试。' }, 403, cors);
        }

        const urlCheck = validateWebhookUrl(v.provider, v.webhookUrl);
        if (!urlCheck.ok) {
          return jsonResp({ error: urlCheck.error }, 400, cors);
        }

        const existing = await env.DB.prepare(
          'SELECT id, manage_token FROM webhook_subscribers WHERE webhook_url = ?'
        )
          .bind(urlCheck.url)
          .first<{ id: string; manage_token: string }>();

        const manageToken = existing?.manage_token || randomTokenHex(24);
        const unsubscribeUrl = `${selfOrigin}/api/unsubscribe?type=webhook&token=${encodeURIComponent(manageToken)}`;

        // Verify live webhook delivery BEFORE storing in D1
        const welcomePayload = buildWelcomeWebhookPayload(v.provider, {
          label: v.label,
          siteOrigin: env.SITE_ORIGIN,
          unsubscribeUrl,
        });
        const probe = await postWebhook(env, {
          provider: v.provider,
          webhookUrl: urlCheck.url,
          signingSecret: v.signingSecret,
          payload: welcomePayload,
        });
        if (!probe.ok) {
          return jsonResp(
            { error: `测试卡片发送失败（${probe.error}），请确认 Webhook 地址与加签密钥正确。` },
            400,
            cors
          );
        }

        const now = new Date().toISOString();
        if (existing) {
          await env.DB.prepare(
            `UPDATE webhook_subscribers
             SET provider = ?, signing_secret = ?, label = ?, frequency = ?, region = ?, status = 'active', consecutive_failures = 0, updated_at = ?
             WHERE id = ?`
          )
            .bind(v.provider, v.signingSecret, v.label, v.frequency, v.region, now, existing.id)
            .run();
        } else {
          await env.DB.prepare(
            `INSERT INTO webhook_subscribers (id, provider, webhook_url, signing_secret, label, frequency, region, status, manage_token, consecutive_failures, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, 0, ?, ?)`
          )
            .bind(
              crypto.randomUUID(),
              v.provider,
              urlCheck.url,
              v.signingSecret,
              v.label,
              v.frequency,
              v.region,
              manageToken,
              now,
              now
            )
            .run();
        }

        console.log(JSON.stringify({ event: 'webhook_subscribed', provider: v.provider, frequency: v.frequency }));
        return jsonResp(
          {
            ok: true,
            message: '测试欢迎卡片已送达你的群！每日 08:35 推送已生效（群卡片内含一键退订链接）。',
            ...(env.DEV_DRY_RUN === '1' ? { devUnsubscribeUrl: unsubscribeUrl } : {}),
          },
          201,
          cors
        );
      }

      // 5. POST /api/dispatch (authenticated manual/CI trigger)
      if (request.method === 'POST' && pathname === '/api/dispatch') {
        const expectedSecret = env.DISPATCH_SECRET?.trim() ?? '';
        const authHeader = request.headers.get('Authorization') ?? '';
        const supplied = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (!expectedSecret || !supplied || !(await timingSafeEqualStr(supplied, expectedSecret))) {
          return jsonResp({ error: 'Unauthorized' }, 401, cors);
        }

        let overrideDigest: unknown = undefined;
        let forceWeekly = false;
        if ((request.headers.get('Content-Type') ?? '').includes('application/json')) {
          const bodyRes = await readBoundedJson(request, 64 * 1024);
          if (bodyRes.ok && bodyRes.data && typeof bodyRes.data === 'object') {
            const obj = bodyRes.data as { digest?: unknown; forceWeekly?: boolean };
            overrideDigest = obj.digest;
            forceWeekly = obj.forceWeekly === true;
          }
        }

        const summary = await runDispatch(env, { overrideDigest, forceWeekly, selfOrigin });
        return jsonResp(summary, summary.ok ? 200 : 502, cors);
      }

      return jsonResp({ error: 'Not Found' }, 404, cors);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'subscribe_worker_error',
          path: pathname,
          message: err instanceof Error ? err.message : 'unknown',
        })
      );
      return jsonResp({ error: '服务内部错误，请稍后重试' }, 500, cors);
    }
  },

  async scheduled(_controller: ScheduledController, env: SubscribeEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runDispatch(env, { selfOrigin: 'https://subscribe.allin2088.com' }));
  },
};
