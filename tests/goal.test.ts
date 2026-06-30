import { describe, test, expect } from 'bun:test'
import {
  parseGoalEvaluation,
  buildEvaluatorPrompt,
  checkGoalSafeguards,
  parseGoalArgs,
  getGoalState,
  resetGoalState,
  isGoalActive,
  isGoalRunning,
  isGoalQueued,
  getGoalStatusLabel,
  cancelGoal,
  setGoalState,
  type GoalState,
} from '../src/commands/goal/goal.js'

describe('parseGoalEvaluation', () => {
  test('parses valid JSON response', () => {
    const raw = '{"complete": false, "reason": "Tests still failing", "next_prompt": "Fix the failing test"}'
    const result = parseGoalEvaluation(raw)
    expect(result).not.toBeNull()
    expect(result!.complete).toBe(false)
    expect(result!.reason).toBe('Tests still failing')
    expect(result!.next_prompt).toBe('Fix the failing test')
  })

  test('parses complete=true with null next_prompt', () => {
    const raw = '{"complete": true, "reason": "All tests pass", "next_prompt": null}'
    const result = parseGoalEvaluation(raw)
    expect(result).not.toBeNull()
    expect(result!.complete).toBe(true)
    expect(result!.next_prompt).toBeNull()
  })

  test('extracts JSON from surrounding text', () => {
    const raw = 'Here is my evaluation:\n{"complete": true, "reason": "Done", "next_prompt": null}\nThank you.'
    const result = parseGoalEvaluation(raw)
    expect(result).not.toBeNull()
    expect(result!.complete).toBe(true)
  })

  test('returns null for invalid JSON', () => {
    expect(parseGoalEvaluation('not json at all')).toBeNull()
    expect(parseGoalEvaluation('{broken json}')).toBeNull()
  })

  test('returns null for missing required fields', () => {
    expect(parseGoalEvaluation('{"reason": "no complete field"}')).toBeNull()
    expect(parseGoalEvaluation('{"complete": "not boolean", "reason": "x"}')).toBeNull()
  })
})

describe('buildEvaluatorPrompt', () => {
  test('includes condition and iteration', () => {
    const prompt = buildEvaluatorPrompt('All tests pass', 3)
    expect(prompt).toContain('All tests pass')
    expect(prompt).toContain('Iteration: 3')
    expect(prompt).toContain('JSON')
  })
})

describe('checkGoalSafeguards', () => {
  test('allows when under limits', () => {
    const state: GoalState = {
      ...getGoalState(),
      currentIteration: 5,
      maxIterations: 20,
      currentTurns: 10,
      maxTurns: 100,
      currentTokens: 1000,
      maxTokens: 500000,
      startTime: Date.now(),
      maxRuntimeMs: 3600000,
    }
    const result = checkGoalSafeguards(state)
    expect(result.ok).toBe(true)
  })

  test('blocks when max iterations reached', () => {
    const state: GoalState = {
      ...getGoalState(),
      currentIteration: 20,
      maxIterations: 20,
    }
    const result = checkGoalSafeguards(state)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Max iterations')
  })

  test('blocks when max tokens exceeded', () => {
    const state: GoalState = {
      ...getGoalState(),
      currentTokens: 500000,
      maxTokens: 500000,
    }
    const result = checkGoalSafeguards(state)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Max tokens')
  })
})

describe('parseGoalArgs', () => {
  test('parses condition', () => {
    const result = parseGoalArgs('All tests pass and lint is clean')
    expect(result.condition).toBe('All tests pass and lint is clean')
  })

  test('parses flags', () => {
    const result = parseGoalArgs('All tests pass --max-iterations 5 --max-tokens 100000')
    expect(result.condition).toBe('All tests pass')
    expect(result.maxIterations).toBe(5)
    expect(result.maxTokens).toBe(100000)
  })
})

describe('goal state management', () => {
  test('isGoalActive returns false by default', () => {
    resetGoalState()
    expect(isGoalActive()).toBe(false)
  })

  test('cancelGoal stops active goal', () => {
    setGoalState(prev => ({ ...prev, active: true }))
    expect(isGoalActive()).toBe(true)
    cancelGoal()
    expect(isGoalActive()).toBe(false)
  })

  test('queued goal is active but not running', () => {
    resetGoalState()
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: false,
      currentIteration: 0,
    }))
    expect(isGoalActive()).toBe(true)
    expect(isGoalRunning()).toBe(false)
    expect(isGoalQueued()).toBe(true)
    expect(getGoalStatusLabel()).toBe('queued')
  })

  test('running goal is active and running', () => {
    resetGoalState()
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: true,
      currentIteration: 1,
    }))
    expect(isGoalActive()).toBe(true)
    expect(isGoalRunning()).toBe(true)
    expect(isGoalQueued()).toBe(false)
    expect(getGoalStatusLabel()).toBe('running')
  })

  test('completed goal shows completed status', () => {
    resetGoalState()
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: false,
      currentIteration: 3,
    }))
    expect(getGoalStatusLabel()).toBe('completed')
  })

  test('cancelled goal shows cancelled status', () => {
    resetGoalState()
    setGoalState(prev => ({
      ...prev,
      active: false,
      isRunning: false,
      cancelled: true,
    }))
    expect(getGoalStatusLabel()).toBe('cancelled')
  })

  test('default state shows none status', () => {
    resetGoalState()
    expect(getGoalStatusLabel()).toBe('none')
  })
})
