export type TeachingAiStatus = 'checking' | 'configured' | 'ready' | 'offline' | 'error' | 'unconfigured'

export type TeachingAiMeta = {
  status: TeachingAiStatus
  modelName?: string
}

export function friendlyTeachingModel(provider: string, model: string) {
  if (provider !== 'deepseek') return '兼容教学模型'
  if (/flash/i.test(model)) return 'DeepSeek Flash'
  if (/(?:^|[^a-z])pro(?:$|[^a-z])/i.test(model)) return 'DeepSeek Pro'
  if (/reasoner/i.test(model)) return 'DeepSeek Reasoner'
  if (/chat/i.test(model)) return 'DeepSeek Chat'
  return 'DeepSeek 教学模型'
}

export function teachingStatusLabel(status: TeachingAiStatus) {
  return {
    checking: '连接中',
    configured: '已配置',
    ready: '可用',
    offline: '本地离线',
    error: '暂不可用',
    unconfigured: '未配置',
  }[status]
}
