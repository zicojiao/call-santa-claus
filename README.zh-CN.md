# Call Santa Claus

[English](README.md) · **简体中文**

家长填写祝福，默认无需登录即可生成专属礼物链接。收到链接的人可以直接接听圣诞老人视频通话，挂断后还能查看祝福卡片。实时对话由 Agora Conversational AI 提供，语音由 ElevenLabs 合成，数字人由 Spatius 渲染。

[在线体验](https://callsanta.agora.io/) · [Agora Recipes](https://recipes.agora.io/recipes/call-santa-claus?utm_source=santa-readme) · [通话实现指南](docs/ai/RECIPE.zh-CN.md)

<p align="center"><img src="docs/images/call-santa-claus.png" alt="与 Spatius 圣诞老人视频通话" width="300" /></p>

## 1. 准备账号

- 在 [Agora 控制台](https://console.agora.io/) 创建启用了 Conversational AI 的项目，获取 App ID 和主证书。示例使用 Agora 托管的语音识别和语言模型。
- 到 [ElevenLabs](https://elevenlabs.io/app/developers/api-keys) 创建支持文本转语音的 API Key，并准备一个账号可用的 Voice ID。
- 在 [Spatius Studio](https://docs.spatius.ai/agora-convoai/convo-ai-agent) 获取应用的 App ID、API Key 和数字人的 Avatar ID。
- 可选配置 Google OAuth 或 Resend 邮件链接。启用任一登录方式后，发送方需要登录。Google OAuth 的本地授权回调为 `http://127.0.0.1:5178/api/auth/callback/google`。Resend 的 `EMAIL_FROM` 使用账号已验证域名上的发件地址。

## 2. 在本地运行视频通话

使用 Node.js 22.12 或更高的 Node.js 22 版本。

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
npm run db:local
npm run dev
```

启动前填写 `.dev.vars`。生成的随机值用于 `SESSION_SECRET`。启用登录时再单独生成 `BETTER_AUTH_SECRET`。Wrangler 会创建本地 D1、R2 和 Durable Object 状态。

打开[本地页面](http://127.0.0.1:5178/)，填写祝福并创建礼物。用另一个浏览器窗口打开礼物链接，允许麦克风后接听。挂断后可以查看祝福卡片。未配置登录时，发送方的礼物记录和额度通过签名 Cookie 关联到原浏览器。

## 部署

在 `src/lib/site.json` 填写站点域名和联系邮箱。创建自己的 Cloudflare D1、R2，将数据库 ID 和桶名写入 `wrangler.jsonc`，应用数据库迁移，并把服务凭证配置为 Worker secrets。使用 Google 登录时，将正式域名的回调地址加入 OAuth 配置。最后执行 `npm run deploy`。[部署和升级说明](docs/configuration.zh-CN.md)

## 相关链接

[Agora Website](https://www.agora.io/) · [Spatius Website](https://www.spatius.ai/) · [LINUX DO Community](https://linux.do/)

## 协议

代码采用 [MIT 协议](LICENSE)。图片、字体和商标见[素材说明](docs/assets.md)。
