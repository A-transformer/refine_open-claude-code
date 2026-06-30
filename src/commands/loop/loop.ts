import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
} from '../../services/localTaskManager/index.js'
import { runOneTurn, DEFAULT_LOOP_PROMPT } from '../../services/runOneTurn.js'
import type { RuntimeContext } from '../../services/runtimeContext.js'
import type { Message } from '../../types/message.js'
import {
  getLocalEventLog,
  EventType,
} from '../../services/localEventLog/index.js'
import {
  checkGitDirty,
  isDestructiveCommand,
  isDestructiveIntent,
} from '../../services/localSafety/index.js'

// Loop state stored in session
export interface LoopState {
  active: boolean
  prompt: string
  intervalMs: number | null // null = self-paced
  maxIterations: number
  maxTurns: number
  maxRuntimeMs: number
  maxConsecutiveNoOp: number
  currentIteration: number
  currentTurns: number
  consecutiveNoOp: number
  consecutiveFailures: number
  startTime: number | null
  lastRunTime: number | null
  completedAt: number | null
  cancelled: boolean
  taskId: string | null
  lastResultSummary: string | null
  lastNoOpReason: string | null
  noOpCount: number
  // Injected for testing — in production, undefined (uses real query loop)
  mockQueryFn?: (prompt: string, messages: Message[]) => Promise<string>
}

export const DEFAULT_LOOP_STATE: LoopState = {
  active: false,
  prompt: '',
  intervalMs: null,
  maxIterations: 5,
  maxTurns: 50,
  maxRuntimeMs: 30 * 60 * 1000, // 30 minutes
  maxConsecutiveNoOp: 2,
  currentIteration: 0,
  currentTurns: 0,
  consecutiveNoOp: 0,
  consecutiveFailures: 0,
  startTime: null,
  lastRunTime: null,
  completedAt: null,
  cancelled: false,
  taskId: null,
  lastResultSummary: null,
  lastNoOpReason: null,
  noOpCount: 0,
}

// Module-level state
let loopState: LoopState = { ...DEFAULT_LOOP_STATE }

// History of completed loop runs
interface LoopHistoryEntry {
  taskId: string
  prompt: string
  iterations: number
  stoppedReason: string
  startTime: number
  completedAt: number
}

let loopHistory: LoopHistoryEntry[] = []

export function getLoopState(): LoopState {
  return { ...loopState }
}

export function setLoopState(updater: (prev: LoopState) => LoopState): void {
  loopState = updater(loopState)
}

export function isLoopActive(): boolean {
  return loopState.active && !loopState.cancelled
}

export function cancelLoop(): void {
  if (loopState.taskId) {
    getLocalTaskManager().cancelTask(loopState.taskId)
    getLocalEventLog().append({
      type: EventType.TASK_CANCELLED,
      taskId: loopState.taskId,
      taskType: 'loop',
      iteration: loopState.currentIteration,
    })
  }
  loopState = { ...loopState, active: false, cancelled: true, completedAt: Date.now() }
}

export function resetLoopState(): void {
  loopState = { ...DEFAULT_LOOP_STATE }
}

export function getLoopHistory(): LoopHistoryEntry[] {
  return [...loopHistory]
}

// Parse interval string: "30s", "5m", "1h", or plain number (seconds)
export function parseInterval(input: string): number | null {
  const match = input.match(/^(\d+)([smh]?)$/)
  if (!match) return null
  const value = parseInt(match[1], 10)
  const unit = match[2] || 's'
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
  }
  return value * multipliers[unit]
}

// Parse /loop arguments
export interface LoopArgs {
  intervalMs: number | null
  prompt: string
  maxIterations: number
  maxTurns: number
  maxRuntimeMs: number
}

export function parseLoopArgs(input: string): LoopArgs {
  const defaults: LoopArgs = {
    intervalMs: null,
    prompt: '',
    maxIterations: 5,
    maxTurns: 50,
    maxRuntimeMs: 30 * 60 * 1000,
  }

  const trimmed = input.trim()
  if (!trimmed) return defaults

  const parts = trimmed.split(/\s+/)
  const firstPart = parts[0]

  const intervalMs = parseInterval(firstPart)
  if (intervalMs !== null) {
    parts.shift()
    defaults.intervalMs = intervalMs
  }

  const remaining: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part === '--max-iterations' && parts[i + 1]) {
      defaults.maxIterations = parseInt(parts[i + 1], 10)
      i++
    } else if (part === '--max-turns' && parts[i + 1]) {
      defaults.maxTurns = parseInt(parts[i + 1], 10)
      i++
    } else if (part === '--max-runtime' && parts[i + 1]) {
      const rt = parseInterval(parts[i + 1])
      if (rt) defaults.maxRuntimeMs = rt
      i++
    } else {
      remaining.push(part)
    }
  }

  defaults.prompt = remaining.join(' ').trim()
  return defaults
}

// Check safeguards
export function checkLoopSafeguards(state: LoopState): {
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
  if (state.consecutiveNoOp >= state.maxConsecutiveNoOp) {
    return {
      ok: false,
      reason: `Max consecutive no-ops (${state.maxConsecutiveNoOp}) reached`,
    }
  }
  if (state.consecutiveFailures >= 3) {
    return {
      ok: false,
      reason: `Max consecutive failures (3) reached`,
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

/**
 * Detect if a loop iteration was a no-op.
 * Deterministic checks:
 * - Output contains "no action is needed" / "no further action" / "nothing to do"
 * - No tool calls were made (toolCalls === 0 and output is short)
 * - Output is identical to previous iteration's summary
 */
export function detectNoOp(
  assistantText: string,
  toolCalls: number,
  previousSummary: string | null,
): { isNoOp: boolean; reason: string } {
  const text = assistantText.toLowerCase()

  // Check for explicit "no action" phrases
  if (
    text.includes('no action is needed') ||
    text.includes('no further action') ||
    text.includes('nothing to do')
  ) {
    return { isNoOp: true, reason: 'model reported no action needed' }
  }

  // Check for no tool calls and very short output
  if (toolCalls === 0 && assistantText.trim().length < 50) {
    return { isNoOp: true, reason: 'no tool calls and minimal output' }
  }

  // Check for repeated identical summary
  if (previousSummary && assistantText.trim() === previousSummary.trim()) {
    return { isNoOp: true, reason: 'identical output to previous iteration' }
  }

  return { isNoOp: false, reason: '' }
}

/**
 * Run the loop to completion. This is the core runtime integration.
 * Each iteration calls runOneTurn which goes through the normal query loop.
 *
 * This function is exported for testing with a mock query function.
 * In production, it would be called by the command handler with the
 * real ToolUseContext available.
 */
export async function runLoop(
  initialMessages: Message[] = [],
  mockQueryFn?: (prompt: string, messages: Message[]) => Promise<string>,
  abortSignal?: AbortSignal,
  runtimeContext?: RuntimeContext | null,
): Promise<{ iterations: number; stoppedReason: string }> {
  let messages = [...initialMessages]
  let stoppedReason = 'completed'
  const eventLog = getLocalEventLog()
  const mgr = getLocalTaskManager()

  // Log task started
  if (loopState.taskId) {
    eventLog.append({
      type: EventType.TASK_STARTED,
      taskId: loopState.taskId,
      taskType: 'loop',
      status: 'running',
    })

    // Check git dirty state
    const gitState = checkGitDirty()
    mgr.updateTask(loopState.taskId, t => ({
      ...t,
      status: 'running',
      metadata: {
        ...t.metadata,
        gitDirty: gitState.dirty,
        gitSummary: gitState.summary,
      },
    }))
  }

  while (isLoopActive()) {
    // Check safeguards
    const guard = checkLoopSafeguards(loopState)
    if (!guard.ok) {
      stoppedReason = guard.reason
      break
    }

    // Check cancellation
    if (abortSignal?.aborted) {
      stoppedReason = 'Cancelled by user'
      break
    }

    // Update task status
    if (loopState.taskId) {
      mgr.updateTask(loopState.taskId, t => ({
        ...t,
        status: 'running',
        iterationCount: loopState.currentIteration,
      }))
    }

    // Log iteration start
    if (loopState.taskId) {
      eventLog.append({
        type: EventType.LOOP_ITERATION_STARTED,
        taskId: loopState.taskId,
        taskType: 'loop',
        iteration: loopState.currentIteration,
      })
    }

    // Run one turn through the normal agent loop
    const result = await runOneTurn({
      prompt: loopState.prompt || DEFAULT_LOOP_PROMPT,
      messages,
      abortSignal,
      mockQueryFn,
      runtimeContext,
    })

    if (!result.success) {
      stoppedReason = `Error: ${result.error}`
      setLoopState(prev => ({
        ...prev,
        consecutiveFailures: prev.consecutiveFailures + 1,
      }))

      if (loopState.taskId) {
        eventLog.append({
          type: EventType.LOOP_ITERATION_COMPLETED,
          taskId: loopState.taskId,
          taskType: 'loop',
          iteration: loopState.currentIteration,
          error: result.error ?? 'Unknown error',
        })
      }

      // Check if we should stop for repeated failures
      if (loopState.consecutiveFailures >= 3) {
        stoppedReason = `Max consecutive failures (3) reached`
        if (loopState.taskId) {
          mgr.updateTask(loopState.taskId, t => ({
            ...t,
            status: 'failed',
            lastError: result.error ?? 'Unknown error',
          }))
          eventLog.append({
            type: EventType.TASK_FAILED,
            taskId: loopState.taskId,
            taskType: 'loop',
            error: stoppedReason,
          })
        }
        break
      }

      // Otherwise continue to next iteration (will be checked by safeguards)
      continue
    }

    // Reset failure counter on success
    setLoopState(prev => ({ ...prev, consecutiveFailures: 0 }))

    messages = result.updatedMessages

    // Check for destructive command in output
    const destructiveCheck = isDestructiveCommand(result.assistantText)
    if (destructiveCheck.destructive) {
      stoppedReason = `Stopped: potentially destructive command detected (${destructiveCheck.reason})`
      if (loopState.taskId) {
        mgr.updateTask(loopState.taskId, t => ({
          ...t,
          status: 'failed',
          lastError: stoppedReason,
        }))
        eventLog.append({
          type: EventType.TASK_FAILED,
          taskId: loopState.taskId,
          taskType: 'loop',
          error: stoppedReason,
        })
      }
      break
    }

    // No-op detection
    const noOpCheck = detectNoOp(
      result.assistantText,
      result.toolCalls,
      loopState.lastResultSummary,
    )

    // Update state
    setLoopState(prev => ({
      ...prev,
      currentIteration: prev.currentIteration + 1,
      currentTurns: prev.currentTurns + result.toolCalls + 1,
      lastRunTime: Date.now(),
      lastResultSummary: result.assistantText.slice(0, 200),
    }))

    if (noOpCheck.isNoOp) {
      setLoopState(prev => ({
        ...prev,
        consecutiveNoOp: prev.consecutiveNoOp + 1,
        noOpCount: prev.noOpCount + 1,
        lastNoOpReason: noOpCheck.reason,
      }))

      if (loopState.taskId) {
        eventLog.append({
          type: EventType.LOOP_NOOP_DETECTED,
          taskId: loopState.taskId,
          taskType: 'loop',
          iteration: loopState.currentIteration,
          reason: noOpCheck.reason,
        })

        // Update task metadata with no-op info
        mgr.updateTask(loopState.taskId, t => ({
          ...t,
          metadata: {
            ...t.metadata,
            noOpCount: loopState.noOpCount,
            lastNoOpReason: noOpCheck.reason,
          },
        }))
      }
    } else {
      setLoopState(prev => ({ ...prev, consecutiveNoOp: 0 }))
    }

    // Log iteration completion
    if (loopState.taskId) {
      eventLog.append({
        type: EventType.LOOP_ITERATION_COMPLETED,
        taskId: loopState.taskId,
        taskType: 'loop',
        iteration: loopState.currentIteration,
        summary: result.assistantText.slice(0, 200),
      })
    }

    // If interval-based, wait
    if (loopState.intervalMs && isLoopActive()) {
      await sleep(loopState.intervalMs, abortSignal)
      if (abortSignal?.aborted) {
        stoppedReason = 'Cancelled during interval wait'
        break
      }
    }
  }

  // Finalize
  // Reaching max iterations or max runtime is a clean terminal state, not a failure.
  // Only actual errors, destructive detection, and consecutive failures are failures.
  const wasFailed = stoppedReason.startsWith('Error') ||
    stoppedReason.includes('destructive') ||
    stoppedReason.includes('failures')

  setLoopState(prev => ({
    ...prev,
    active: false,
    completedAt: Date.now(),
  }))

  if (loopState.taskId) {
    mgr.updateTask(loopState.taskId, t => ({
      ...t,
      status: wasFailed ? 'failed' : 'completed',
      iterationCount: loopState.currentIteration,
      resultSummary: stoppedReason,
      metadata: {
        ...t.metadata,
        noOpCount: loopState.noOpCount,
        consecutiveFailures: loopState.consecutiveFailures,
      },
    }))

    // Log final event
    if (wasFailed) {
      eventLog.append({
        type: EventType.TASK_FAILED,
        taskId: loopState.taskId,
        taskType: 'loop',
        error: stoppedReason,
        iteration: loopState.currentIteration,
      })
    } else {
      eventLog.append({
        type: EventType.TASK_COMPLETED,
        taskId: loopState.taskId,
        taskType: 'loop',
        status: 'completed',
        iteration: loopState.currentIteration,
        summary: stoppedReason,
      })
    }

    // Add to history
    loopHistory.push({
      taskId: loopState.taskId,
      prompt: loopState.prompt,
      iterations: loopState.currentIteration,
      stoppedReason,
      startTime: loopState.startTime ?? Date.now(),
      completedAt: loopState.completedAt ?? Date.now(),
    })
  }

  return { iterations: loopState.currentIteration, stoppedReason }
}

function sleep(ms: number, abortSignal?: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (abortSignal?.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, ms)
    abortSignal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

export const call: LocalCommandCall = async (args, _context) => {
  const trimmed = args.trim()
  const eventLog = getLocalEventLog()
  const mgr = getLocalTaskManager()

  // Subcommands
  if (trimmed === 'stop' || trimmed === 'cancel' || trimmed === 'clear') {
    if (trimmed === 'clear') {
      // Clear all loop state and history
      if (loopState.active) {
        cancelLoop()
      }
      loopHistory = []
      resetLoopState()
      return {
        type: 'text',
        value: 'Loop state cleared. All history removed.',
      }
    }
    if (!loopState.active) {
      return { type: 'text', value: 'No active loop to cancel.' }
    }
    cancelLoop()
    return {
      type: 'text',
      value:
        'Loop cancelled. Iteration count: ' + loopState.currentIteration,
    }
  }

  if (trimmed === 'status') {
    if (!loopState.active) {
      return { type: 'text', value: 'No active loop.' }
    }
    const state = getLoopState()
    const intervalStr = state.intervalMs
      ? `${state.intervalMs / 1000}s`
      : 'self-paced'
    return {
      type: 'text',
      value: [
        `Loop: active`,
        `  Mode: ${intervalStr}`,
        `  Iteration: ${state.currentIteration}/${state.maxIterations}`,
        `  Turns: ${state.currentTurns}/${state.maxTurns}`,
        `  No-ops: ${state.consecutiveNoOp}/${state.maxConsecutiveNoOp} (total: ${state.noOpCount})`,
        `  Consecutive failures: ${state.consecutiveFailures}/3`,
        `  Prompt: ${state.prompt || '(default maintenance)'}`,
        `  Last result: ${state.lastResultSummary?.slice(0, 100) ?? '(none)'}`,
        `  Last no-op reason: ${state.lastNoOpReason ?? '(none)'}`,
        `  Task ID: ${state.taskId ?? '(none)'}`,
        `  Started: ${state.startTime ? new Date(state.startTime).toISOString() : '(none)'}`,
        `  Completed: ${state.completedAt ? new Date(state.completedAt).toISOString() : '(running)'}`,
      ].join('\n'),
    }
  }

  if (trimmed === 'run') {
    if (!loopState.active && !loopState.taskId) {
      return { type: 'text', value: 'No loop to run. Use /loop <prompt> to start one.' }
    }
    if (loopState.active) {
      return { type: 'text', value: 'Loop is already active. Use /loop status to check.' }
    }
    // Check if the task is already in a terminal state
    if (loopState.taskId) {
      const task = mgr.getTask(loopState.taskId)
      if (task && (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled')) {
        return {
          type: 'text',
          value: `No runnable active loop.\nTask ${task.id.slice(0, 8)} is already ${task.status}.`,
        }
      }
    }
    // Resume a queued loop
    return resumeLoopImpl()
  }

  if (trimmed === 'resume') {
    return resumeLoopImpl()
  }

  if (trimmed === 'history') {
    if (loopHistory.length === 0) {
      return { type: 'text', value: 'No loop history.' }
    }
    const lines: string[] = ['Loop history:']
    for (const entry of loopHistory) {
      lines.push(
        `  [${entry.taskId.slice(0, 8)}] ${entry.prompt.slice(0, 50)} - ${entry.iterations} iters - ${entry.stoppedReason}`,
      )
    }
    return { type: 'text', value: lines.join('\n') }
  }

  if (trimmed.startsWith('view ')) {
    const id = trimmed.slice(5).trim()
    if (!id) {
      return { type: 'text', value: 'Usage: /loop view <task-id>' }
    }
    const task = mgr.getTaskByPartialId(id)
    if (!task) {
      return { type: 'text', value: `Task not found: ${id}` }
    }
    const events = eventLog.readEvents(task.id, 20)
    const lines: string[] = [
      `Loop Task: ${task.id}`,
      `  Status: ${task.status}`,
      `  Prompt: ${task.prompt}`,
      `  Iterations: ${task.iterationCount}/${task.maxIterations}`,
      `  Result: ${task.resultSummary ?? '(none)'}`,
      `  Error: ${task.lastError ?? '(none)'}`,
      '',
      'Recent events:',
    ]
    for (const e of events) {
      lines.push(`  [${new Date(e.timestamp).toISOString()}] ${e.type}${e.iteration !== undefined ? ` (iter ${e.iteration})` : ''}${e.reason ? ` - ${e.reason}` : ''}${e.error ? ` - ${e.error}` : ''}`)
    }
    return { type: 'text', value: lines.join('\n') }
  }

  // Parse and start loop
  const parsed = parseLoopArgs(trimmed)
  let prompt = parsed.prompt

  // If no prompt, try to load from .claude/loop.md
  if (!prompt) {
    try {
      const fs = await import('node:fs')
      const path = await import('node:path')
      const loopMdPath = path.join(process.cwd(), '.claude', 'loop.md')
      if (fs.existsSync(loopMdPath)) {
        prompt = fs.readFileSync(loopMdPath, 'utf8').trim()
      }
    } catch {
      // ignore
    }
  }

  // If still no prompt, use default maintenance prompt
  if (!prompt) {
    prompt = DEFAULT_LOOP_PROMPT
  }

  // Check for destructive prompt (direct shell commands)
  const destructiveCheck = isDestructiveCommand(prompt)
  if (destructiveCheck.destructive) {
    return {
      type: 'text',
      value: `Loop rejected: potentially destructive command detected (${destructiveCheck.reason}). Refusing to start loop with destructive prompt.`,
    }
  }

  // Check for destructive natural-language execution intent
  const intentCheck = isDestructiveIntent(prompt)
  if (intentCheck.destructive) {
    return {
      type: 'text',
      value: `Loop rejected: destructive execution intent detected (${intentCheck.reason}). Refusing to start loop with destructive prompt.`,
    }
  }

  // Check git dirty state
  const gitState = checkGitDirty()

  // Create task in TaskManager
  const task = mgr.createTask({
    type: 'loop',
    title: prompt.slice(0, 80),
    prompt,
    maxIterations: parsed.maxIterations,
    maxRuntimeMs: parsed.maxRuntimeMs,
    metadata: {
      gitDirty: gitState.dirty,
      gitSummary: gitState.summary,
    },
  })

  setLoopState(prev => ({
    ...DEFAULT_LOOP_STATE,
    active: true,
    prompt,
    intervalMs: parsed.intervalMs,
    maxIterations: parsed.maxIterations,
    maxTurns: parsed.maxTurns,
    maxRuntimeMs: parsed.maxRuntimeMs,
    startTime: Date.now(),
    taskId: task.id,
  }))

  // Log task created
  eventLog.append({
    type: EventType.TASK_CREATED,
    taskId: task.id,
    taskType: 'loop',
    status: 'queued',
    summary: prompt.slice(0, 100),
  })

  const intervalStr = parsed.intervalMs
    ? `${parsed.intervalMs / 1000}s interval`
    : 'self-paced mode'

  const lines: string[] = [
    `Loop started (${intervalStr})`,
    `  Task ID: ${task.id}`,
    `  Max iterations: ${parsed.maxIterations}`,
    `  Max turns: ${parsed.maxTurns}`,
    `  Max runtime: ${parsed.maxRuntimeMs / 1000}s`,
    `  Max consecutive no-ops: ${parsed.maxConsecutiveNoOp ?? 2}`,
    `  Max consecutive failures: 3`,
    `  Prompt: ${prompt}`,
    `  Git state: ${gitState.summary}`,
    ``,
    `Status: queued (not yet running).`,
    `Use /loop run to start execution.`,
    `Use /loop stop to cancel.`,
    `Use /loop status to check progress.`,
    `Use /loop history to see past runs.`,
    `Use /loop view ${task.id.slice(0, 8)} for task details.`,
    `Use /local-tasks view ${task.id.slice(0, 8)} for task + event log.`,
  ]

  // For max-iterations 1, try to run immediately if runtime context is available
  if (parsed.maxIterations === 1) {
    try {
      const { getRuntimeContext } = await import('../../services/runtimeContext.js')
      const runtimeCtx = getRuntimeContext()
      if (runtimeCtx) {
        // Run one iteration immediately
        const result = await runLoop(
          [],
          undefined,
          runtimeCtx.abortController?.signal,
          runtimeCtx,
        )
        lines.push('', `Execution result: ${result.stoppedReason} (${result.iterations} iteration)`)
      } else {
        lines.push('', 'No runtime context available. Use /loop run to execute.')
      }
    } catch {
      lines.push('', 'Could not auto-run. Use /loop run to execute.')
    }
  }

  return { type: 'text', value: lines.join('\n') }
}

/**
 * Resume a queued or previously-stopped loop.
 */
async function resumeLoopImpl(): Promise<{ type: 'text'; value: string }> {
  if (!loopState.taskId) {
    return { type: 'text', value: 'No loop to resume.' }
  }
  if (loopState.active) {
    return { type: 'text', value: 'Loop is already active.' }
  }

  // Reactivate the loop
  setLoopState(prev => ({
    ...prev,
    active: true,
    cancelled: false,
  }))

  try {
    const { getRuntimeContext } = await import('../../services/runtimeContext.js')
    const runtimeCtx = getRuntimeContext()
    if (!runtimeCtx) {
      return {
        type: 'text',
        value: [
          'Cannot run loop: no active runtime context.',
          'Run this from within the interactive REPL.',
          `Task ${loopState.taskId?.slice(0, 8)} remains queued.`,
          'Use /loop run when in the REPL.',
        ].join('\n'),
      }
    }

    const result = await runLoop(
      [],
      undefined,
      runtimeCtx.abortController?.signal,
      runtimeCtx,
    )

    return {
      type: 'text',
      value: [
        `Loop completed.`,
        `  Iterations: ${result.iterations}`,
        `  Stopped: ${result.stoppedReason}`,
        `  Task ID: ${loopState.taskId}`,
        `Use /loop view ${loopState.taskId?.slice(0, 8)} for details.`,
      ].join('\n'),
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      type: 'text',
      value: `Loop resume failed: ${errorMsg}`,
    }
  }
}

export default { call }
