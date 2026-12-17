# 用 Agora Conversational AI 和 Spatius 做圣诞礼物通话

[English](RECIPE.md) · **简体中文**

按[本地运行说明](../../README.zh-CN.md)启动应用。家长填写礼物表单，生成链接后用另一个浏览器窗口体验收礼流程。

[礼物表单](../../src/components/GiftForm.tsx)提交给 [Worker](../../src/server/api.ts)。默认通过签名 Cookie 关联发送方浏览器。配置登录服务时，由 [Better Auth](../../src/server/auth.ts) 处理账号。D1 保存礼物内容、到期时间和通话状态。[礼物短链](../../src/server/gift-links.ts)可由收礼人直接打开。

点击接听后，Worker 验证礼物并预留剩余通话时长。[Family](../../src/server/family.ts) 管理会话状态，[Agora 集成](../../src/server/agora.ts)启动 Conversational AI Agent，并签发频道范围内的 RTC／RTM token。Spatius 发布数字人动作和合成语音，浏览器通过 [AvatarKit](../../src/lib/spatius-video.ts)渲染画面。

挂断后，服务端停止 Agent 并结算时长。收礼人可以再次打开祝福页，重听可用的祝福录音或分享公开祝福。部署前验证访客接听、首帧、首音、挂断和重开礼物链接，再确认麦克风拒绝时的交互。

[Agora 托管模式](https://docs.agora.io/en/ai/build/managed-mode) · [Spatius 集成](https://docs.spatius.ai/agora-convoai/client)
