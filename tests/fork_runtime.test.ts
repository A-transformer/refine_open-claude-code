import { describe, test, expect, beforeEach } from 'bun:test'
import { resetLocalTaskManager, getLocalTaskManager } from '../src/services/localTaskManager/index.js'

describe('fork runtime integration', () => {
  beforeEach(() => {
    resetLocalTaskManager()
  })

  test('fork creates a task in TaskManager', async () => {
    const mod = await import('../src/commands/fork/fork.js')
    const result = await mod.default.call('Do something useful', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Fork task created')
    }

    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'fork' })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].prompt).toBe('Do something useful')
  })

  test('fork without args returns usage', async () => {
    const mod = await import('../src/commands/fork/fork.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
    }
  })

  test('fork task appears in /tasks', async () => {
    const mod = await import('../src/commands/fork/fork.js')
    await mod.default.call('Test directive', {} as any)

    const mgr = getLocalTaskManager()
    const display = mgr.formatTasksForDisplay()
    expect(display).toContain('fork')
    expect(display).toContain('Test directive')
  })
})
