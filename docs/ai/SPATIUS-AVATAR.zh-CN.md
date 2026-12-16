# 在 Agora 通话中渲染 Spatius 数字人

[English](SPATIUS-AVATAR.md) · **简体中文**

在 Call Santa Claus 中，Agora Conversational AI 生成圣诞老人的回复，Spatius 提供数字人动作，AvatarKit 在设备上渲染。本文从浏览器加载模型讲到显示首帧，并说明通话有声音但画面仍未出现时怎么查。开始前先跑通通话，并配置可用于 Agora Conversational AI 的 Spatius 数字人。[项目配置](../../README.zh-CN.md) · [通话生命周期指南](https://recipes.agora.io/recipes/call-santa-claus)

## 跑通示例并找到 WASM 资源

准备 Node.js 22、Agora Conversational AI 项目、可用于 Agora 的 Spatius 数字人，以及 ElevenLabs 音色。按 README 配好服务后，运行 `npm ci` 和 `npm run dev`。打开 `http://127.0.0.1:5178`，选择 Santa 的 **Video** 模式，允许使用麦克风，听到问候后说一句话。观察等待肖像是否切换成实时数字人，听清一次回复。示例使用 AvatarKit 1.3.14、RTC 适配器 1.1.7 和 Agora Web SDK 4.24.3。[配置命令与环境变量](../../README.zh-CN.md) · [依赖版本](../../package.json)

AvatarKit 以 JavaScript 文件的位置为基准查找标量和 SIMD 版 WebAssembly 二进制文件。Vite 配置跳过 AvatarKit 的依赖预打包，并将 SDK 的二进制文件写入客户端的 `assets/` 目录。运行 `npm run build` 后，在 `dist/client/assets/` 查找两种 `avatar_core_wasm*.wasm` 文件。如果部署后 JavaScript 能加载，但模型初始化失败，在浏览器 Network 面板核对 WASM 请求。即使返回 HTTP 200，响应正文如果是回退的 HTML，初始化也会失败。[Vite 配置](../../vite.config.ts)

Worker 在账号接口声明视频可用和接受视频通话请求时，都使用 `spatiusSanta()` 检查配置。启用 `SANTA_VIDEO_ENABLED`，配置 Spatius 凭证、ElevenLabs key 和 Santa 音色，并将 `TTS_PROVIDER` 留空或设为 `elevenlabs`。缺少配置时，账号响应会省略视频字段。即使客户端仍发出视频启动请求，服务端也会重新检查。[视频配置](../../src/server/avatar.ts) · [账号与通话启动](../../src/server/family.ts)

## 准备并复用模型

浏览器从账号接口返回值中读取 Spatius App ID 和 Avatar ID，以 RTC 模式初始化 AvatarKit，再调用 `AvatarManager.shared.load` 加载模型。示例在获得麦克风权限后、请求 `/call/start` 前准备模型。模型加载失败时，浏览器可以在启动 Agent 会话前报错。Spatius API key 留在服务端。[模型加载代码](../../src/lib/spatius-video.ts) · [服务端配置](../../src/server/avatar.ts)

模型准备完成后返回绑定函数。会话接口返回的 App ID 和 Avatar ID 都与准备好的模型一致时，复用该函数。任意一项变化时，根据会话返回值加载模型。将 `AvatarPlayer` 绑定到浏览器即将用来加入频道的同一个 H.264 Agora RTC 客户端。由 `AvatarView.onFirstRendering` 回调标记画面就绪。[启动和渲染回调](../../src/components/VoiceCall.tsx) · [Spatius 客户端配置](https://docs.spatius.ai/agora-convoai/client)

```mermaid
flowchart LR
  A[加载 AvatarKit 和数字人模型] --> B[启动通话]
  B --> C{已准备的模型与会话一致}
  C -->|是| D[绑定播放器]
  C -->|否| E[加载会话指定的模型]
  E --> D
  D --> F[加入 Agora RTC]
  F --> G[渲染首帧]
```

## 保留等待页肖像

把 AvatarKit 挂载到通话画面的子容器中。AvatarKit 可以为子容器设置 `position: relative`，应用继续控制画面层和按钮的位置。子容器占满画面。视频层保持透明，收到首帧回调并更新就绪状态后再显示。[AvatarKit 容器](../../src/lib/spatius-video.ts) · [图层和取景样式](../../src/call.css)

示例在浏览器端调整构图，场景画面以顶部中央为缩放基准，较矮的视口使用较小的缩放比例。调整时，在同一视口尺寸下并排查看等待页和首帧截图，对齐脸部大小和视线高度，并确认静音与挂断按钮在两个状态下都清楚可见。

## 绑定应用自己的 RTC 客户端

浏览器为通话创建一个 H.264 客户端。Spatius 文档也展示了由 SDK 建立连接的方式。给现有通话增加数字人时，继续使用应用自己的客户端，并在加入频道前调用 `attach`。示例的 `prepareSpatius` 返回绑定函数，由它创建挂载容器、设置首帧回调并返回清理函数。[Spatius 客户端配置](https://docs.spatius.ai/agora-convoai/client) · [浏览器适配器](../../src/lib/spatius-video.ts)

下面的代码展示通话启动顺序。`session` 是服务端响应，`attach` 是所选数字人的绑定函数，`surface` 是已挂载的元素。完整组件还在每个相关异步操作完成后检查取消状态，并处理音频播放失败。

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

视频通话中，浏览器播放 Spatius 发布者的音频，并通过 Agent UID 识别对话事件。浏览器按会话返回的 `mediaUid` 播放音频，按配置的 Agent UID 处理消息。该链路中服务端为 ElevenLabs 和 Spatius 配置了 24 kHz 采样率。[通话启动与清理](../../src/components/VoiceCall.tsx) · [会话返回值](../../src/server/agora.ts) · [数字人适配器](../../src/server/avatar.ts) · [TTS 配置](../../src/server/tts.ts)

## 分别排查画面和声音

从点击通话开始计时，分别记录模型加载完成、加入 RTC、首帧渲染和首段可听回复。声音和画面可能以任意顺序出现。本地排查时可用同一次通话关联这些时间点。[启动、播放和画面超时逻辑](../../src/components/VoiceCall.tsx)

示例从启动组件开始给通话 45 秒完成连接。订阅指定音频后会清除这个启动期限。如果这时还没有首帧，示例另设 15 秒画面等待窗口。后续首帧仍可以清除画面警告。应用另外通过远端音量判断何时收到可听声音。

首帧回调用于确认启动阶段画面就绪。要检查后续动作，实际说一句话，观察下一次回复时的数字人口型。示例没有持续检查数字人帧状态。

| 现象 | 检查项 |
| --- | --- |
| 会话开始前模型加载失败 | 核对账号接口返回的 Spatius 项目和数字人 ID，检查 SDK 初始化和模型请求。 |
| 能听到圣诞老人，界面仍显示等待肖像 | 确认播放器绑定的是已加入频道的客户端，并检查首帧回调是否触发。示例在订阅音频后 15 秒仍未渲染首帧时显示画面不可用。 |
| 已渲染数字人，通话没有声音 | 检查会话返回的媒体 UID 对应的远端音频订阅、浏览器播放权限和音轨音量。 |
| 回调已触发，画面区域仍为空 | 检查当前视口下 AvatarKit 容器的尺寸、就绪状态和视频层透明度。 |
| 播放器绑定期间用户挂断 | 绑定完成后立即关闭。组件在等待结束后检查取消状态，清理函数解绑播放器、释放视图并移除容器。 |

## 在本地复现三种故障

使用自己的测试账号，每轮结束后撤销临时改动。在 DevTools 中记录网络状态和事件时间，截图时避开会话令牌。

| 本地操作 | 预期结果 |
| --- | --- |
| 在 DevTools 禁用浏览器缓存，拦截 `*avatar_core_wasm*.wasm`，重新发起视频通话。 | 数字人在发出 `POST /api/call/start` 前准备失败。查看失败的资源请求和响应类型。 |
| 暂时把 `spatius-video.ts` 的首帧回调改为空函数。 | 订阅远端音频后仍显示等待肖像。画面等待窗口结束后出现提示，同一通话的音频可以继续。 |
| 在 `await player.attach(client)` 完成后加一小段延迟，绑定函数仍在等待时点击挂断。 | 应用为已启动的会话发出 `POST /api/call/stop`。绑定函数返回后，组件调用清理函数并移除容器。可在 `host.remove()` 加断点，观察界面关闭后的清理。 |

## 验证集成

1. 运行 `npm test -- src/server/avatar.test.ts`，检查视频启用条件、发布者 UID、SDK 配置序列化和浏览器响应字段。测试中的服务商响应使用模拟数据。
2. 运行 `npm run build`，检查 `dist/client/assets/` 中的两种 WebAssembly 文件。
3. 使用自己的服务账号在浏览器测一次冷启动、再次通话、慢网、拒绝麦克风，以及绑定过程中挂断。在慢网测试里记录等待肖像是否仍可见、是否出现画面不可用提示，以及迟到的首帧能否清除提示。
4. 在竖屏和横屏重复画面检查。挂断后确认数字人容器消失，麦克风指示灯熄灭，再次拨号时创建新的播放器。[测试代码](../../src/server/avatar.test.ts)
