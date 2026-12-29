import { describe, expect, it } from 'vitest'
import { friendlyTeachingModel, teachingStatusLabel } from './assistantStatus'

describe('teaching assistant status labels', () => {
  it('uses the configured model id for friendly Flash and Pro names', () => {
    expect(friendlyTeachingModel('deepseek', 'deepseek-chat-flash')).toBe('DeepSeek Flash')
    expect(friendlyTeachingModel('deepseek', 'deepseek-pro')).toBe('DeepSeek Pro')
  })

  it('keeps configured, ready, unavailable, and offline states distinct', () => {
    expect(teachingStatusLabel('configured')).toBe('已配置')
    expect(teachingStatusLabel('ready')).toBe('可用')
    expect(teachingStatusLabel('error')).toBe('暂不可用')
    expect(teachingStatusLabel('offline')).toBe('本地离线')
    expect(teachingStatusLabel('unconfigured')).toBe('未配置')
  })
})
