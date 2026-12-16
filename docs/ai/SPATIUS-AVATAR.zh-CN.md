# 用 Agora Conversational AI 和 Spatius 做一个会对话的圣诞老人数字人

[English](SPATIUS-AVATAR.md) · **简体中文**

打开视频通话，问圣诞老人今晚哪只驯鹿带队。他用麦克风听你说话，以圣诞老人的口吻回答，脸部随语音做出动作。这个示例使用 Agora Conversational AI 实时对话、ElevenLabs 合成圣诞老人的语音、Spatius AvatarKit 在浏览器里渲染角色。你可以换一段开场白、选自己的音色和形象，在开源 Web 应用里拨打测试。[体验线上 Demo](https://callsanta.agora.io/) · [查看源码](https://github.com/zicojiao/call-santa-claus)

## 1. 选定圣诞老人的角色、声音和形象

| 要做什么 | 在哪里配置 |
| --- | --- |
| **圣诞老人怎么回答** | 在 Agora 项目中启用 Conversational AI。Worker 把角色指令和问候语传给 Agent，由 Agora 托管的语音识别和语言模型处理对话。 |
| **圣诞老人怎么说话** | 选择账号可用的 ElevenLabs 音色，把音色 ID 填入 `SANTA_VOICE_ID`。 |
| **圣诞老人长什么样** | 在 Spatius Studio 选择可用于美国区 Agora Conversational AI 的数字人，取得项目 App ID、Avatar ID 和 API key。线上示例展示项目的 Santa，你本地运行时会渲染自己所选的形象。 |

使用 Node.js 22.12 或更高的 22 系列版本。克隆仓库、安装依赖，并把 `.env.example` 复制成 `.dev.vars`。填入 Agora 凭证、`SESSION_SECRET`、ElevenLabs 和 Spatius 配置。设置 `SANTA_VIDEO_ENABLED="true"`，将 `TTS_PROVIDER` 留空或设为 `elevenlabs`。API key 和 Agora App Certificate 保留在 Worker。[完整配置与环境变量](../../README.zh-CN.md) · [Spatius Studio](https://app.spatius.ai/)

第一次通话可以在服务端的 `.dev.vars` 中试用下面的角色设置：

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Ho ho ho! It’s Santa. Want to ask me about the reindeer?"
```

角色配置会与所选语言以及应用中适合儿童的对话规则一起传给 Agent。开场白负责第一句话，角色指令影响后续回复。[角色和开场白配置](../../src/server/character-conversation.ts)

## 2. 把圣诞老人的语音接到数字人

Worker 用问候语、角色指令、语音识别和语言模型创建 Agora Agent。发起 Santa 视频通话时，再接入 ElevenLabs 音色和 `SpatiusAvatar` 适配器：

```ts
const configured = agent
  .withTts(elevenLabsTts(env, "santa"))
  .withAvatar(santaAvatar(env));
```

示例两边使用相同的 24 kHz 采样率。Agent UID 对应对话事件，Spatius 发布者使用另一个 UID，发布通话里播放的音频。Worker 将后者作为 `mediaUid` 返回给浏览器，并提供加载形象所需的 Spatius App ID 和 Avatar ID。[Agent 配置](../../src/server/agora.ts) · [Spatius 适配器](../../src/server/avatar.ts) · [语音配置](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[用户麦克风] -->|Agora RTC| B[Agora Conversational AI]
  B -->|回复文本| C[ElevenLabs 语音]
  C -->|24 kHz 语音| D[Spatius 数字人发布者]
  D -->|Agora RTC| E[浏览器播放语音并渲染 AvatarKit]
```

## 3. 在视频通话中显示圣诞老人

获得麦克风权限后，浏览器以 RTC 模式初始化 AvatarKit，并在启动 Agent 前加载数字人。模型加载失败时，可以提前结束准备流程。会话返回的两个数字人 ID 与已加载配置一致时，浏览器复用准备好的模型。[模型准备](../../src/lib/spatius-video.ts) · [通话启动](../../src/components/VoiceCall.tsx)

通话创建一个 H.264 Agora RTC 客户端。加入频道前，将准备好的数字人绑定到这个客户端，并播放 Worker 选定发布者的音频。下方的 `attach` 由模型加载函数返回，`surface` 是已挂载的容器，`session` 来自 Worker。完整组件处理取消和播放失败。[Spatius 客户端指南](https://docs.spatius.ai/agora-convoai/client) · [通话实现](../../src/components/VoiceCall.tsx)

```ts
const rtc = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
const closeAvatar = await attach(rtc, surface, () => setVideoReady(true));

rtc.on("user-published", async (user, type) => {
  if (type !== "audio" || String(user.uid) !== String(session.mediaUid)) return;
  await rtc.subscribe(user, "audio");
  user.audioTrack?.play();
});

await rtc.join(session.appId, session.channel, session.token, Number(session.uid));
```

在 `AvatarView.onFirstRendering` 触发前，先显示圣诞老人的等待肖像。AvatarKit 使用子容器，静音和挂断按钮由应用布局。换形象时，用相同的手机视口比较等待肖像与实时画面，对齐脸部大小和视线。挂断时，应用解绑播放器、释放视图，再离开 RTC 频道。[数字人容器和清理](../../src/lib/spatius-video.ts) · [通话界面样式](../../src/call.css)

## 4. 拨一次电话并检查效果

运行 `npm run dev`，打开 `http://127.0.0.1:5178`，选择 **Santa → Video** 并允许麦克风。听到问候后问一句 “Which reindeer is leading tonight?”。确认只听到一路声音，圣诞老人回复时脸部会动。挂断后再拨一次，检查播放器是否重新初始化。

发布前运行 `npm run build`，检查 `dist/client/assets/` 是否包含标量版和 SIMD 版的 `avatar_core_wasm*.wasm`。示例的 Vite 插件会把这两份文件写入浏览器资源目录。[Vite 配置](../../vite.config.ts)

| 现象 | 检查项 |
| --- | --- |
| 通话开始前视频不可用 | 检查 `SANTA_VIDEO_ENABLED`、Spatius 和 ElevenLabs 配置，以及当前 Agora 环境是否可用该数字人。 |
| 部署后模型初始化失败 | 在 DevTools 确认 WASM 响应类型是 `application/wasm`。如果返回的是 HTML，即使状态为 200，初始化也会失败。 |
| 听到圣诞老人，画面还是等待肖像 | 确认播放器在加入频道前绑定到了同一个 RTC 客户端，并检查 `onFirstRendering`。订阅音频后等 15 秒仍无首帧会显示提示，迟到的首帧仍能显示画面。 |
| 数字人出现，通话没声音 | 核对远端音频发布者与 `mediaUid`，再检查浏览器播放权限和远端音轨音量。 |
| 数字人绑定期间用户挂断 | 绑定函数返回后，组件会检查取消状态并清理播放器。确认容器被移除，下一次通话能正常启动。 |

用自己的测试账号复现两个情况。在 DevTools 禁用缓存并拦截 `*avatar_core_wasm*.wasm`，确认模型加载失败发生在发出通话启动请求前。恢复网络请求后，临时让首帧回调不更新 UI，确认同一通电话能继续听见回复，但画面仍显示等待肖像。每次测试后撤销临时改动。

运行 `npm test -- src/server/avatar.test.ts`，用模拟服务响应验证视频启用条件、发布者 UID 和浏览器收到的字段。再用真实通话验收角色回复、画面和口型。[数字人测试](../../src/server/avatar.test.ts)

想做另一个版本的圣诞老人，可以先改问候语和角色指令，再为它选音色与形象。每改一项就用同一个问题拨一次电话，能直接听出或看出是哪项配置带来的变化。[完整通话流程指南](https://recipes.agora.io/recipes/call-santa-claus)
