# 用 Agora Conversational AI 和 Spatius 做一个会对话的圣诞老人数字人

[English](SPATIUS-AVATAR.md) · **简体中文**

给圣诞老人打个视频电话，问他今晚哪只驯鹿带队。Agora Conversational AI 听懂问题并生成回复，ElevenLabs 把回复变成语音，Spatius 让浏览器里的圣诞老人跟着开口。你可以自己选形象、配声音，再给他写一句开场白。[体验线上 Demo](https://callsanta.agora.io/) · [查看源码](https://github.com/zicojiao/call-santa-claus)

## 1. 选定圣诞老人的角色、声音和形象

用 Node.js 22.12 或更高的 22 系列版本。克隆仓库后运行 `npm ci`，把 `.env.example` 复制成 `.dev.vars`。

1. 在 Agora Console 打开一个已启用 Conversational AI 的项目。把 App ID 和 App Certificate 填进 `.dev.vars`。[Agora 项目配置](../../README.zh-CN.md#1-配置账号)
2. 在 ElevenLabs 选一个你想给圣诞老人用的音色，把 Voice ID 填入 `SANTA_VOICE_ID`，再填上 ElevenLabs API Key。[ElevenLabs 音色库](https://elevenlabs.io/app/voice-library)
3. 打开 Spatius Studio，在 **Avatar Library** 里挑一个形象，复制它的 Avatar ID。再到 **Apps → Developer → API Key** 找 App ID 和 API Key。这三项分别填入 `SPATIUS_AVATAR_ID`、`SPATIUS_APP_ID` 和 `SPATIUS_API_KEY`。[Avatar Library](https://app.spatius.ai/avatars/library) · [Spatius 服务端配置](https://docs.spatius.ai/agora-convoai/convo-ai-agent)

填好 `SESSION_SECRET`，将 `SANTA_VIDEO_ENABLED` 设为 `true`。如果配置了 `TTS_PROVIDER`，请设为 `elevenlabs`。API Key 和 Agora App Certificate 放在服务端配置里。[完整环境变量](../../README.zh-CN.md#2-本地运行)

在 `.dev.vars` 加上这两行，就能换掉默认的角色设定和开场白。

```dotenv
SANTA_SYSTEM_PROMPT="Play Santa Claus in a friendly Christmas conversation. Give short replies and ask one question at a time."
SANTA_GREETING="Ho ho ho! It’s Santa. Want to ask me about the reindeer?"
```

`SANTA_GREETING` 是接通后听到的第一句话。`SANTA_SYSTEM_PROMPT` 影响接下来怎么聊。代码会一并传入所选语言和给儿童对话设的规则。[角色和开场白配置](../../src/server/character-conversation.ts)

## 2. 把圣诞老人的语音接到数字人

Worker 先配置聆听和回复的 Agora Agent。拨 Santa 的视频电话时，用下面两行接上声音和形象。

```ts
const configured = agent
  .withTts(elevenLabsTts(env, "santa"))
  .withAvatar(santaAvatar(env));
```

ElevenLabs 合成的语音和 Spatius 接收的语音都设为 24 kHz。浏览器拿到 `mediaUid` 后，只播放这个 UID 发出的音频。Agent 用另一个 UID 发送对话事件。示例在服务端把 Agora 的区域设为 `Area.US`，把 Spatius 的区域设为 `us-west`。[Agent 配置](../../src/server/agora.ts) · [Spatius 适配器](../../src/server/avatar.ts) · [语音配置](../../src/server/tts.ts)

```mermaid
flowchart LR
  A[用户麦克风] -->|Agora RTC| B[Agora Conversational AI]
  B -->|回复文本| C[ElevenLabs 语音]
  C -->|24 kHz 语音| D[Spatius 数字人发布者]
  D -->|Agora RTC 音频和动作数据| E[浏览器播放语音并渲染数字人]
```

## 3. 在视频通话中显示圣诞老人

你允许使用麦克风后，浏览器才加载数字人模型。模型加载成功，再请求启动 Agent。如果会话返回的 Spatius App ID 和 Avatar ID 都与刚才加载的一致，就直接复用模型。[模型准备](../../src/lib/spatius-video.ts) · [通话启动](../../src/components/VoiceCall.tsx)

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

应用把麦克风音轨发到频道里，圣诞老人就能听到你说话。接通前先显示一张圣诞老人的静态图。等 `AvatarView.onFirstRendering` 触发，再切到实时画面。AvatarKit 有自己的容器，静音和挂断按钮放在外面。换了形象，可以在手机上看看两张脸在切换时有没有跳动。挂断后，应用解绑播放器、释放视图，再离开 RTC 频道。[通话实现](../../src/components/VoiceCall.tsx) · [数字人容器和清理](../../src/lib/spatius-video.ts) · [通话界面样式](../../src/call.css)

## 4. 拨一次电话并检查效果

运行 `npm run dev`，打开 `http://127.0.0.1:5178`。选 **Santa → Video**，点 **Start video call**，允许使用麦克风。听完开场白，问一句 “Which reindeer is leading tonight?” 看看口型能不能跟上，听听有没有重声。挂断后再打一次，确认画面能重新显示。

发布前运行 `npm run build`，检查 `dist/client/assets/` 是否包含标量版和 SIMD 版的 `avatar_core_wasm*.wasm`。示例的 Vite 插件会把这两份文件写入浏览器资源目录。[Vite 配置](../../vite.config.ts)

| 现象 | 检查项 |
| --- | --- |
| Santa 没有视频选项 | 检查 `SANTA_VIDEO_ENABLED`、三项 Spatius 配置、ElevenLabs API Key 和 `SANTA_VOICE_ID`。如果填了 `TTS_PROVIDER`，确认它的值是 `elevenlabs`。 |
| 部署后模型初始化失败 | 在 DevTools 确认 WASM 响应类型是 `application/wasm`。如果返回的是 HTML，即使状态为 200，初始化也会失败。 |
| 听得到圣诞老人，画面还是静态图 | 确认播放器在加入频道前绑定到了同一个 RTC 客户端，并检查 `onFirstRendering`。订阅音频后等 15 秒还没收到首帧，界面会显示提示。首帧到了仍能切到实时画面。 |
| 数字人出现，通话没声音 | 核对远端音频发布者与 `mediaUid`，再检查浏览器播放权限和远端音轨音量。 |
| 数字人绑定期间用户挂断 | 绑定函数返回后，组件会检查取消状态并清理播放器。确认容器被移除，下一次通话能正常启动。 |

想测资源缺失的情况，可以在 DevTools 禁用缓存并拦截 `*avatar_core_wasm*.wasm`，然后重新拨一次。数字人应在请求启动 Agent 前加载失败。测完解除拦截。

运行 `npm test -- src/server/avatar.test.ts`，用模拟服务响应验证视频启用条件、发布者 UID 和浏览器收到的字段。再用真实通话验收角色回复、画面和口型。[数字人测试](../../src/server/avatar.test.ts)

换一句开场白、一个音色或一个形象，再打一次试试。想看应用怎么启动、维持和结束通话，可以接着读原教程。[通话流程指南](https://recipes.agora.io/recipes/call-santa-claus)
