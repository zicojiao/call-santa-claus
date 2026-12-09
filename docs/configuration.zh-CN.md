# 示例配置与公开范围

[English](configuration.md) · **简体中文**

此仓库提供可复用的 Agora Conversational AI／Spatius 接入、界面、会话清理和基本安全边界。默认提示词是最小教学示例，不包含产品生产调优的对话脚本、音色选择或模型参数。

配置来自未追踪的 `.dev.vars`，部署时使用 Cloudflare secrets；不要把自己的提示词或凭证提交到 Git。只设置代码实际读取的变量。

| 变量 | 含义 |
|---|---|
| `SANTA_SYSTEM_PROMPT`, `MRS_SYSTEM_PROMPT`, `COMET_SYSTEM_PROMPT` | 可选的服务端角色指令；留空使用最小示例。 |
| `SANTA_GREETING`, `MRS_GREETING`, `COMET_GREETING` | 可选开场白，与用户输入数据分开配置。 |
| `SANTA_VOICE_ID`, `MRS_VOICE_ID`, `COMET_VOICE_ID` | 要通话的每个角色都需配置，使用自己服务商账号有权限的音色。 |
| `TTS_PROVIDER`, `TTS_MODEL` | 默认 ElevenLabs，也可显式选择托管 MiniMax；模型留空使用示例预设。 |
| `STT_MODEL` | 托管 `nova-2` 或 `nova-3`；示例默认 `nova-3`。 |
| `LLM_MODEL` | 托管 `gpt-4o-mini`、`gpt-4.1-mini`、`gpt-5-nano` 或 `gpt-5-mini`；示例默认 `gpt-4o-mini`，可用性取决于项目。 |
| `LLM_MAX_TOKENS`, `LLM_TEMPERATURE`, `AGENT_MAX_HISTORY` | 可选生成／历史设置；留空沿用 SDK／服务商默认值，模型支持可能不同。 |
| `VAD_END_SILENCE_MS`, `VAD_INTERRUPT_MS` | 可选句末静音／打断等待毫秒数，不提供生产调优值。 |
| `SANTA_VIDEO_ENABLED`, `SPATIUS_APP_ID`, `SPATIUS_AVATAR_ID`, `SPATIUS_API_KEY` | 设为 `true` 并配置自己的 Spatius 项目与数字人。仅在服务端保存 API Key。 |

示例预算集中在 [demo-policy.json](../src/lib/demo-policy.json)：初始余额、每浏览器／共享网络每日次数、语音／视频时长。它们是可修改的示例策略；配额、鉴权、单活跃通话和清理机制继续生效。修改初始余额后同步检查页面和 FAQ 文案。支付不受支持，也没有预设销售价格。

Agora 区域的示例配置在 `src/server/agora.ts` 中。模型白名单来自锁定 SDK 的托管预设，不保证所有账号已开通。24kHz 音频、媒体 UID 分离、有限 token 和网络超时属于接口／资源管理逻辑，应按实际接入要求保留并测试。

自动化测试只验证配置解析、SDK 序列化和状态逻辑。修改角色或参数后，应独立测试真实声音、打断、告别和资源清理；不要宣称示例与线上产品效果相同。

## 隐私与公开范围

示例不包含统计脚本、页面浏览上报、产品事件采集或报表数据库。Agora Recipes 链接保留固定导流参数，不配套本地点击采集器。通话接通检测、心跳、用量结算和不含敏感内容的错误分类继续保留，因为它们负责真实会话的运行与安全清理。

部署者应复核精简后的Privacy与Terms模板。供应商credits、产品剩余分钟和每日通话次数是独立限制；准备页使用真实服务端额度，帮助文字不承诺固定生产通话长度。

## 已有部署升级

当前 Wrangler 配置面向新部署，只创建 `Family`。旧版本还部署过 `ProductMetrics`；已有部署应先核对迁移历史与存量数据，不能直接用这份新安装模板覆盖旧迁移记录。本次不包含删除数据库的迁移或自动清理数据。应显式决定保留或停用旧命名空间，或者使用新的 Worker 名称部署此示例。
