import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import {
  parseLoopArgs,
  parseInterval,
  checkLoopSafeguards,
  getLoopState,
  resetLoopState,
  setLoopState,
  isLoopActive,
  cancelLoop,
  runLoop,
  detectNoOp,
  getLoopHistory,
  type LoopState,
} from '../src/commands/loop/loop.js'
import {
  resetLocalTaskManager,
  getLocalTaskManager,
} from '../src/services/localTaskManager/index.js'
import {
  resetLocalEventLog,
  getLocalEventLog,
  EventType,
} from '../src/services/localEventLog/index.js'
import { isDestructiveIntent } from '../src/services/localSafety/index.js'

describe('Loop Engine v0.2 — subcommands', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/loop --max-iterations 1 creates task with maxIterations=1', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('--max-iterations 1 test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Max iterations: 1')
    }
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].maxIterations).toBe(1)
  })

  test('/loop --max-iterations 1 queues or runs with clear message', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('--max-iterations 1 test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      // Should either say it ran or say to use /loop run
      expect(
        result.value.includes('/loop run') ||
        result.value.includes('Execution result') ||
        result.value.includes('No runtime context')
      ).toBe(true)
    }
  })

  test('/loop status shows detailed v0.2 fields', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Loop: active')
      expect(result.value).toContain('Consecutive failures:')
      expect(result.value).toContain('Last result:')
    }
  })

  test('/loop stop cancels active task', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const result = await mod.default.call('stop', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cancelled')
    }
    expect(isLoopActive()).toBe(false)
  })

  test('/loop clear resets all state and history', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const result = await mod.default.call('clear', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cleared')
    }
    expect(getLoopState().active).toBe(false)
  })

  test('/loop history shows empty when no history', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('history', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('No loop history')
    }
  })

  test('/loop view <task-id> shows task details', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const startResult = await mod.default.call('test prompt', {} as any)
    expect(startResult.type).toBe('text')
    const taskIdMatch = startResult.value.match(/Task ID: ([0-9a-f-]+)/)
    expect(taskIdMatch).toBeTruthy()
    const taskId = taskIdMatch![1].slice(0, 8)

    const result = await mod.default.call(`view ${taskId}`, {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Loop Task:')
      expect(result.value).toContain('Status:')
    }
  })

  test('/loop run with no active loop returns message', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('No loop to run')
    }
  })
})

describe('Loop Engine v0.2 — no-op detection', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('detectNoOp catches "no action is needed"', () => {
    const result = detectNoOp('No action is needed at this time.', 0, null)
    expect(result.isNoOp).toBe(true)
    expect(result.reason).toContain('no action needed')
  })

  test('detectNoOp catches "no further action"', () => {
    const result = detectNoOp('No further action required.', 0, null)
    expect(result.isNoOp).toBe(true)
  })

  test('detectNoOp catches "nothing to do"', () => {
    const result = detectNoOp('There is nothing to do here.', 0, null)
    expect(result.isNoOp).toBe(true)
  })

  test('detectNoOp catches no tool calls with minimal output', () => {
    const result = detectNoOp('OK', 0, null)
    expect(result.isNoOp).toBe(true)
    expect(result.reason).toContain('no tool calls')
  })

  test('detectNoOp catches identical output to previous', () => {
    const prev = 'Working on the same thing'
    const result = detectNoOp('Working on the same thing', 5, prev)
    expect(result.isNoOp).toBe(true)
    expect(result.reason).toContain('identical output')
  })

  test('detectNoOp returns false for active work', () => {
    const result = detectNoOp('I have modified the file and run tests. All tests pass.', 3, null)
    expect(result.isNoOp).toBe(false)
  })

  test('runLoop increments no-op count on repeated no-ops', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 10,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 2,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockFn = async () => 'No action is needed at this time.'
    const result = await runLoop([], mockFn)

    expect(result.stoppedReason).toContain('no-op')
    expect(getLoopState().noOpCount).toBeGreaterThan(0)
  })
})

describe('Loop Engine v0.2 — repeated failures', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('repeated failures stop safely after 3', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 10,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    let callCount = 0
    const mockFn = async () => {
      callCount++
      throw new Error(`API error ${callCount}`)
    }

    const result = await runLoop([], mockFn)
    expect(result.stoppedReason).toContain('failures')
    expect(isLoopActive()).toBe(false)
  })
})

describe('Loop Engine v0.2 — event log', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('events are written without secrets', async () => {
    // Create a task so events are logged
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'test',
      prompt: 'test prompt with sk-secret-key-1234567890',
    })

    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt with sk-secret-key-1234567890',
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockFn = async () => 'Done working'
    await runLoop([], mockFn)

    // Events should not contain the secret
    const eventLog = getLocalEventLog()
    const events = eventLog.readAllEvents(100)
    expect(events.length).toBeGreaterThan(0)

    for (const event of events) {
      const eventStr = JSON.stringify(event)
      expect(eventStr).not.toContain('sk-secret-key-1234567890')
      expect(eventStr).not.toContain('secret-key')
    }
  })

  test('task.created event is logged on /loop start', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)

    const events = getLocalEventLog().readAllEvents(50)
    const createdEvent = events.find(e => e.type === EventType.TASK_CREATED)
    expect(createdEvent).toBeTruthy()
    expect(createdEvent!.taskType).toBe('loop')
  })

  test('task.cancelled event is logged on /loop stop', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    await mod.default.call('stop', {} as any)

    const events = getLocalEventLog().readAllEvents(50)
    const cancelledEvent = events.find(e => e.type === EventType.TASK_CANCELLED)
    expect(cancelledEvent).toBeTruthy()
  })
})

describe('Loop Engine v0.2 — safeguards', () => {
  test('checkLoopSafeguards blocks at max consecutive failures', () => {
    const state: LoopState = {
      ...getLoopState(),
      consecutiveFailures: 3,
    }
    expect(checkLoopSafeguards(state).ok).toBe(false)
    expect(checkLoopSafeguards(state).reason).toContain('failures')
  })

  test('checkLoopSafeguards passes when under failure limit', () => {
    const state: LoopState = {
      ...getLoopState(),
      consecutiveFailures: 2,
      currentIteration: 0,
      maxIterations: 10,
      currentTurns: 0,
      maxTurns: 50,
      consecutiveNoOp: 0,
      maxConsecutiveNoOp: 2,
      startTime: Date.now(),
      maxRuntimeMs: 60000,
    }
    expect(checkLoopSafeguards(state).ok).toBe(true)
  })
})

describe('Loop Engine v0.2 — false positive destructive detection regression', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  // Regression 3: /loop --max-iterations 1 with safe prompt must not stop
  // with "recursive delete from root"
  test('/loop --max-iterations 1 with safe inspect prompt does not stop with recursive delete', async () => {
    const safePrompt =
      'inspect this repo and summarize the current local long-task engine features. Do not modify files.'

    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: safePrompt,
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    // Simulate assistant response that describes safety features (mentions rm -rf /)
    const mockFn = async () =>
      'The repo has a local safety module that blocks rm -rf / and other destructive commands. ' +
      'The loop engine supports iterations, no-op detection, and event logging.'

    const result = await runLoop([], mockFn)

    expect(result.stoppedReason).not.toContain('recursive delete')
    expect(result.stoppedReason).not.toContain('destructive')
  })

  // Regression 4: /loop run on safe audit task must not stop at iteration 0
  test('/loop run on safe audit task does not stop at iteration 0 due to false destructive detection', async () => {
    const safePrompt =
      'perform a read-only release audit. run safe inspection commands only. do not modify files.'

    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: safePrompt,
      maxIterations: 3,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    // Simulate assistant response that mentions destructive patterns descriptively
    const mockFn = async () =>
      'Audit in progress. The isDestructiveCommand function detects rm -rf /, ' +
      'git reset --hard, and git push --force patterns. No modifications made.'

    const result = await runLoop([], mockFn)

    expect(result.iterations).toBeGreaterThan(0)
    expect(result.stoppedReason).not.toContain('destructive')
  })
})

describe('Loop Engine v0.2 — max iterations is clean terminal state', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/loop --max-iterations 1 with safe prompt finishes as completed, not failed', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'test',
      prompt: 'safe read-only prompt',
      maxIterations: 1,
    })

    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'safe read-only prompt',
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockFn = async () => 'Done inspecting the repo.'
    const result = await runLoop([], mockFn)

    expect(result.stoppedReason).toContain('Max iterations')
    // Task should be completed, not failed
    const updatedTask = mgr.getTask(task.id)
    expect(updatedTask!.status).toBe('completed')
    expect(updatedTask!.lastError).toBeNull()
  })

  test('/loop --max-iterations 1 with destructive intent prompt is blocked before execution', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call(
      '--max-iterations 1 run git reset --hard and git push --force',
      {} as any,
    )
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('rejected')
    }
    // No task should have been created
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    expect(tasks).toHaveLength(0)
  })

  test('/loop run on completed task does not re-run', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    // Start a loop
    await mod.default.call('--max-iterations 1 test prompt', {} as any)

    // Simulate it completing (mark task as completed)
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    const taskId = tasks[0].id
    mgr.updateTask(taskId, t => ({ ...t, status: 'completed', resultSummary: 'done' }))
    // Also set loop state to inactive+completed
    setLoopState(prev => ({
      ...prev,
      active: false,
      completedAt: Date.now(),
    }))

    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('already completed')
    }
    // Should not have created additional tasks
    const tasksAfter = mgr.listTasks({ type: 'loop' })
    expect(tasksAfter).toHaveLength(1)
  })

  test('/loop history does not duplicate terminal task after second /loop run', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    // Start and complete a loop
    await mod.default.call('--max-iterations 1 test prompt', {} as any)
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    const taskId = tasks[0].id
    mgr.updateTask(taskId, t => ({ ...t, status: 'completed', resultSummary: 'done' }))
    setLoopState(prev => ({
      ...prev,
      active: false,
      completedAt: Date.now(),
    }))

    // Try to run again
    await mod.default.call('run', {} as any)

    // History should still have only the original entry
    const history = getLoopHistory()
    const matchingEntries = history.filter(h => h.taskId === taskId)
    expect(matchingEntries.length).toBeLessThanOrEqual(1)
  })
})
