# allin2088-subscribe（0 元免费订阅与每日推送 Worker）

独立于主站静态产物的轻量 Cloudflare Worker，部署在 `https://subscribe.allin2088.com`，全程运行在 Cloudflare Free + Brevo Free 套餐内：

- **Cloudflare Workers Free**：10 万次请求/天；单次调度严格限制 `<= 40` 次出站子请求（低于 50 次上限），基于 `last_sent_date` 幂等防重发。
- **Cloudflare D1 Free**：存储邮箱订阅、群机器人 Webhook、发信统计与 IP 限流。
- **Brevo 免费发信**：官方免费额度 **300 封/天**；Worker 内置硬上限 `DAILY_EMAIL_CAP = 280`（预留 20 封给双确认邮件），绝不产生意外超额费用。
- **飞书 / 企业微信 / 钉钉群机器人 Webhook**：0 元不限群人数，内置严格官方域名白名单防 SSRF、支持飞书/钉钉 HMAC-SHA256 加签、连续 5 次失败自动暂停。
- **Cloudflare Turnstile Free（可选）**：设置 `TURNSTILE_SECRET` 与前端 `turnstileSiteKey` 即自动开启无限次人机校验。

## 首次上线步骤（在 `subscribe/` 目录下执行）

1. **注册免费 Brevo 账号并验证发信域名**：
   - 注册 [Brevo](https://www.brevo.com/) 免费版 → 在 `Senders & Domains` 添加 `allin2088.com` 并按提示在 Cloudflare DNS 配置 SPF/DKIM 记录 → 创建 API Key（`v3`）。
2. **创建 D1 数据库并回填 `database_id`**：
   ```bash
   npx wrangler d1 create allin2088-subscribe-db
   # 将输出的 database_id 填入 subscribe/wrangler.jsonc
   npm run db:migrate:remote
   ```
3. **写入 Worker 密钥（不入仓库）**：
   ```bash
   npx wrangler secret put BREVO_API_KEY
   npx wrangler secret put DISPATCH_SECRET
   # 可选：若启用 Turnstile 防刷
   # npx wrangler secret put TURNSTILE_SECRET
   ```
4. **部署 Worker**：
   ```bash
   npm run deploy
   ```
5. **（可选）联动 GitHub Actions**：在主仓库 GitHub Secrets 新增 `SUBSCRIBE_DISPATCH_SECRET`（与上面 `DISPATCH_SECRET` 一致），每日同步部署完成后即刻触发推送；即便不配，Worker 自身的 Cron（每天北京时间 08:35）也会准时自动推送。

## 本地开发与测试

```bash
npm install
npm run types
npm run db:migrate:local
npm run typecheck
npm test
npm run deploy:dry-run
```
