/** Fixed operational signals. Payloads contain only a stage and its age in milliseconds. */
export const callStages = {
  call_first_audio: '首个语音已收到',
  call_first_video: '数字人首帧已显示',
  call_first_input: '首句用户语音已识别',
  call_first_exchange: '首次对话回复已收到',
  call_farewell_requested: '告别已请求',
  call_farewell_completed: '告别已播完',
  call_farewell_failed: '告别请求失败',
  call_reconnecting: '连接中断，正在恢复',
  call_recovered: '连接已恢复',
  call_audio_blocked: '浏览器播放受阻',
  call_reply_delayed: '回复延迟',
  call_video_unavailable: '数字人画面不可用',
  call_first_audio_timeout: '等待首个语音超时',
  call_setup_failed: '客户端接通失败',
  call_runtime_failed: '通话运行异常',
  call_manual_end: '用户点击挂断',
  call_limit_reached: '通话时间已到',
} as const;

export type CallMilestone = keyof typeof callStages;
export function isCallMilestone(name: string): name is CallMilestone {
  return Object.hasOwn(callStages, name);
}
