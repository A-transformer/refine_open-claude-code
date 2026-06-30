import { describe, test, expect, beforeEach } from 'bun:test'
import { resetLocalTaskManager, getLocalTaskManager } from '../src/services/localTaskManager/index.js'
import { resetLoopState, setLoopState } from '../src/commands/loop/loop.js'
import { resetGoalState, setGoalState } from '../src/commands/goal/goal.js'

describe('status and tasks integration', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLoopState()
    resetGoalState()
  })

  test('/tasks shows loop task', async () => {
    const loopMod = await import('../src/commands/loop/loop.js')
    await loopMod.default.call('test loop prompt', {} as any)

    const mgr = getLocalTaskManager()
    const display = mgr.formatTasksForDisplay()
    expect(display).toContain('loop')
    expect(display).toContain('test loop prompt')
  })

  test('/tasks shows goal task', async () => {
    const goalMod = await import('../src/commands/goal/goal.js')
    await goalMod.default.call('All tests pass', {} as any)

    const mgr = getLocalTaskManager()
    const display = mgr.formatTasksForDisplay()
    expect(display).toContain('goal')
    expect(display).toContain('All tests pass')
  })

  test('/tasks shows fork task', async () => {
    const forkMod = await import('../src/commands/fork/fork.js')
    await forkMod.default.call('fork directive', {} as any)

    const mgr = getLocalTaskManager()
    const display = mgr.formatTasksForDisplay()
    expect(display).toContain('fork')
  })

  test('task manager status summary includes active tasks', () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Active loop', prompt: 'test' })
    mgr.createTask({ type: 'goal', title: 'Active goal', prompt: 'test' })

    const summary = mgr.getStatusSummary()
    expect(summary).toContain('Active tasks: 2')
    expect(summary).toContain('Active loop')
    expect(summary).toContain('Active goal')
  })

  test('local status shows active loop and goal', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test',
      currentIteration: 2,
      maxIterations: 5,
    }))
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      currentIteration: 1,
      maxIterations: 8,
    }))

    const { getLocalStatusInfo } = await import('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.activeLoop).toBe(true)
    expect(info.activeGoal).toBe(true)
    expect(info.loopSummary).toContain('iter 2/5')
    expect(info.goalSummary).toContain('iter 1/8')
  })

  test('local status shows no active tasks when empty', async () => {
    const { getLocalStatusInfo } = await import('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.activeLoop).toBe(false)
    expect(info.activeGoal).toBe(false)
    expect(info.activeTaskCount).toBe(0)
  })

  test('no token leakage in status output', async () => {
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-super-secret-token-12345'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'

    const { formatLocalStatus } = await import('../src/utils/localStatus.js')
    const status = formatLocalStatus([])

    expect(status).not.toContain('sk-super-secret-token-12345')
    expect(status).not.toContain('super-secret')
    expect(status).toContain('GLM-5.2')
    expect(status).toContain('127.0.0.1:8082')
    expect(status).toContain('REDACTED')
  })
})
