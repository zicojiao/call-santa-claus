# Call Santa Claus

[English](README.md) · **简体中文**

[![Agora Conversational AI](https://img.shields.io/badge/Agora-Conversational%20AI-00B4E5)](https://docs.agora.io/en/ai/build/managed-mode?utm_source=santa-readme)

在浏览器里和 Spatius 数字人圣诞老人视频通话，由 Agora Conversational AI 实现实时对话。

[在线体验](https://callsantaclaus.app) · [浏览 Agora Recipes](https://recipes.agora.io/recipes/call-santa-claus?utm_source=santa-readme) · [通话实现指南](docs/ai/RECIPE.zh-CN.md)

<p align="center"><img src="docs/images/call-santa-claus.png" alt="Spatius 圣诞老人视频通话，画面有静音和挂断按钮" width="300" /></p>

## 1. 配置账号

1. 从 [Agora 官网](https://www.agora.io/en/?utm_source=santa-readme)注册，然后到 [Agora Console](https://console.agora.io/?utm_source=santa-readme)创建或选择一个已启用 Conversational AI 的项目，打开 **Home → Manage credentials**，复制该项目的 **App ID** 和 **Primary certificate**。本示例通过 Agora 托管模式使用 Deepgram 和 OpenAI，无需单独申请这两家的 API 密钥。可用模型以 Agora 项目权限为准。[项目凭证说明](https://docs.agora.io/en/introduction/console-setup?utm_source=santa-readme) · [托管模式说明](https://docs.agora.io/en/ai/build/managed-mode?utm_source=santa-readme)
2. 创建一个具有语音合成权限的 [ElevenLabs API key](https://elevenlabs.io/app/developers/api-keys)，再从[音色库](https://elevenlabs.io/app/voice-library)复制一个你的账号有权使用的音色 ID。先把这个 ID 填到 `SANTA_VOICE_ID`。
3. 打开 Spatius Studio，在 **Avatar Library** 里复制你选的 Avatar ID，再到 **Apps → Developer → API Key** 找 App ID 和 API Key。[Spatius 配置指南](https://docs.spatius.ai/agora-convoai/convo-ai-agent)

## 2. 本地运行

使用 Node.js 22（22.12 或更高的 22.x 版本）和 npm。

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
```

打开 `.dev.vars`，填入上一步取得的凭证和音色 ID。将 `openssl` 生成的随机值填入 `SESSION_SECRET`。不要把 `.dev.vars` 提交到 Git。

```dotenv
AGORA_APP_ID="your-agora-app-id"
AGORA_APP_CERTIFICATE="your-agora-app-certificate"
SESSION_SECRET="your-generated-random-value"
ELEVENLABS_API_KEY="your-elevenlabs-api-key"
SANTA_VOICE_ID="your-santa-voice-id"
SPATIUS_APP_ID="your-spatius-app-id"
SPATIUS_AVATAR_ID="your-spatius-avatar-id"
SPATIUS_API_KEY="your-spatius-api-key"
SANTA_VIDEO_ENABLED="true"
```

```sh
npm run dev
```

打开 [http://127.0.0.1:5178](http://127.0.0.1:5178)，进入 **Santa** 的通话准备页，选择 **Video**，点击 **Start video call**。允许麦克风访问后，说一句 “I’d like a train for Christmas.”，确认 Santa 回应时数字人也会动。

Agora RTC 传输 ElevenLabs 的 24 kHz 音频和 Spatius 动作数据，AvatarKit 在浏览器里渲染数字人。截图来自正式站，自部署实例会使用你在 `SPATIUS_AVATAR_ID` 中配置的形象。 [Spatius 接入文档](https://docs.spatius.ai/agora-convoai/client)

## 自定义角色或通话流程

- [agora.ts](src/server/agora.ts) 配置语音识别、语言模型和语音合成。想调整圣诞老人的说话方式和开场白，可以修改 [character-conversation.ts](src/server/character-conversation.ts) ，也可以在服务端设置 `SANTA_SYSTEM_PROMPT` 和 `SANTA_GREETING`。
- [VoiceCall.tsx](src/components/VoiceCall.tsx) 负责采集麦克风音频、播放 Agora 音视频并处理通话转写。转写用于判断发言轮次，通话界面不显示字幕。视频通话可开启摄像头预览，画面只在本机显示。
- [family.ts](src/server/family.ts) 通过 Cloudflare Durable Object 记录通话时长，并在挂断或心跳超时后结束会话。[avatar.ts](src/server/avatar.ts) 配置独立的 Spatius 媒体发布端，[spatius-video.ts](src/lib/spatius-video.ts) 将 AvatarKit 接到浏览器里的 Agora 客户端。

要部署自己的实例，在 [site.json](src/lib/site.json) 填自己的站点地址，在 [wrangler.jsonc](wrangler.jsonc) 配置 Cloudflare 账号和 Worker，再用 Wrangler secrets 写入服务端凭证。变量和已有部署的迁移说明见[配置文档](docs/configuration.zh-CN.md)。

## 相关链接

[Agora 官网](https://www.agora.io/) · [Spatius](https://www.spatius.ai/) · [LINUX DO 社区](https://linux.do/)

## 许可证

代码采用 [MIT 许可证](LICENSE)。
