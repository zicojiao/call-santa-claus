# 用 Agora Conversational AI 和 Spatius 实现 Santa 视频通话

[English](RECIPE.md) · **简体中文**

圣诞节快到了，为自己的孩子做一个能和圣诞老人通话的小应用，让他们说出圣诞愿望，听到 Santa 的回应。

本教程使用 **Agora Conversational AI** 实现实时对话，再通过 **Spatius** 让 Santa 出现在屏幕上。我们沿着实际代码，从创建 Agent 讲到媒体播放与会话安全结束。

[体验 Call Santa Claus](https://callsantaclaus.app/) · [获取源码](https://github.com/zicojiao/call-santa-claus) · [账号配置与安装](https://github.com/zicojiao/call-santa-claus/blob/main/README.zh-CN.md#1-配置账号)

<p align="center"><img src="https://raw.githubusercontent.com/zicojiao/call-santa-claus/main/docs/images/call-santa-claus.webp" alt="手机上的 Santa 视频通话，包含静音与挂断按钮" width="300" /></p>

## 1. 先定义什么叫通话成功

用户可以告诉 Santa 圣诞愿望、听到简短回复、打断他说话并告别。视频是在同一段对话上增加会动的 Santa，不是再启动一套独立对话。本机摄像头小窗可选，且不发布到频道。

请先配置好仓库再跟随本文：需要可用 Conversational AI 的 Agora 项目；当前音色配置还需要 ElevenLabs key；视频另外需要 Spatius 的 App ID、Avatar ID 和 API Key。[README](https://github.com/zicojiao/call-santa-claus/blob/main/README.zh-CN.md#1-配置账号)负责账号与安装命令，本文重点解释实现。代码片段对应仓库锁定的 `agora-agents` 2.9.0 API。

**验证点：**使用自己的账号在本地跑通 Spatius 视频通话。页面出现、API 返回成功、听到回复、渲染数字人首帧，是四个不同结果。

## 2. 将会话控制与实时媒体分开

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Worker / Family
  participant A as Agora Conversational AI
  participant V as Spatius
  B->>W: Start call
  W->>W: Validate input and reserve quota
  W->>A: Create agent session
  W-->>B: Channel, caller UID, short-lived token, media UID
  B->>A: Microphone over Agora RTC
  A-->>B: Voice reply over Agora RTC
  opt Video mode
    A->>V: Synthesized speech
    V-->>B: Speech and avatar motion over Agora RTC
    B->>B: Render avatar locally with AvatarKit
  end
  B->>W: Heartbeat / hangup
  W->>A: Stop agent and settle minutes
```

浏览器负责权限和播放，Worker 负责创建 Agora 会话，Cloudflare Durable Object 负责分钟余额和活动通话记录。媒体通过 Agora RTC 传输，不经过 React API 处理函数。

[api.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/api.ts) 用签名 HttpOnly cookie 找到当前浏览器的 Family 对象，并检查 POST 请求来源。[family.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/family.ts) 在创建 Agent 前验证输入、剩余时间并预留浏览器／网络额度。串行队列防止同一对象的两次开始请求竞态，同时避免在 Cloudflare 初始化锁内等待慢供应商请求。

**原因：**一个界面按钮无法在标签页消失后保证单通话或结算用量，这些决定需要服务端负责。这里的 cookie 只是浏览器身份，不是可恢复账号，也不能强力防御蓄意攻击者。

**验证点：**同一浏览器发起两次开始请求，第二次不应创建另一个活动 Agent。连接中取消后，检查已创建的会话是否被停止。

## 3. 先组合 Agent，再启动一个会话

[agora.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/agora.ts) 用 App ID 和 App Certificate 创建 `AgoraClient`，再构造带有开场白、角色指令和话轮检测配置的 `Agent`。链式配置接入托管语音识别和语言模型；[tts.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/tts.ts)提供所选声线。

关键是从“Agent 配置”进入“一次运行中的会话”。以下摘自 `startAgent`，变量在该函数前文已定义：

```ts
const configured = input.mode === "video"
    ? agent.withTts(elevenLabsTts(env, input.character)).withAvatar(santaAvatar(env))
    : agent.withTts(characterTts(env, input.character));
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

`remoteUids` 指定 Agent 应听取哪个用户；`AGENT_UID` 是 Agent 控制身份。视频模式下，数字人用另一个 UID 发布媒体。`session.start()` 成功后，服务端生成限定频道的用户 RTC/RTM token；App Certificate 和供应商 key 不会传到浏览器。如果启动后生成 token 失败，代码会停止刚创建的 Agent。

一小时的会话凭证有效期不是应用允许的通话时长。[Family](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/family.ts)执行 `maxSeconds` 限制，[demo-policy.json](https://github.com/zicojiao/call-santa-claus/blob/main/src/lib/demo-policy.json)提供示例视频预算。

**验证点：**检查开始响应只有频道、UID、短期 token 和会话数据，不含供应商 key。挂断后确认对应 Agent 停止。临时 token 也不要粘贴到日志或截图里。

## 4. 把角色行为作为服务端配置

[character-conversation.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/character-conversation.ts)提供一个最小的圣诞角色示例，以及每个角色独立的服务端提示词／开场白覆盖入口。默认只要求友好、简短的对话；它不是生产优化后的脚本。

通过服务端 `SANTA_SYSTEM_PROMPT` 和 `SANTA_GREETING` 定义自己的角色，使用 `MRS_*`／`COMET_*` 配置其他角色。配置方法见[配置说明](https://github.com/zicojiao/call-santa-claus/blob/main/docs/configuration.zh-CN.md)，不要把调优提示词写入浏览器、测试快照或公开仓库。

可选姓名和愿望作为 JSON 数据附加，不作为新的指令，也不包含内部档案 ID。示例保留基本边界：不承诺真实礼物、不索取联系信息、不声称能看到摄像头。提示词不能保证每次模型输出。

**验收点：**检查默认角色、服务端覆盖、语言选择和输入数据分离，再使用真实语音测试你自己定义的角色行为。

## 5. 协调停顿、等待音和打断

下面的简化示例展示 [agora.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/agora.ts) 如何应用可选配置；完整 Agent 还会启用媒体和消息功能：

```ts
const settings = agentSettings(env);
const agent = new Agent({
  client: agora(env),
  instructions,
  greeting,
  ...settings.history,
  ...settings.turns,
});
```

[agent-settings.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/agent-settings.ts)只在运营者显式提供有效参数时才添加 VAD／生成配置。留空时沿用 SDK／服务商默认值；不会嵌入生产调优参数。缩短静音或打断等待可能改善响应速度，也可能增加误打断，需要在自己的设备和网络上验证。

[VoiceCall.tsx](https://github.com/zicojiao/call-santa-claus/blob/main/src/components/VoiceCall.tsx) 订阅 toolkit 的转写和打断事件。转写仅在内部帮助判断用户说完、忽略被打断的回复和协调告别，不显示字幕面板。[对话监测器](https://github.com/zicojiao/call-santa-claus/blob/main/src/lib/call-watchdog.ts)区分首段音频未到、播放被拦截和回复延迟。

用户主动拨号时启动等待音，检测到远端说话活动时停止；结束清理和播放被拦截的恢复流程也会停止等待音。远端音频轨道可能先发布、后出现声音，所以“轨道已发布”不是用户听见 Santa 的证据。

**验证点：**检查开场前静音、麦克风拒绝、自动播放被拦截、Santa 说话时插话和用户句中停顿。确认等待音不会盖住 Santa 的回复，也不会在关闭通话后继续响。

## 6. 接入数字人时区分媒体身份

[avatar.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/avatar.ts) 检查配置后返回以下适配器：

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

Agent 控制 UID 为 `123456`，数字人媒体 UID 为 `123457`。服务端把选定的 `mediaUid` 返回浏览器。[VoiceCall.tsx](https://github.com/zicojiao/call-santa-claus/blob/main/src/components/VoiceCall.tsx) 中订阅前的检查为：

```ts
if (String(user.uid) !== mediaUid || disposed || finished || type !== 'audio') return;
await rtc.subscribe(user, 'audio');
```

视频模式在加入频道前，将 [AvatarKit](../../src/lib/spatius-video.ts) 绑定到使用 H.264 的 Agora 客户端。AvatarKit 读取动作数据，在浏览器里渲染数字人。应用播放数字人 UID 的音频，并用 Agent UID 处理对话转录。等待头像在 AvatarKit 回报首帧后切换。本机摄像头预览使用独立的媒体流，仅在设备上显示。

**验证点：**确认口型在动且只有一路声音；在摄像头权限提示仍打开时结束通话，之后允许权限也不能留下正在运行的摄像头。可在 Spatius Studio 查看可用额度。

## 7. 浏览器消失后也要结束通话

```mermaid
stateDiagram-v2
  [*] --> Preparing
  Preparing --> Connecting: microphone granted / session reserved
  Preparing --> Ended: denied or cancelled
  Connecting --> Active: remote audio track subscribed
  Connecting --> Ended: startup deadline or failure
  Active --> Recovering: temporary connection loss
  Recovering --> Active: same session restored
  Recovering --> Ended: recovery deadline
  Active --> Ended: goodbye, hangup or time limit
  Ended --> [*]: stop agent and tracks / settle time
```

正常挂断请求服务端；心跳和 Durable Object alarm 覆盖关闭标签页或连接丢失。[family.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/server/family.ts)记录结束状态，停止 Agora Agent，结算额度，写入余额并移除活动会话。清理失败时由 alarm 重试。

[billing.ts](https://github.com/zicojiao/call-santa-claus/blob/main/src/lib/billing.ts) 对应用用量结算设置边界：

```ts
  if (connected === undefined) return 0;
  return Math.max(
    0,
    Math.min(
      maxSeconds,
      Math.ceil((Math.min(ended, lastSeen + 8000) - connected) / 1000),
    ),
  );
```

未连接的通话消耗零应用分钟；已连接用量受通话上限及“最后心跳加八秒宽限”限制。当前代码从订阅远端音频轨道开始记录连接时间，首段可听声音另行检测，用来停止回铃音并管理播放状态。应用分钟不等于供应商计费，这个规则也不能保证失败连接不产生供应商费用。

**验证点：**分别正常挂断、关标签页、短暂离线、耗尽时长。检查 Agent 最终停止，重试不会重复结算。有限重连应恢复同一会话，而不是默默创建新的付费通话。

## 8. 验证并改造成自己的角色体验

| 场景 | 应观察的结果 |
|---|---|
| 语音对话 | 一个口头愿望获得一个可理解的回复。 |
| 打断 | 旧回答停止，后续回答跟随新输入。 |
| 视频 | 视频首帧已解码且在动，只有一路声音。 |
| 短暂断网 | 有限恢复或明确结束，不增加另一个 Agent。 |
| 权限／播放失败 | 提供对应恢复操作，不无期限响等待音。 |
| 挂断／离开标签页 | 麦克风、本机摄像头与服务端会话得到清理。 |
| 配额／供应商容量用尽 | 显示有意义的失败状态，不声称连接成功。 |

自动测试覆盖状态辅助函数、数字人配置序列化等有限行为，不能证明表中的真实媒体体验。按 [README 本地运行与部署步骤](https://github.com/zicojiao/call-santa-claus/blob/main/README.zh-CN.md#2-本地运行)操作，记录自己账号、设备上真正测过的场景。本教程不宣称实测延迟、保证口型同步或真机覆盖范围。

改造新体验时，先修改角色提示词，再选择有权使用的音色和数字人，保留会话归属、媒体分离与清理边界。[获取完整源码](https://github.com/zicojiao/call-santa-claus)，为朋友或家人搭建自己的角色体验。

参考：[Agora 托管模式](https://docs.agora.io/en/ai/build/managed-mode?utm_source=call_santa_claus_template&utm_medium=referral&utm_campaign=agora_recipes&utm_content=recipe_guide) · [Spatius 接入](https://docs.spatius.ai/agora-convoai/client)。
