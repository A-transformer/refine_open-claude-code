import { describe, test, expect } from 'bun:test'
import {
  parseInterval,
  parseLoopArgs,
  checkLoopSafeguards,
  getLoopState,
  resetLoopState,
  isLoopActive,
  cancelLoop,
  setLoopState,
  type LoopState,
} from '../src/commands/loop/loop.js'

describe('parseInterval', () => {
  test('parses seconds', () => {
    expect(parseInterval('30s')).toBe(30000)
    expect(parseInterval('5s')).toBe(5000)
  })

  test('parses minutes', () => {
    expect(parseInterval('5m')).toBe(300000)
    expect(parseInterval('1m')).toBe(60000)
  })

  test('parses hours', () => {
    expect(parseInterval('1h')).toBe(3600000)
  })

  test('parses plain number as seconds', () => {
    expect(parseInterval('30')).toBe(30000)
  })

  test('returns null for invalid input', () => {
    expect(parseInterval('abc')).toBeNull()
    expect(parseInterval('')).toBeNull()
  })
})

describe('parseLoopArgs', () => {
  test('parses interval and prompt', () => {
    const result = parseLoopArgs('30s Check build status')
    expect(result.intervalMs).toBe(30000)
    expect(result.prompt).toBe('Check build status')
  })

  test('parses prompt without interval (self-paced)', () => {
    const result = parseLoopArgs('Continue working on the task')
    expect(result.intervalMs).toBeNull()
    expect(result.prompt).toBe('Continue working on the task')
  })

  test('parses empty args', () => {
    const result = parseLoopArgs('')
    expect(result.intervalMs).toBeNull()
    expect(result.prompt).toBe('')
  })

  test('parses max-iterations flag', () => {
    const result = parseLoopArgs('5m Run tests --max-iterations 3')
    expect(result.intervalMs).toBe(300000)
    expect(result.maxIterations).toBe(3)
    expect(result.prompt).toBe('Run tests')
  })

  test('parses max-turns flag', () => {
    const result = parseLoopArgs('--max-turns 10 Do stuff')
    expect(result.maxTurns).toBe(10)
    expect(result.prompt).toBe('Do stuff')
  })
})

describe('checkLoopSafeguards', () => {
  test('allows when under limits', () => {
    const state: LoopState = {
      ...getLoopState(),
      currentIteration: 5,
      maxIterations: 10,
      currentTurns: 3,
      maxTurns: 50,
      startTime: Date.now(),
      maxRuntimeMs: 60000,
    }
    const result = checkLoopSafeguards(state)
    expect(result.ok).toBe(true)
  })

  test('blocks when max iterations reached', () => {
    const state: LoopState = {
      ...getLoopState(),
      currentIteration: 10,
      maxIterations: 10,
    }
    const result = checkLoopSafeguards(state)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Max iterations')
  })

  test('blocks when max turns reached', () => {
    const state: LoopState = {
      ...getLoopState(),
      currentTurns: 50,
      maxTurns: 50,
    }
    const result = checkLoopSafeguards(state)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Max turns')
  })

  test('blocks when max runtime exceeded', () => {
    const state: LoopState = {
      ...getLoopState(),
      startTime: Date.now() - 120000,
      maxRuntimeMs: 60000,
    }
    const result = checkLoopSafeguards(state)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Max runtime')
  })
})

describe('loop state management', () => {
  test('isLoopActive returns false by default', () => {
    resetLoopState()
    expect(isLoopActive()).toBe(false)
  })

  test('cancelLoop stops active loop', () => {
    setLoopState(prev => ({ ...prev, active: true }))
    expect(isLoopActive()).toBe(true)
    cancelLoop()
    expect(isLoopActive()).toBe(false)
  })

  test('resetLoopState clears state', () => {
    setLoopState(prev => ({ ...prev, active: true, currentIteration: 5 }))
    resetLoopState()
    expect(getLoopState().active).toBe(false)
    expect(getLoopState().currentIteration).toBe(0)
  })
})
