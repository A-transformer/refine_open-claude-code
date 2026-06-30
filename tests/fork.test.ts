import { describe, test, expect, beforeEach } from 'bun:test'
import { resetLocalTaskManager } from '../src/services/localTaskManager/index.js'

describe('/fork command', () => {
  beforeEach(() => {
    resetLocalTaskManager()
  })

  test('fork command exists', async () => {
    const fork = (await import('../src/commands/fork/index.js')).default
    expect(fork.name).toBe('fork')
    expect(fork.description).toContain('subagent')
  })

  test('fork without args returns usage', async () => {
    const mod = await import('../src/commands/fork/fork.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
    }
  })

  test('fork creates a task and reports queued without runtime context', async () => {
    const mod = await import('../src/commands/fork/fork.js')
    const result = await mod.default.call('do something', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Fork task created')
      expect(result.value).toContain('queued')
    }
  })
})
