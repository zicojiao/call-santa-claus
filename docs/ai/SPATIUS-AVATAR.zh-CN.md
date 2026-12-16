# 在 Agora 通话中渲染 Spatius 数字人

[English](SPATIUS-AVATAR.md) · **简体中文**

在 Call Santa Claus 中，Agora Conversational AI 生成圣诞老人的回复，Spatius 提供数字人动作，AvatarKit 在设备上渲染。本文从浏览器加载模型讲到显示首帧，并说明通话有声音但画面仍未出现时怎么查。开始前先跑通通话，并配置可用于 Agora Conversational AI 的 Spatius 数字人。[项目配置](../../README.zh-CN.md) · [通话生命周期指南](https://recipes.agora.io/recipes/call-santa-claus)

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

## 分别排查画面和声音

从点击通话开始计时，分别记录模型加载完成、加入 RTC、首帧渲染和首段可听回复。声音和画面可能以任意顺序出现。本地排查时可用同一次通话关联这些时间点。[启动、播放和画面超时逻辑](../../src/components/VoiceCall.tsx)

| 现象 | 检查项 |
| --- | --- |
| 会话开始前模型加载失败 | 核对账号接口返回的 Spatius 项目和数字人 ID，检查 SDK 初始化和模型请求。 |
| 能听到圣诞老人，界面仍显示等待肖像 | 确认播放器绑定的是已加入频道的客户端，并检查首帧回调是否触发。示例在订阅音频后 15 秒仍未渲染首帧时显示画面不可用。 |
| 已渲染数字人，通话没有声音 | 检查会话返回的媒体 UID 对应的远端音频订阅、浏览器播放权限和音轨音量。 |
| 回调已触发，画面区域仍为空 | 检查当前视口下 AvatarKit 容器的尺寸、就绪状态和视频层透明度。 |
| 播放器绑定期间用户挂断 | 绑定完成后立即关闭。组件在等待结束后检查取消状态，清理函数解绑播放器、释放视图并移除容器。 |

分别测试冷启动和再次通话，模拟慢网，并在绑定期间挂断。确认通话仍在进行时，迟到的首帧可以显示画面。通话关闭后检查子容器和渲染回调都已清理。[通话实现](../../src/components/VoiceCall.tsx) · [AvatarKit 集成](../../src/lib/spatius-video.ts)
