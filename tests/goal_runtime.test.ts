import { describe, test, expect, beforeEach } from 'bun:test'
import {
  parseGoalEvaluation,
  buildEvaluatorPrompt,
  checkGoalSafeguards,
  parseGoalArgs,
  getGoalState,
  resetGoalState,
  setGoalState,
  isGoalActive,
  isGoalRunning,
  isGoalQueued,
  getGoalStatusLabel,
  cancelGoal,
  runGoalLoop,
  generateContinuationPrompt,
} from '../src/commands/goal/goal.js'
import { resetLocalTaskManager, getLocalTaskManager } from '../src/services/localTaskManager/index.js'

describe('goal runtime integration', () => {
  beforeEach(() => {
    resetGoalState()
    resetLocalTaskManager()
  })

  test('parseGoalEvaluation parses valid JSON', () => {
    const raw = '{"complete": false, "reason": "Still working", "next_prompt": "Continue"}'
    const result = parseGoalEvaluation(raw)
    expect(result).not.toBeNull()
    expect(result!.complete).toBe(false)
    expect(result!.next_prompt).toBe('Continue')
  })

  test('parseGoalEvaluation handles complete=true', () => {
    const raw = '{"complete": true, "reason": "Done", "next_prompt": null}'
    const result = parseGoalEvaluation(raw)
    expect(result!.complete).toBe(true)
    expect(result!.next_prompt).toBeNull()
  })

  test('parseGoalEvaluation returns null for invalid JSON', () => {
    expect(parseGoalEvaluation('not json')).toBeNull()
    expect(parseGoalEvaluation('{broken}')).toBeNull()
  })

  test('parseGoalEvaluation extracts JSON from text', () => {
    const raw = 'Here is the result:\n{"complete": true, "reason": "Done", "next_prompt": null}\nThanks.'
    const result = parseGoalEvaluation(raw)
    expect(result!.complete).toBe(true)
  })

  test('buildEvaluatorPrompt includes condition and iteration', () => {
    const prompt = buildEvaluatorPrompt('All tests pass', 3)
    expect(prompt).toContain('All tests pass')
    expect(prompt).toContain('Iteration: 3')
  })

  test('generateContinuationPrompt includes condition', () => {
    const prompt = generateContinuationPrompt('Fix all lint errors')
    expect(prompt).toContain('Fix all lint errors')
  })

  test('default maxGoalIterations is 8', () => {
    const result = parseGoalArgs('test condition')
    expect(result.maxIterations).toBe(8)
  })

  test('checkGoalSafeguards blocks at max iterations', () => {
    setGoalState(prev => ({ ...prev, currentIteration: 8, maxIterations: 8 }))
    const state = getGoalState()
    expect(checkGoalSafeguards(state).ok).toBe(false)
  })

  test('checkGoalSafeguards blocks at max evaluator failures', () => {
    setGoalState(prev => ({
      ...prev,
      currentEvaluatorFailures: 2,
      maxEvaluatorFailures: 2,
    }))
    const state = getGoalState()
    expect(checkGoalSafeguards(state).ok).toBe(false)
  })

  test('cancelGoal stops active goal', () => {
    setGoalState(prev => ({ ...prev, active: true }))
    expect(isGoalActive()).toBe(true)
    cancelGoal()
    expect(isGoalActive()).toBe(false)
  })

  test('runGoalLoop stops when evaluator says complete', async () => {
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockQuery = async () => 'I ran the tests and they all pass.'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(1)
    expect(result.stoppedReason).toContain('Goal complete')
    expect(isGoalActive()).toBe(false)
  })

  test('runGoalLoop continues when evaluator says not complete', async () => {
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 3,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: null,
    }))

    let evalCount = 0
    const mockQuery = async () => 'Working on it...'
    const mockEval = async () => {
      evalCount++
      if (evalCount >= 2) {
        return '{"complete": true, "reason": "Done", "next_prompt": null}'
      }
      return '{"complete": false, "reason": "Still working", "next_prompt": "Run tests again"}'
    }

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(2)
    expect(result.stoppedReason).toContain('Goal complete')
  })

  test('runGoalLoop handles invalid evaluator JSON', async () => {
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 10,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 2,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockQuery = async () => 'Working on it...'
    const mockEval = async () => 'This is not valid JSON'

    const result = await runGoalLoop([], mockQuery, mockEval)
    // Should stop after maxEvaluatorFailures (2)
    expect(result.stoppedReason).toContain('evaluator failures')
    expect(isGoalActive()).toBe(false)
  })

  test('runGoalLoop stops at max iterations', async () => {
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Impossible goal',
      maxIterations: 2,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockQuery = async () => 'Working...'
    const mockEval = async () =>
      '{"complete": false, "reason": "Not done", "next_prompt": "Keep going"}'

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(2)
    expect(result.stoppedReason).toContain('Max iterations')
  })

  test('goal command creates task in TaskManager', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('All tests pass', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Goal set')
      expect(result.value).toContain('Task ID:')
    }
  })

  test('goal clear cancels active goal', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('Some goal', {} as any)
    const result = await mod.default.call('clear', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cancelled')
    }
  })

  test('newly created goal is queued not running', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('All tests pass', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('queued')
    }
    // State should be active but not running
    expect(isGoalActive()).toBe(true)
    expect(isGoalRunning()).toBe(false)
    expect(isGoalQueued()).toBe(true)
    expect(getGoalStatusLabel()).toBe('queued')
  })

  test('/goal run does not refuse a queued goal', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')
    // Create a goal (queued state)
    await mod.default.call('All tests pass', {} as any)
    // Attempt to run it — should NOT say "already active"
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      // Should not refuse with "already active" or "already running"
      expect(result.value).not.toContain('already active')
      expect(result.value).not.toContain('already running')
      // Should either start running or report no runtime context
      // (in test env there's no runtime context, so it reports that)
      expect(result.value).toMatch(/(Cannot run goal|Goal completed|Goal run failed)/)
    }
  })

  test('/goal run refuses an already running goal', async () => {
    resetGoalState()
    resetLocalTaskManager()
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: true,
      condition: 'test',
      taskId: 'fake-task-id',
      startTime: Date.now(),
    }))
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('already running')
    }
  })

  test('/goal run refuses a cancelled goal', async () => {
    resetGoalState()
    resetLocalTaskManager()
    setGoalState(prev => ({
      ...prev,
      active: false,
      isRunning: false,
      cancelled: true,
      condition: 'test',
      taskId: 'fake-task-id',
    }))
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cancelled')
    }
  })

  test('/goal status shows queued for newly created goal', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('All tests pass', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Goal: queued')
    }
  })

  test('/goal status shows cancelled after clear', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('Some goal', {} as any)
    await mod.default.call('clear', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Goal: cancelled')
    }
  })

  test('task status is queued after goal creation', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('All tests pass', {} as any)
    const state = getGoalState()
    expect(state.taskId).not.toBeNull()
    const task = getLocalTaskManager().getTask(state.taskId!)
    expect(task).not.toBeNull()
    expect(task!.status).toBe('queued')
  })

  test('runGoalLoop sets isRunning during execution', async () => {
    resetGoalState()
    resetLocalTaskManager()
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: false,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockQuery = async () => 'I ran the tests and they all pass.'
    let sawRunning = false
    const mockEval = async () => {
      sawRunning = isGoalRunning()
      return '{"complete": true, "reason": "All tests pass", "next_prompt": null}'
    }

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(1)
    expect(sawRunning).toBe(true)
    expect(isGoalRunning()).toBe(false)
  })

  test('runGoalLoop clears taskId after completion to prevent stale re-run', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const task = getLocalTaskManager().createTask({
      type: 'goal',
      title: 'test',
      prompt: 'Tests pass',
    })
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockQuery = async () => 'I ran the tests and they all pass.'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(1)
    expect(result.stoppedReason).toContain('Goal complete')

    // After completion, taskId should be cleared
    const state = getGoalState()
    expect(state.taskId).toBeNull()
    expect(state.active).toBe(false)
    expect(state.isRunning).toBe(false)

    // The task should still exist in the task manager (history preserved)
    const persistedTask = getLocalTaskManager().getTask(task.id)
    expect(persistedTask).not.toBeNull()
    expect(persistedTask!.status).toBe('completed')
  })

  test('/goal run after completion returns "No goal to run"', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')

    // Simulate a completed goal: set up state, run goal loop to completion,
    // then try /goal run again
    const task = getLocalTaskManager().createTask({
      type: 'goal',
      title: 'test',
      prompt: 'Tests pass',
    })
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockQuery = async () => 'I ran the tests and they all pass.'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'
    await runGoalLoop([], mockQuery, mockEval)

    // Now try /goal run — should refuse because goal is completed
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toBe('No goal to run. Use /goal <condition> to set one.')
    }
  })

  test('/goal status returns "No active goal" after completion', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')

    const task = getLocalTaskManager().createTask({
      type: 'goal',
      title: 'test',
      prompt: 'Tests pass',
    })
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockQuery = async () => 'I ran the tests and they all pass.'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'
    await runGoalLoop([], mockQuery, mockEval)

    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toBe('No active goal.')
    }
  })

  test('/goal run after cancellation returns "No goal to run"', async () => {
    resetGoalState()
    resetLocalTaskManager()
    const mod = await import('../src/commands/goal/goal.js')

    // Set a goal, then cancel it
    await mod.default.call('Some goal', {} as any)
    await mod.default.call('clear', {} as any)

    // Now try /goal run — should refuse because goal is cancelled and taskId is cleared
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toBe('No goal to run. Use /goal <condition> to set one.')
    }
  })

  test('/goal run with stale completed task in task manager is refused', async () => {
    resetGoalState()
    resetLocalTaskManager()

    // Create a completed task in the task manager
    const task = getLocalTaskManager().createTask({
      type: 'goal',
      title: 'stale',
      prompt: 'stale goal',
    })
    getLocalTaskManager().updateTask(task.id, t => ({ ...t, status: 'completed' }))

    // Simulate stale goal state: active=true but task is already completed
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: false,
      cancelled: false,
      condition: 'stale goal',
      taskId: task.id,
      startTime: Date.now(),
    }))

    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('run', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toBe('No goal to run. Use /goal <condition> to set one.')
    }

    // Goal state should be cleared
    const state = getGoalState()
    expect(state.taskId).toBeNull()
    expect(state.active).toBe(false)
  })

  test('/local-tasks history preserves completed goal tasks', async () => {
    resetGoalState()
    resetLocalTaskManager()

    const task = getLocalTaskManager().createTask({
      type: 'goal',
      title: 'history test',
      prompt: 'Tests pass',
    })
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 5,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: task.id,
    }))

    const mockQuery = async () => 'Done'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'
    await runGoalLoop([], mockQuery, mockEval)

    // Task should still be in the task manager
    const tasks = getLocalTaskManager().listTasks()
    expect(tasks.length).toBe(1)
    expect(tasks[0].status).toBe('completed')
    expect(tasks[0].id).toBe(task.id)
  })
})
