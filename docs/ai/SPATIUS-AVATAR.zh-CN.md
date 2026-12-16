# 用 Agora Conversational AI 和 Spatius 做一个会对话的圣诞老人数字人

[English](SPATIUS-AVATAR.md) · **简体中文**

Call Santa Claus 是一个开源的圣诞老人视频通话应用。Agora Conversational AI 负责实时对话，ElevenLabs 合成语音，Spatius AvatarKit 在浏览器里渲染圣诞老人。通话由 Cloudflare Worker 启动和结束。[体验线上 Demo](https://callsanta.agora.io/) · [查看源码](https://github.com/zicojiao/call-santa-claus)

## 1. 配置项目、音色和形象

用 Node.js 22（22.12 或更新的 22.x 版本）。先准备本地配置文件。

```sh
git clone https://github.com/zicojiao/call-santa-claus.git
cd call-santa-claus
npm ci
cp .env.example .dev.vars
openssl rand -hex 32
```

1. 在 Agora Console 打开一个已启用 Conversational AI 的项目。把 App ID 和 App Certificate 分别填入 `AGORA_APP_ID` 和 `AGORA_APP_CERTIFICATE`。[Agora 项目配置](../../README.zh-CN.md#1-配置账号)
2. 在 ElevenLabs 选一个你想给圣诞老人用的音色，把 Voice ID 填入 `SANTA_VOICE_ID`，把语音合成密钥填入 `ELEVENLABS_API_KEY`。[ElevenLabs 音色库](https://elevenlabs.io/app/voice-library)
3. 打开 Spatius Studio，在 **Avatar Library** 里挑一个形象，复制它的 Avatar ID。再到 **Apps → Developer → API Key** 找 App ID 和 API Key。这三项分别填入 `SPATIUS_AVATAR_ID`、`SPATIUS_APP_ID` 和 `SPATIUS_API_KEY`。[Avatar Library](https://app.spatius.ai/avatars/library) · [Spatius 服务端配置](https://docs.spatius.ai/agora-convoai/convo-ai-agent)

把刚才生成的随机值填入 `SESSION_SECRET`，再将 `SANTA_VIDEO_ENABLED` 设为 `true`。如果配置了 `TTS_PROVIDER`，请设为 `elevenlabs`。API Key 和 Agora App Certificate 放在服务端配置里。[环境变量说明](../configuration.zh-CN.md)

在 `.dev.vars` 加上这两行，就能换掉默认的角色设定和开场白。

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Hi! It's Santa. What would you like for Christmas?"
```

`SANTA_GREETING` 是接通后听到的第一句话。`SANTA_SYSTEM_PROMPT` 影响接下来怎么聊。开场白按原文朗读。选择的语言会写入后续的对话指令。[角色和开场白配置](../../src/server/character-conversation.ts)

## 2. 把圣诞老人的语音接到数字人

服务端从 `agora-agents` 2.9.0 引入 `SpatiusAvatar`。在 `src/server/avatar.ts` 里，适配器需要项目凭证、一个独立的 RTC 发布者 UID，以及将要收到的语音采样率。这里的 App ID 和 Avatar ID 来自 `spatiusSanta()`，这个函数也会检查视频通话是否已启用。

```ts
return new SpatiusAvatar({
  spatiusApiKey: env.SPATIUS_API_KEY!.trim(),
  spatiusAppId: spatius.appId,
  spatiusAvatarId: spatius.avatarId,
  agoraUid: AVATAR_UID,
  region: "us-west",
  sampleRate: 24000,
});
```

服务端在 `startAgent()` 里配置 Agora Agent 的角色提示、Deepgram 语音识别和 OpenAI 模型。示例通过 Agora 托管模式使用这两项服务。视频通话会再接上 ElevenLabs 和 Spatius。下面摘的是创建视频会话的部分。`channel` 是这通电话的频道，`AGENT_UID` 是 Agent 自己的 UID，`uid` 是来电者的 UID。

```ts
const configured = agent
  .withTts(elevenLabsTts(env, input.character))
  .withAvatar(santaAvatar(env));
const session = configured.createSession({
  channel,
  agentUid: AGENT_UID,
  remoteUids: [uid],
  idleTimeout: 25,
  expiresIn: ExpiresIn.hours(1),
  debug: false,
});
const agentId = await session.start();
```

两个地方都要用同一个采样率。示例在 `elevenLabsTts()` 和 `santaAvatar()` 里都设为 24 kHz。Agent 启动后，Worker 给来电者签发频道 Token。浏览器用返回的 `appId`、`channel`、`uid` 和 `token` 加入频道，按 `mediaUid` 找到 Spatius 发出的音轨。来电者、Agent 和 Spatius 发布者各用一个 UID。Agent 发对话事件，Spatius 发布者发来电者听到的声音。示例在服务端把 Agora 的区域设为 `Area.US`，把 Spatius 的区域设为 `us-west`。[Agent 配置](../../src/server/agora.ts) · [Spatius 适配器](../../src/server/avatar.ts) · [语音配置](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[用户麦克风] -->|Agora RTC| B[Agora Conversational AI]
  B -->|回复文本| C[ElevenLabs 语音]
  C -->|24 kHz 语音| D[Spatius 数字人发布者]
  D -->|Agora RTC 音频和动作数据| E[浏览器播放语音并渲染数字人]
```

## 3. 在视频通话中显示圣诞老人

浏览器从 `GET /api/account` 的 `santaVideo.spatius` 取 App ID 和 Avatar ID。用户允许使用麦克风后，`prepareSpatius()` 先用 `DrivingServiceMode.rtc` 初始化 AvatarKit，再用 `AvatarManager.shared.load(avatarId)` 加载模型。加载成功后才发 `POST /api/call/start`，避免模型打不开时还启动 Agent。如果会话返回的两个 ID 和预加载的一致，就复用这个模型。[模型准备](../../src/lib/spatius-video.ts) · [通话启动](../../src/components/VoiceCall.tsx)

Web 端用 `@spatius/avatarkit` 创建视图，用 `@spatius/avatarkit-rtc` 接 Agora。下面把 `prepareSpatius()` 返回的绑定逻辑展开。仓库里的函数还会在绑定失败或通话结束时移除视图。`avatar` 是已加载的模型，`surface` 是通话画面的容器，`mic` 是先前创建的麦克风音轨。用 H.264 客户端，先绑定播放器，再加入 RTC 频道。[Spatius 客户端指南](https://docs.spatius.ai/agora-convoai/client) · [通话实现](../../src/components/VoiceCall.tsx)

```ts
const rtc = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
const host = document.createElement("div");
host.className = "spatius-avatar";
surface.appendChild(host);
const view = new AvatarView(avatar, host);
view.onFirstRendering = () => setVideoReady(true);
const player = new AvatarPlayer(new AgoraProvider(), view);
await player.attach(rtc);

rtc.on("user-published", async (user, type) => {
  if (type !== "audio" || String(user.uid) !== String(session.mediaUid)) return;
  await rtc.subscribe(user, "audio");
  user.audioTrack?.play();
});

await rtc.join(session.appId, session.channel, session.token, Number(session.uid));
await rtc.publish(mic);
```

通话连接时先显示静态图。等 `AvatarView.onFirstRendering` 触发，再切到实时画面。视频通话的转录用 `TEXT` 模式。逐词对齐会等 Agent UID 的音频时间戳，这一路声音由 Spatius UID 发布。

挂断时关闭麦克风音轨，解绑播放器、移除视图并离开 RTC 频道。浏览器也会把应用的会话 ID 发给 `POST /api/call/stop`，由 Worker 停掉 Agent。[通话实现](../../src/components/VoiceCall.tsx) · [数字人容器和清理](../../src/lib/spatius-video.ts) · [通话界面样式](../../src/call.css)

## 4. 拨一次电话并检查效果

运行 `npm run dev`，打开 `http://127.0.0.1:5178`。打开 **Santa**，确认选中 **Video**，点 **Start video call**，允许使用麦克风。听完开场白，说说你想要什么圣诞礼物。确认圣诞老人能接着你的话回答，口型跟得上，声音没有重叠。挂断后再打一次，确认画面能重新显示。示例的视频通话上限是 60 秒。[示例时长配置](../../src/lib/demo-policy.json)

发布前运行 `npm run build`，检查 `dist/client/assets/` 是否包含标量版和 SIMD 版的 `avatar_core_wasm*.wasm`。开发时，Vite 把 `@spatius/avatarkit` 排除在依赖预构建之外。打包时，插件再把 SDK 的 WASM 文件复制到客户端资源目录。[Vite 配置](../../vite.config.ts)

| 现象 | 检查项 |
| --- | --- |
| Santa 没有视频选项 | 检查 `SANTA_VIDEO_ENABLED`、三项 Spatius 配置、ElevenLabs API Key 和 `SANTA_VOICE_ID`。如果填了 `TTS_PROVIDER`，确认它的值是 `elevenlabs`。 |
| 部署后模型初始化失败 | 在 DevTools 确认 WASM 响应类型是 `application/wasm`。如果返回的是 HTML，即使状态为 200，初始化也会失败。 |
| 听得到圣诞老人，画面还是静态图 | 确认播放器在加入频道前绑定到了同一个 RTC 客户端，并检查 `onFirstRendering`。订阅音频后等 15 秒还没收到首帧，界面会显示提示。首帧到了仍能切到实时画面。 |
| 数字人出现，通话没声音 | 核对远端音频发布者与 `mediaUid`，再检查浏览器播放权限和远端音轨音量。 |
| 挂断或重拨后还留着上一通的画面 | 检查 `attach()` 在挂断后才返回时，组件是否关闭了播放器并移除了容器。 |

想测资源缺失的情况，可以在 DevTools 禁用缓存并拦截 `*avatar_core_wasm*.wasm`，刷新页面再拨一次。数字人应在请求启动 Agent 前加载失败。测完解除拦截。

运行 `npm test -- src/server/avatar.test.ts`，用模拟服务响应验证视频启用条件、发布者 UID 和浏览器收到的字段。再用真实通话验收角色回复、画面和口型。[数字人测试](../../src/server/avatar.test.ts)

计时、心跳和退出后的清理见完整的通话流程。[通话流程指南](https://recipes.agora.io/recipes/call-santa-claus)
