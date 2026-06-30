import { describe, test, expect } from 'bun:test'
import {
  estimateTokens,
  estimateUsageFromMessages,
  formatUsageEstimate,
} from '../src/utils/localUsage.js'

describe('estimateTokens', () => {
  test('estimates tokens from text', () => {
    expect(estimateTokens('hello world')).toBe(3) // 11 chars / 4
    expect(estimateTokens('')).toBe(0)
    expect(estimateTokens('a')).toBe(1)
  })

  test('handles empty string', () => {
    expect(estimateTokens('')).toBe(0)
  })
})

describe('estimateUsageFromMessages', () => {
  test('counts user and assistant tokens', () => {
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

  test('handles empty messages', () => {
    const usage = estimateUsageFromMessages([])
    expect(usage.inputTokens).toBe(0)
    expect(usage.outputTokens).toBe(0)
    expect(usage.turns).toBe(0)
  })

  test('handles object content', () => {
    const messages = [
      { role: 'user', content: [{ type: 'text', text: 'hello' }] },
    ]
    const usage = estimateUsageFromMessages(messages)
    expect(usage.totalTokens).toBeGreaterThan(0)
  })
})

describe('formatUsageEstimate', () => {
  test('formats usage for display', () => {
    const usage = {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
      turns: 3,
      estimatedContextWindow: 1500,
    }
    const formatted = formatUsageEstimate(usage)
    expect(formatted).toContain('1,000')
    expect(formatted).toContain('500')
    expect(formatted).toContain('1,500')
    expect(formatted).toContain('approximate')
  })
})
