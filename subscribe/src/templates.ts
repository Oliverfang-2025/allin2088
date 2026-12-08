import { z } from 'zod';
import type { WebhookProvider } from './security';

export const emailSubscribeSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('邮箱格式不正确').max(180),
    frequency: z.enum(['daily', 'weekly']).default('daily'),
    region: z.enum(['all', 'cn', 'global']).default('all'),
    locale: z.enum(['zh', 'en']).default('zh'),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();

export const webhookSubscribeSchema = z
  .object({
    provider: z.enum(['feishu', 'wecom', 'dingtalk']),
    webhookUrl: z.string().trim().url('Webhook 必须是合法 URL').max(500),
    signingSecret: z.string().trim().max(200).optional().default(''),
    label: z.string().trim().max(40).optional().default(''),
    frequency: z.enum(['daily', 'weekly']).default('daily'),
    region: z.enum(['all', 'cn', 'global']).default('all'),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();

export const dailyItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  source: z.string(),
  category: z.string(),
  region: z.enum(['cn', 'global']),
  publishedAt: z.string(),
  url: z.string().url(),
});

export const dailyDigestPayloadSchema = z.object({
  schemaVersion: z.number().optional(),
  siteUrl: z.string().url(),
  capturedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  capturedAt: z.string().optional(),
  cnItems: z.array(dailyItemSchema).default([]),
  globalItems: z.array(dailyItemSchema).default([]),
  enItems: z.array(dailyItemSchema).default([]),
  topModels: z
    .array(
      z.object({
        rank: z.number(),
        name: z.string(),
        organization: z.string(),
        eciScore: z.number(),
        isOpenWeights: z.boolean().optional(),
        inputPricePerM: z.number().nullable(),
        outputPricePerM: z.number().nullable(),
        sourceUrl: z.string().url(),
      })
    )
    .default([]),
  recentModels: z
    .array(
      z.object({
        name: z.string(),
        organization: z.string(),
        isChinaLab: z.boolean().optional(),
        releaseDate: z.string(),
        inputPricePerM: z.number().nullable(),
        outputPricePerM: z.number().nullable(),
        sourceUrl: z.string().url(),
      })
    )
    .default([]),
});

export type DailyDigestPayload = z.infer<typeof dailyDigestPayloadSchema>;

export interface BrevoEmailPayload {
  sender: { name: string; email: string };
  to: Array<{ email: string }>;
  subject: string;
  htmlContent: string;
  textContent: string;
  headers?: Record<string, string>;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUsd(v: number | null): string {
  if (v === null) return 'N/A';
  if (v === 0) return '$0';
  return v >= 1 ? `$${v.toFixed(2).replace(/\.00$/, '')}` : `$${v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function buildBrevoConfirmEmail(opts: {
  senderName: string;
  senderEmail: string;
  toEmail: string;
  locale: 'zh' | 'en';
  frequency: 'daily' | 'weekly';
  confirmUrl: string;
  unsubscribeUrl: string;
  siteOrigin: string;
}): BrevoEmailPayload {
  const isEn = opts.locale === 'en';
  const freqLabel = isEn
    ? opts.frequency === 'daily'
      ? 'Daily (08:35 CST)'
      : 'Weekly (Mondays)'
    : opts.frequency === 'daily'
      ? '每日精选（08:35）'
      : '每周汇总（周一）';

  const subject = isEn
    ? '[allin2088] Confirm your AI Digest subscription'
    : '【AI实践榜】请确认你的每日 AI 精选邮件订阅';

  const htmlContent = `<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;background:#F7F8FA;padding:24px;color:#0D1626;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE1E8;border-top:4px solid #0B2D52;padding:24px;">
    <p style="font-size:12px;color:#0B2D52;font-weight:700;letter-spacing:0.08em;margin:0 0 8px;">ALLIN2088.COM · ${isEn ? 'AI PRACTITIONERS INDEX' : 'AI实践榜'}</p>
    <h1 style="font-size:20px;margin:0 0 12px;">${isEn ? 'Confirm your email subscription' : '确认开启邮件订阅'}</h1>
    <p style="font-size:14px;line-height:1.7;color:#475569;margin:0 0 18px;">
      ${
        isEn
          ? `You requested ${freqLabel} briefings from allin2088.com. Click the button below to activate delivery. If you did not request this, simply ignore this email.`
          : `你正在订阅 allin2088.com（${freqLabel}）。点击下方按钮确认后生效；如果非本人操作，直接忽略即可。`
      }
    </p>
    <p style="margin:0 0 20px;">
      <a href="${escapeHtml(opts.confirmUrl)}" style="display:inline-block;background:#0B2D52;color:#FFFFFF;text-decoration:none;padding:11px 20px;font-weight:600;font-size:14px;">
        ${isEn ? 'Confirm Subscription →' : '确认开启订阅 →'}
      </a>
    </p>
    <p style="font-size:12px;color:#64748B;border-top:1px solid #DCE1E8;padding-top:12px;margin:0;">
      ${isEn ? 'Website' : '主站'}：<a href="${escapeHtml(opts.siteOrigin)}" style="color:#0B2D52;">${escapeHtml(opts.siteOrigin)}</a> ·
      <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#64748B;">${isEn ? 'Unsubscribe' : '退订'}</a>
    </p>
  </div></body></html>`;

  const textContent = isEn
    ? `Confirm your allin2088.com subscription (${freqLabel}):\n${opts.confirmUrl}\n\nUnsubscribe: ${opts.unsubscribeUrl}`
    : `请点击链接确认你的 allin2088.com 邮件订阅（${freqLabel}）：\n${opts.confirmUrl}\n\n一键退订：${opts.unsubscribeUrl}`;

  return {
    sender: { name: opts.senderName, email: opts.senderEmail },
    to: [{ email: opts.toEmail }],
    subject,
    htmlContent,
    textContent,
    headers: {
      'List-Unsubscribe': `<${opts.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

function selectDigestItems(daily: DailyDigestPayload, locale: 'zh' | 'en', region: 'all' | 'cn' | 'global') {
  if (locale === 'en') {
    const filtered = region === 'all' ? daily.enItems : daily.enItems.filter((i) => i.region === region);
    return (filtered.length > 0 ? filtered : daily.enItems).slice(0, 6);
  }
  if (region === 'cn') return daily.cnItems.slice(0, 6);
  if (region === 'global') return daily.globalItems.slice(0, 6);
  return [...daily.cnItems.slice(0, 4), ...daily.globalItems.slice(0, 4)];
}

export function buildBrevoDigestEmail(opts: {
  senderName: string;
  senderEmail: string;
  toEmail: string;
  locale: 'zh' | 'en';
  region: 'all' | 'cn' | 'global';
  daily: DailyDigestPayload;
  unsubscribeUrl: string;
}): BrevoEmailPayload {
  const isEn = opts.locale === 'en';
  const items = selectDigestItems(opts.daily, opts.locale, opts.region);
  const digestUrl = `${opts.daily.siteUrl}${isEn ? '/en/digest/' : '/digest/'}`;
  const modelsUrl = `${opts.daily.siteUrl}${isEn ? '/en/models/' : '/models/'}`;

  const subject = isEn
    ? `[allin2088 AI Digest] ${opts.daily.capturedDate}: ${items[0]?.title.slice(0, 64) ?? 'Daily Lab & Model Updates'}`
    : `【AI实践榜精选 ${opts.daily.capturedDate}】${items[0]?.title.slice(0, 38) ?? '今日 AI 热点与模型动态'}`;

  const itemsHtml = items
    .map(
      (it) => `<li style="margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid #EFF2F6;">
        <div style="font-size:11px;color:#64748B;margin-bottom:3px;">${it.region === 'cn' ? (isEn ? '[China Lab] ' : '[国内 AI] ') : ''}${escapeHtml(it.source)} · ${escapeHtml(it.publishedAt)}</div>
        <a href="${escapeHtml(it.url)}" style="font-size:15px;font-weight:700;color:#0B2D52;text-decoration:none;">${escapeHtml(it.title)}</a>
        <p style="font-size:13px;color:#475569;margin:4px 0 0;line-height:1.6;">${escapeHtml(it.summary)}</p>
      </li>`
    )
    .join('');

  const topModelsHtml = opts.daily.topModels
    .slice(0, 3)
    .map(
      (m) =>
        `<tr><td style="padding:6px 8px;border-bottom:1px solid #EFF2F6;font-weight:700;">#${m.rank}</td><td style="padding:6px 8px;border-bottom:1px solid #EFF2F6;">${escapeHtml(m.name)} (${escapeHtml(m.organization)})</td><td style="padding:6px 8px;border-bottom:1px solid #EFF2F6;text-align:right;font-weight:700;color:#0B2D52;">${m.eciScore.toFixed(1)}</td><td style="padding:6px 8px;border-bottom:1px solid #EFF2F6;text-align:right;color:#475569;">${fmtUsd(m.inputPricePerM)}/${fmtUsd(m.outputPricePerM)}</td></tr>`
    )
    .join('');

  const radarLine =
    opts.daily.recentModels.length > 0
      ? `<p style="font-size:12.5px;color:#475569;margin:10px 0 0;"><strong>${isEn ? 'New Model Radar' : '近期新模型雷达'}：</strong>${opts.daily.recentModels
          .slice(0, 4)
          .map((r) => `<a href="${escapeHtml(r.sourceUrl)}" style="color:#0B2D52;">${escapeHtml(r.name)}</a>`)
          .join(' · ')}</p>`
      : '';

  const htmlContent = `<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;background:#F7F8FA;padding:20px;color:#0D1626;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE1E8;border-top:4px solid #0B2D52;padding:24px;">
    <p style="font-size:11.5px;color:#0B2D52;font-weight:700;letter-spacing:0.08em;margin:0 0 6px;">ALLIN2088.COM · ${escapeHtml(opts.daily.capturedDate)}</p>
    <h1 style="font-size:21px;margin:0 0 16px;">${isEn ? 'Daily Primary-Source AI Digest' : '每日一手 AI 精选与模型榜速递'}</h1>
    <ul style="list-style:none;padding:0;margin:0 0 18px;">${itemsHtml}</ul>
    ${
      topModelsHtml
        ? `<h2 style="font-size:15px;margin:0 0 8px;">${isEn ? 'AI Model Leaderboard Top 3 (Epoch ECI)' : '大模型实测榜 Top 3（Epoch ECI）'}</h2>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">${topModelsHtml}</table>${radarLine}`
        : ''
    }
    <p style="margin:20px 0 16px;">
      <a href="${escapeHtml(digestUrl)}" style="display:inline-block;background:#0B2D52;color:#FFFFFF;text-decoration:none;padding:10px 16px;font-weight:600;font-size:13.5px;margin-right:8px;">${isEn ? 'Open Full Digest →' : '查看全部精选 →'}</a>
      <a href="${escapeHtml(modelsUrl)}" style="display:inline-block;background:#FFFFFF;color:#0B2D52;border:1px solid #0B2D52;text-decoration:none;padding:9px 14px;font-weight:600;font-size:13.5px;">${isEn ? 'Model Index →' : '完整模型榜 →'}</a>
    </p>
    <p style="font-size:12px;color:#64748B;border-top:1px solid #DCE1E8;padding-top:12px;margin:0;">
      ${isEn ? 'Sent by allin2088.com · ' : '由 allin2088.com 发送 · '}
      <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#64748B;">${isEn ? 'One-Click Unsubscribe' : '一键退订'}</a>
    </p>
  </div></body></html>`;

  const textLines = [
    `${isEn ? 'allin2088 AI Digest' : 'AI实践榜每日精选'} · ${opts.daily.capturedDate}`,
    '',
    ...items.map((it, idx) => `${idx + 1}. ${it.title} (${it.source})\n   ${it.url}`),
    '',
    `${isEn ? 'Full digest' : '完整精选'}: ${digestUrl}`,
    `${isEn ? 'Model leaderboard' : '模型榜'}: ${modelsUrl}`,
    `${isEn ? 'Unsubscribe' : '一键退订'}: ${opts.unsubscribeUrl}`,
  ];

  return {
    sender: { name: opts.senderName, email: opts.senderEmail },
    to: [{ email: opts.toEmail }],
    subject,
    htmlContent,
    textContent: textLines.join('\n'),
    headers: {
      'List-Unsubscribe': `<${opts.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

export function buildWelcomeWebhookPayload(provider: WebhookProvider, opts: { label: string; siteOrigin: string; unsubscribeUrl: string }) {
  const title = 'AI实践榜（allin2088.com）推送已连接';
  const body =
    `已成功绑定${opts.label ? `「${opts.label}」` : '当前群'}！\n\n` +
    `- 每日北京时间 08:35 自动推送国内 AI + 海外一手精选与大模型榜单动态。\n` +
    `- 随时查看完整版：[allin2088.com/digest/](${opts.siteOrigin}/digest/)\n` +
    `- 如需停止推送：[一键退订](${opts.unsubscribeUrl})`;

  if (provider === 'feishu') {
    return {
      msg_type: 'interactive',
      card: {
        header: { title: { tag: 'plain_text', content: title }, template: 'blue' },
        elements: [
          { tag: 'markdown', content: body },
          {
            tag: 'action',
            actions: [
              {
                tag: 'button',
                text: { tag: 'plain_text', content: '打开 allin2088.com' },
                type: 'primary',
                url: `${opts.siteOrigin}/digest/`,
              },
            ],
          },
        ],
      },
    };
  }
  if (provider === 'wecom') {
    return { msgtype: 'markdown', markdown: { content: `### ${title}\n${body}` } };
  }
  return { msgtype: 'markdown', markdown: { title, text: `### ${title}\n${body}` } };
}

export function buildDailyWebhookPayload(
  provider: WebhookProvider,
  opts: { daily: DailyDigestPayload; region: 'all' | 'cn' | 'global'; unsubscribeUrl: string }
) {
  const { daily } = opts;
  const cn = opts.region === 'global' ? [] : daily.cnItems.slice(0, opts.region === 'cn' ? 6 : 3);
  const gl = opts.region === 'cn' ? [] : daily.globalItems.slice(0, opts.region === 'global' ? 6 : 3);
  const top3 = daily.topModels.slice(0, 3);
  const radar = daily.recentModels.slice(0, 3);

  const sections: string[] = [];
  if (cn.length > 0) {
    sections.push(
      `**国内 AI 动态**\n` +
        cn.map((it, i) => `${i + 1}. [${it.title}](${it.url})（${it.source}）`).join('\n')
    );
  }
  if (gl.length > 0) {
    sections.push(
      `**海外一手发布**\n` +
        gl.map((it, i) => `${i + 1}. [${it.title}](${it.url})（${it.source}）`).join('\n')
    );
  }
  if (top3.length > 0) {
    const modelLine = top3.map((m) => `#${m.rank} ${m.name} (${m.eciScore.toFixed(1)})`).join(' · ');
    const radarLine = radar.length > 0 ? `\n近期新模型：${radar.map((r) => r.name).join(' / ')}` : '';
    sections.push(`**大模型实测榜 Top 3**\n${modelLine}${radarLine}`);
  }
  sections.push(`[查看全部精选](${daily.siteUrl}/digest/) · [大模型榜](${daily.siteUrl}/models/) · [一键退订](${opts.unsubscribeUrl})`);

  const md = sections.join('\n\n');
  const title = `AI实践榜每日精选 · ${daily.capturedDate}`;

  if (provider === 'feishu') {
    return {
      msg_type: 'interactive',
      card: {
        header: { title: { tag: 'plain_text', content: title }, template: 'blue' },
        elements: [
          { tag: 'markdown', content: md },
          {
            tag: 'action',
            actions: [
              {
                tag: 'button',
                text: { tag: 'plain_text', content: '打开 allin2088.com 完整版' },
                type: 'primary',
                url: `${daily.siteUrl}/digest/`,
              },
            ],
          },
        ],
      },
    };
  }
  if (provider === 'wecom') {
    return { msgtype: 'markdown', markdown: { content: `### ${title}\n\n${md}` } };
  }
  return { msgtype: 'markdown', markdown: { title, text: `### ${title}\n\n${md}` } };
}

export function renderActionHtml(opts: {
  title: string;
  heading: string;
  message: string;
  ctaHref: string;
  ctaLabel: string;
}): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(opts.title)} | allin2088</title>
<style>body{margin:0;background:#F7F8FA;color:#0D1626;font:15px/1.65 system-ui,-apple-system,sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px}
.card{max-width:480px;width:100%;background:#fff;border:1px solid #DCE1E8;border-top:4px solid #0B2D52;padding:28px}
.eyebrow{font:700 11px/1.4 ui-monospace,monospace;letter-spacing:.1em;color:#0B2D52;margin:0 0 8px}
h1{font-size:22px;margin:0 0 10px}p{color:#475569;margin:0 0 20px}
a.btn{display:inline-block;background:#0B2D52;color:#fff;text-decoration:none;padding:10px 18px;font-weight:600;font-size:14px}</style></head>
<body><main class="card"><p class="eyebrow">ALLIN2088.COM · SUBSCRIPTION</p><h1>${escapeHtml(opts.heading)}</h1><p>${escapeHtml(opts.message)}</p><a class="btn" href="${escapeHtml(opts.ctaHref)}">${escapeHtml(opts.ctaLabel)}</a></main></body></html>`;
}
