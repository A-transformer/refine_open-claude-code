import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
} from '../../services/localTaskManager/index.js'
import {
  runOneTurn,
  runEvaluator,
} from '../../services/runOneTurn.js'
import type { RuntimeContext } from '../../services/runtimeContext.js'
import type { Message } from '../../types/message.js'

// Goal state stored in session
export interface GoalState {
  active: boolean
  isRunning: boolean
  condition: string
  maxIterations: number
  maxTurns: number
  maxRuntimeMs: number
  maxTokens: number
  maxEvaluatorFailures: number
  currentIteration: number
  currentTurns: number
  currentTokens: number
  currentEvaluatorFailures: number
  startTime: number | null
  lastEvaluation: GoalEvaluation | null
  cancelled: boolean
  taskId: string | null
}

export interface GoalEvaluation {
  complete: boolean
  reason: string
  next_prompt: string | null
}

export const DEFAULT_GOAL_STATE: GoalState = {
  active: false,
  isRunning: false,
  condition: '',
  maxIterations: 8,
  maxTurns: 100,
  maxRuntimeMs: 45 * 60 * 1000, // 45 minutes
  maxTokens: 500000,
  maxEvaluatorFailures: 2,
  currentIteration: 0,
  currentTurns: 0,
  currentTokens: 0,
  currentEvaluatorFailures: 0,
  startTime: null,
  lastEvaluation: null,
  cancelled: false,
  taskId: null,
}

// Module-level state
let goalState: GoalState = { ...DEFAULT_GOAL_STATE }

export function getGoalState(): GoalState {
  return { ...goalState }
}

export function setGoalState(updater: (prev: GoalState) => GoalState): void {
  goalState = updater(goalState)
}

export function isGoalActive(): boolean {
  return goalState.active && !goalState.cancelled
}

export function isGoalRunning(): boolean {
  return goalState.isRunning
}

export function isGoalQueued(): boolean {
  return (
    goalState.active &&
    !goalState.cancelled &&
    !goalState.isRunning &&
    goalState.currentIteration === 0
  )
}

export function getGoalStatusLabel(): string {
  if (goalState.cancelled) return 'cancelled'
  if (!goalState.active) return 'none'
  if (goalState.isRunning) return 'running'
  if (goalState.currentIteration === 0) return 'queued'
  return 'completed'
}

export function cancelGoal(): void {
  if (goalState.taskId) {
    getLocalTaskManager().cancelTask(goalState.taskId)
  }
  // Clear taskId so /goal run cannot re-use the stale cancelled task
  goalState = { ...goalState, active: false, isRunning: false, cancelled: true, taskId: null }
}

export function resetGoalState(): void {
  goalState = { ...DEFAULT_GOAL_STATE }
}

// Parse evaluator response JSON
export function parseGoalEvaluation(raw: string): GoalEvaluation | null {
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    const parsed = JSON.parse(jsonMatch[0])
    if (typeof parsed.complete !== 'boolean') return null
    if (typeof parsed.reason !== 'string') return null
    if (parsed.next_prompt !== null && typeof parsed.next_prompt !== 'string') {
      return null
    }
    return {
      complete: parsed.complete,
      reason: parsed.reason,
      next_prompt: parsed.next_prompt ?? null,
    }
  } catch {
    return null
  }
}

// Build the evaluator prompt for the backend
export function buildEvaluatorPrompt(
  condition: string,
  iteration: number,
): string {
  return [
    'You are a goal evaluator. Evaluate whether the following goal condition has been met.',
    '',
    `Goal: ${condition}`,
    `Iteration: ${iteration}`,
    '',
    'Respond with ONLY a JSON object (no markdown, no code fences):',
    '{ "complete": boolean, "reason": string, "next_prompt": string | null }',
    '',
    '- complete: true if the goal is met, false otherwise',
    '- reason: brief explanation of your assessment',
    '- next_prompt: if complete=false, the prompt to continue work; null if complete=true',
  ].join('\n')
}

// Generate a conservative continuation prompt when evaluator returns null next_prompt
export function generateContinuationPrompt(condition: string): string {
  return `Continue working toward the goal: ${condition}. Assess what has been done so far and what remains, then take the next useful action.`
}

// Check safeguards
export function checkGoalSafeguards(state: GoalState): {
  ok: boolean
  reason: string
} {
  if (state.currentIteration >= state.maxIterations) {
    return {
      ok: false,
      reason: `Max iterations (${state.maxIterations}) reached`,
    }
  }
  if (state.currentTurns >= state.maxTurns) {
    return { ok: false, reason: `Max turns (${state.maxTurns}) reached` }
  }
  if (state.currentTokens >= state.maxTokens) {
    return {
      ok: false,
      reason: `Max tokens (${state.maxTokens}) exceeded`,
    }
  }
  if (state.currentEvaluatorFailures >= state.maxEvaluatorFailures) {
    return {
      ok: false,
      reason: `Max evaluator failures (${state.maxEvaluatorFailures}) reached`,
    }
  }
  if (state.startTime) {
    const elapsed = Date.now() - state.startTime
    if (elapsed >= state.maxRuntimeMs) {
      return {
        ok: false,
        reason: `Max runtime (${state.maxRuntimeMs / 1000}s) exceeded`,
      }
    }
  }
  return { ok: true, reason: '' }
}

// Parse goal command args
export interface GoalArgs {
  condition: string
  maxIterations: number
  maxTurns: number
  maxRuntimeMs: number
  maxTokens: number
}

export function parseGoalArgs(input: string): GoalArgs {
  const defaults: GoalArgs = {
    condition: '',
    maxIterations: 8,
    maxTurns: 100,
    maxRuntimeMs: 45 * 60 * 1000,
    maxTokens: 500000,
  }

  const trimmed = input.trim()
  if (!trimmed) return defaults

  const parts = trimmed.split(/\s+/)
  const remaining: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part === '--max-iterations' && parts[i + 1]) {
      defaults.maxIterations = parseInt(parts[i + 1], 10)
      i++
    } else if (part === '--max-turns' && parts[i + 1]) {
      defaults.maxTurns = parseInt(parts[i + 1], 10)
      i++
    } else if (part === '--max-tokens' && parts[i + 1]) {
      defaults.maxTokens = parseInt(parts[i + 1], 10)
      i++
    } else {
      remaining.push(part)
    }
  }

  defaults.condition = remaining.join(' ').trim()
  return defaults
}

/**
 * Run the goal loop to completion. This is the core runtime integration.
 * Each iteration:
 * 1. Runs one turn through the normal agent loop
 * 2. Evaluates goal completion via evaluator
 * 3. If not complete, continues with next_prompt
 *
 * Exported for testing with mock functions.
 */
export async function runGoalLoop(
  initialMessages: Message[] = [],
  mockQueryFn?: (prompt: string, messages: Message[]) => Promise<string>,
  mockEvaluatorFn?: (prompt: string, messages: Message[]) => Promise<string>,
  abortSignal?: AbortSignal,
  runtimeContext?: RuntimeContext | null,
): Promise<{ iterations: number; stoppedReason: string }> {
  let messages = [...initialMessages]
  let stoppedReason = 'completed'

  // Mark as running
  setGoalState(prev => ({ ...prev, isRunning: true }))

  while (isGoalActive() && goalState.isRunning) {
    // Check safeguards
    const guard = checkGoalSafeguards(goalState)
    if (!guard.ok) {
      stoppedReason = guard.reason
      break
    }

    if (abortSignal?.aborted) {
      stoppedReason = 'Cancelled by user'
      break
    }

    // Determine prompt for this iteration
    let prompt: string
    if (goalState.currentIteration === 0) {
      // First iteration: use the goal condition as the initial prompt
      prompt = `Work toward the following goal: ${goalState.condition}`
    } else if (goalState.lastEvaluation?.next_prompt) {
      // Use the next_prompt from the evaluator
      prompt = goalState.lastEvaluation.next_prompt
    } else {
      // Generate a conservative continuation
      prompt = generateContinuationPrompt(goalState.condition)
    }

    // Update task status
    if (goalState.taskId) {
      getLocalTaskManager().updateTask(goalState.taskId, t => ({
        ...t,
        status: 'running',
        iterationCount: goalState.currentIteration,
      }))
    }

    // Run one turn through the normal agent loop
    const result = await runOneTurn({
      prompt,
      messages,
      abortSignal,
      mockQueryFn,
      runtimeContext,
    })

    if (!result.success) {
      stoppedReason = `Error: ${result.error}`
      if (goalState.taskId) {
        getLocalTaskManager().updateTask(goalState.taskId, t => ({
          ...t,
          status: 'failed',
          lastError: result.error ?? 'Unknown error',
        }))
      }
      break
    }

    messages = result.updatedMessages

    // Update state
    setLoopState(prev => ({
      ...prev,
      currentIteration: prev.currentIteration + 1,
      currentTurns: prev.currentTurns + result.toolCalls + 1,
      currentTokens: prev.currentTokens + result.assistantText.length,
    }))

    // Evaluate goal completion
    const evaluatorPrompt = buildEvaluatorPrompt(
      goalState.condition,
      goalState.currentIteration,
    )

    const evalResult = await runEvaluator(
      evaluatorPrompt,
      messages,
      runtimeContext,
      abortSignal,
      mockEvaluatorFn ?? mockQueryFn,
    )

    const evaluation = parseGoalEvaluation(evalResult)

    if (evaluation) {
      setGoalState(prev => ({
        ...prev,
        lastEvaluation: evaluation,
        currentEvaluatorFailures: 0,
      }))

      if (evaluation.complete) {
        stoppedReason = `Goal complete: ${evaluation.reason}`
        break
      }
    } else {
      // Evaluator returned invalid JSON
      setGoalState(prev => ({
        ...prev,
        currentEvaluatorFailures: prev.currentEvaluatorFailures + 1,
      }))
      // Continue with generated continuation prompt on next iteration
    }
  }

  // Finalize: mark task as completed/failed in the task manager, then clear
  // active goal state so /goal run cannot re-use the stale task.
  // The task itself remains visible in /local-tasks history.
  const finalTaskId = goalState.taskId
  if (finalTaskId) {
    getLocalTaskManager().updateTask(finalTaskId, t => ({
      ...t,
      status: stoppedReason.startsWith('Error') || stoppedReason.includes('Max')
        ? 'failed'
        : 'completed',
      iterationCount: goalState.currentIteration,
      resultSummary: stoppedReason,
    }))
  }
  // Clear taskId so /goal run refuses instead of re-running a stale task
  setGoalState(prev => ({ ...prev, active: false, isRunning: false, taskId: null }))

  return { iterations: goalState.currentIteration, stoppedReason }
}

// Helper to update goal state without name collision with loop's setLoopState
function setLoopState(updater: (prev: GoalState) => GoalState): void {
  goalState = updater(goalState)
}

export const call: LocalCommandCall = async (args, _context) => {
  const trimmed = args.trim().toLowerCase()

  // Subcommands
  if (
    trimmed === 'clear' ||
    trimmed === 'stop' ||
    trimmed === 'off' ||
    trimmed === 'reset' ||
    trimmed === 'none' ||
    trimmed === 'cancel'
  ) {
    if (!goalState.active && !goalState.cancelled) {
      return { type: 'text', value: 'No active goal to cancel.' }
    }
    cancelGoal()
    return {
      type: 'text',
      value:
        'Goal cancelled. Iterations completed: ' +
        goalState.currentIteration,
    }
  }

  if (trimmed === 'status') {
    if (!goalState.active && !goalState.cancelled) {
      return { type: 'text', value: 'No active goal.' }
    }
    const state = getGoalState()
    const statusLabel = getGoalStatusLabel()
    const evalStr = state.lastEvaluation
      ? `  Last eval: ${state.lastEvaluation.complete ? 'complete' : 'incomplete'} - ${state.lastEvaluation.reason}`
      : '  Last eval: (none)'
    return {
      type: 'text',
      value: [
        `Goal: ${statusLabel}`,
        `  Condition: ${state.condition}`,
        `  Iteration: ${state.currentIteration}/${state.maxIterations}`,
        `  Turns: ${state.currentTurns}/${state.maxTurns}`,
        `  Tokens: ~${state.currentTokens}/${state.maxTokens}`,
        `  Eval failures: ${state.currentEvaluatorFailures}/${state.maxEvaluatorFailures}`,
        `  Evaluator model: ${process.env.CLAUDE_CODE_GOAL_EVALUATOR_MODEL ?? process.env.ANTHROPIC_MODEL ?? '(default)'}`,
        `  Task ID: ${state.taskId ?? '(none)'}`,
        evalStr,
      ].join('\n'),
    }
  }

  if (trimmed === 'run' || trimmed === 'resume') {
    // Guard: no goal condition at all
    if (!goalState.condition || !goalState.taskId) {
      return { type: 'text', value: 'No goal to run. Use /goal <condition> to set one.' }
    }
    // Guard: already running
    if (goalState.isRunning) {
      return { type: 'text', value: 'Goal is already running.' }
    }
    // Guard: cancelled
    if (goalState.cancelled) {
      return { type: 'text', value: 'Goal was cancelled. Use /goal <condition> to set a new one.' }
    }
    // Guard: goal is not in a runnable state (completed/failed/stale)
    if (!goalState.active) {
      return { type: 'text', value: 'No goal to run. Use /goal <condition> to set one.' }
    }

    // Check the task in the task manager for stale state
    const task = goalState.taskId
      ? getLocalTaskManager().getTask(goalState.taskId)
      : null
    if (task && (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled')) {
      // Stale task — clear goal state and refuse
      setGoalState(prev => ({ ...prev, active: false, isRunning: false, taskId: null }))
      return { type: 'text', value: 'No goal to run. Use /goal <condition> to set one.' }
    }

    // Start execution: mark active and running
    setGoalState(prev => ({
      ...prev,
      active: true,
      isRunning: false, // runGoalLoop will set this to true
      cancelled: false,
    }))

    // Update task status to running
    if (goalState.taskId) {
      getLocalTaskManager().updateTask(goalState.taskId, t => ({
        ...t,
        status: 'running',
      }))
    }

    try {
      const { getRuntimeContext } = await import('../../services/runtimeContext.js')
      const runtimeCtx = getRuntimeContext()
      if (!runtimeCtx) {
        // Reset isRunning since we can't actually run
        setGoalState(prev => ({ ...prev, isRunning: false }))
        if (goalState.taskId) {
          getLocalTaskManager().updateTask(goalState.taskId, t => ({
            ...t,
            status: 'queued',
          }))
        }
        return {
          type: 'text',
          value: [
            'Cannot run goal: no active runtime context.',
            'Run this from within the interactive REPL.',
            `Task ${goalState.taskId?.slice(0, 8)} remains queued.`,
          ].join('\n'),
        }
      }

      // Capture taskId before runGoalLoop clears it during finalization
      const runTaskId = goalState.taskId

      const result = await runGoalLoop(
        [],
        undefined,
        undefined,
        runtimeCtx.abortController?.signal,
        runtimeCtx,
      )

      return {
        type: 'text',
        value: [
          `Goal completed.`,
          `  Iterations: ${result.iterations}`,
          `  Stopped: ${result.stoppedReason}`,
          `  Task ID: ${runTaskId ?? '(none)'}`,
        ].join('\n'),
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err)
      const failTaskId = goalState.taskId
      setGoalState(prev => ({ ...prev, isRunning: false, active: false, taskId: null }))
      if (failTaskId) {
        getLocalTaskManager().updateTask(failTaskId, t => ({
          ...t,
          status: 'failed',
          lastError: errorMsg,
        }))
      }
      return { type: 'text', value: `Goal run failed: ${errorMsg}` }
    }
  }

  // Parse and start goal
  const parsed = parseGoalArgs(args.trim())
  if (!parsed.condition) {
    return {
      type: 'text',
      value:
        'No goal condition provided. Usage: /goal <condition>\n' +
        'Example: /goal All tests pass and lint is clean\n' +
        'Use /goal clear to cancel an active goal.',
    }
  }

  // Create task
  const task = getLocalTaskManager().createTask({
    type: 'goal',
    title: parsed.condition.slice(0, 80),
    prompt: parsed.condition,
    maxIterations: parsed.maxIterations,
    maxRuntimeMs: parsed.maxRuntimeMs,
  })

  setGoalState(prev => ({
    ...DEFAULT_GOAL_STATE,
    active: true,
    isRunning: false,
    condition: parsed.condition,
    maxIterations: parsed.maxIterations,
    maxTurns: parsed.maxTurns,
    maxRuntimeMs: parsed.maxRuntimeMs,
    maxTokens: parsed.maxTokens,
    startTime: Date.now(),
    taskId: task.id,
  }))

  return {
    type: 'text',
    value: [
      `Goal set: ${parsed.condition}`,
      `  Task ID: ${task.id}`,
      `  Max iterations: ${parsed.maxIterations}`,
      `  Max turns: ${parsed.maxTurns}`,
      `  Max tokens: ~${parsed.maxTokens}`,
      `  Max runtime: ${parsed.maxRuntimeMs / 1000}s`,
      `  Max evaluator failures: 2`,
      ``,
      `Status: queued (not yet running).`,
      `The goal loop will execute when the REPL processes the next turn.`,
      `After each turn, the goal condition will be evaluated.`,
      `Use /goal clear to cancel.`,
      `Use /goal status to check progress.`,
      `Use /goal run to start execution.`,
      `Use /local-tasks to view task status.`,
      `Use /local-tasks view ${task.id.slice(0, 8)} for task details.`,
    ].join('\n'),
  }
}

export default { call }
