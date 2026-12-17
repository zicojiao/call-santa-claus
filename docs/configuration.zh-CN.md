# 自托管 Call Santa Claus

[English](configuration.md) · **简体中文**

本地从 [配置模板](../.env.example) 复制到 .dev.vars。正式环境用 Cloudflare Worker secrets。SESSION_SECRET 使用随机值。启用登录时单独设置 BETTER_AUTH_SECRET，轮换前保留备份。

配置自己的 Agora 项目、ElevenLabs Key 和 Voice ID，以及 Spatius App ID、Avatar ID 和 API Key。Google OAuth 和 Resend 邮件链接均为可选。启用任一方式后，发送方需要登录。两种方式都留空时，礼物由原浏览器创建和管理。使用 Resend 时设置已验证的 EMAIL_FROM。使用 Google 时授权正式域名的 /api/auth/callback/google 回调。

## 首次部署

1. 在 [site.json](../src/lib/site.json) 设置公开 HTTPS 域名和联系邮箱。浏览器需要安全上下文来打开麦克风，本地回环地址可正常开发。
2. 在自己的 Cloudflare 账户创建 D1 和 R2，将数据库 ID 和桶名填写到 [wrangler.jsonc](../wrangler.jsonc)。
3. 执行 `npx wrangler d1 migrations apply DB --remote`，用 `npx wrangler secret put NAME` 写入服务端凭证。
4. 执行 `npm run deploy`。Worker 使用 Durable Objects 管理通话、录音与视频任务。定时任务清理过期内容和投递排队邮件。

可用 GIFT_GREETING_VOICE=recorded 在生成礼物时预合成祝福录音。需要供应商渲染 MP4 时设置 GIFT_VIDEO_ORIGIN 为可公开访问的 HTTPS 源站。GIFT_REVIEW_WEBHOOK 和 FEISHU_ELEVENLABS_WEBHOOK 分别用来接收人工审核申请和通话通知。

升级已有部署时，保留其 Durable Object 迁移历史。仓库提供的迁移标签适用于新建部署。付款功能已关闭。
