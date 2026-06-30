import { describe, test, expect } from 'bun:test'
import {
  estimateTokens,
  estimateUsageFromMessages,
  formatUsageEstimate,
} from '../src/utils/localUsage.js'
import { formatLocalStatus } from '../src/utils/localStatus.js'

describe('usage and status integration', () => {
  test('estimateTokens works', () => {
    expect(estimateTokens('hello world')).toBe(3)
    expect(estimateTokens('')).toBe(0)
  })

  test('estimateUsageFromMessages counts tokens', () => {
    const messages = [
      { role: 'user', content: 'Hello, how are you?' },
      { role: 'assistant', content: 'I am fine, thank you!' },
    ]
    const usage = estimateUsageFromMessages(messages)
    expect(usage.inputTokens).toBeGreaterThan(0)
    expect(usage.outputTokens).toBeGreaterThan(0)
    expect(usage.totalTokens).toBe(usage.inputTokens + usage.outputTokens)
    expect(usage.turns).toBe(1)
  })

  test('formatUsageEstimate includes approximate disclaimer', () => {
    const usage = {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
      turns: 3,
      estimatedContextWindow: 1500,
    }
    const formatted = formatUsageEstimate(usage)
    expect(formatted).toContain('approximate')
    expect(formatted).toContain('1,000')
    expect(formatted).toContain('500')
  })

  test('formatLocalStatus includes model and base URL', () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-secret'

    const status = formatLocalStatus([])
    expect(status).toContain('GLM-5.2')
    expect(status).toContain('127.0.0.1:8082')
    // Token should be redacted
    expect(status).not.toContain('sk-secret')
  })

  test('formatLocalStatus shows usage estimate with messages', () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const messages: any[] = [
      { type: 'user', content: 'Hello, how are you doing today?' },
      { type: 'assistant', content: 'I am doing well, thank you for asking!' },
    ]
    const status = formatLocalStatus(messages)
    expect(status).toContain('Input tokens')
    expect(status).toContain('Output tokens')
    expect(status).toContain('approximate')
  })

  test('formatLocalStatus does not show fake dollar billing', () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const status = formatLocalStatus([])
    expect(status).not.toContain('$')
    expect(status).not.toContain('USD')
    expect(status).not.toContain('billing')
  })
})
