import { describe, test, expect, beforeEach } from 'bun:test'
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
  type LoopState,
} from '../src/commands/loop/loop.js'
import { resetLocalTaskManager, getLocalTaskManager } from '../src/services/localTaskManager/index.js'

describe('loop runtime integration', () => {
  beforeEach(() => {
    resetLoopState()
    resetLocalTaskManager()
  })

  test('parseInterval parses seconds, minutes, hours', () => {
    expect(parseInterval('30s')).toBe(30000)
    expect(parseInterval('5m')).toBe(300000)
    expect(parseInterval('1h')).toBe(3600000)
    expect(parseInterval('30')).toBe(30000)
    expect(parseInterval('abc')).toBeNull()
  })

  test('parseLoopArgs parses interval and prompt', () => {
    const result = parseLoopArgs('30s Check build status')
    expect(result.intervalMs).toBe(30000)
    expect(result.prompt).toBe('Check build status')
  })

  test('parseLoopArgs self-paced mode (no interval)', () => {
    const result = parseLoopArgs('Continue working')
    expect(result.intervalMs).toBeNull()
    expect(result.prompt).toBe('Continue working')
  })

  test('default maxIterations is 5', () => {
    const result = parseLoopArgs('')
    expect(result.maxIterations).toBe(5)
  })

  test('checkLoopSafeguards blocks at max iterations', () => {
    const state: LoopState = {
      ...getLoopState(),
      currentIteration: 5,
      maxIterations: 5,
    }
    expect(checkLoopSafeguards(state).ok).toBe(false)
  })

  test('checkLoopSafeguards blocks at max consecutive no-ops', () => {
    const state: LoopState = {
      ...getLoopState(),
      consecutiveNoOp: 2,
      maxConsecutiveNoOp: 2,
    }
    expect(checkLoopSafeguards(state).ok).toBe(false)
  })

  test('cancelLoop stops active loop', () => {
    setLoopState(prev => ({ ...prev, active: true, taskId: null }))
    expect(isLoopActive()).toBe(true)
    cancelLoop()
    expect(isLoopActive()).toBe(false)
  })

  test('runLoop stops at maxIterations', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 2,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockFn = async (_prompt: string, _messages: any[]) => {
      return 'Working on it...'
    }

    const result = await runLoop([], mockFn)
    expect(result.iterations).toBe(2)
    expect(result.stoppedReason).toContain('Max iterations')
  })

  test('runLoop stops when model says no action needed', async () => {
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

    let callCount = 0
    const mockFn = async (_prompt: string, _messages: any[]) => {
      callCount++
      if (callCount >= 2) {
        return 'No action is needed at this time.'
      }
      return 'Working on something...'
    }

    const result = await runLoop([], mockFn)
    // Should stop after 2 consecutive no-ops (2nd and 3rd calls)
    expect(result.iterations).toBeLessThanOrEqual(4)
    expect(result.stoppedReason).toContain('no-op')
  })

  test('runLoop creates and updates task', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockFn = async (_prompt: string, _messages: any[]) => 'Done'

    await runLoop([], mockFn)

    // After runLoop, state should be inactive
    expect(isLoopActive()).toBe(false)
  })

  test('runLoop handles errors gracefully', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockFn = async () => {
      throw new Error('API error')
    }

    const result = await runLoop([], mockFn)
    // v0.2: consecutive failures are tracked — stops after 3 failures
    expect(result.stoppedReason).toContain('failures')
    expect(isLoopActive()).toBe(false)
  })

  test('loop command creates task in TaskManager', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Loop started')
      expect(result.value).toContain('Task ID:')
    }

    // Verify task was created
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    expect(tasks).toHaveLength(1)
  })

  test('loop stop cancels active loop', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    // Start a loop
    await mod.default.call('test prompt', {} as any)
    // Stop it
    const result = await mod.default.call('stop', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cancelled')
    }
  })

  test('loop status shows active loop info', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Loop: active')
    }
  })
})
