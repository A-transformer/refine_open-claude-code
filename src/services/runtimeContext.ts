// RuntimeContext: Captures the active REPL session context for use by
// runOneTurn, /loop, /goal, /fork, /batch, and /workflows.
//
// Clean-room implementation. Does not copy proprietary code.

import type { Message } from '../types/message.js'
import type { ToolUseContext } from '../Tool.js'
import type { CanUseToolFn } from '../hooks/useCanUseTool.js'

export interface RuntimeContext {
  cwd: string
  sessionId: string | null
  parentSessionId: string | null
  model: string
  baseUrl: string
  evaluatorModel: string
  messages: Message[]
  toolUseContext: ToolUseContext | null
  canUseTool: CanUseToolFn | null
  abortController: AbortController | null
  // Optional: function to persist messages to session storage
  recordTranscript?: (messages: Message[]) => Promise<void>
  // Optional: event sink for UI updates
  onEvent?: (event: RuntimeEvent) => void
  // Parent task ID if this context is for a child task
  parentTaskId: string | null
}

export type RuntimeEvent =
  | { type: 'turn_start'; prompt: string; iteration: number }
  | { type: 'turn_complete'; assistantText: string; toolCalls: number }
  | { type: 'turn_error'; error: string }
  | { type: 'evaluator_start'; iteration: number }
  | { type: 'evaluator_complete'; result: string }
  | { type: 'task_updated'; taskId: string; status: string }

// Singleton — set by the REPL when it starts, cleared on exit
let _activeContext: RuntimeContext | null = null

export function getRuntimeContext(): RuntimeContext | null {
  return _activeContext
}

export function setRuntimeContext(ctx: RuntimeContext | null): void {
  _activeContext = ctx
}

export function hasRuntimeContext(): boolean {
  return _activeContext !== null
}

/**
 * Build a RuntimeContext from the active REPL session.
 * Called by the REPL when it constructs its tool use context.
 */
export function createRuntimeContext(params: {
  cwd: string
  sessionId?: string | null
  parentSessionId?: string | null
  messages: Message[]
  toolUseContext: ToolUseContext
  canUseTool: CanUseToolFn
  abortController: AbortController
  recordTranscript?: (messages: Message[]) => Promise<void>
  onEvent?: (event: RuntimeEvent) => void
  parentTaskId?: string | null
}): RuntimeContext {
  const model =
    process.env.ANTHROPIC_MODEL ?? 'GLM-5.2'
  const baseUrl =
    process.env.ANTHROPIC_BASE_URL ?? 'http://127.0.0.1:8082'
  const evaluatorModel =
    process.env.CLAUDE_CODE_GOAL_EVALUATOR_MODEL ?? model

  return {
    cwd: params.cwd,
    sessionId: params.sessionId ?? null,
    parentSessionId: params.parentSessionId ?? null,
    model,
    baseUrl,
    evaluatorModel,
    messages: params.messages,
    toolUseContext: params.toolUseContext,
    canUseTool: params.canUseTool,
    abortController: params.abortController,
    recordTranscript: params.recordTranscript,
    onEvent: params.onEvent,
    parentTaskId: params.parentTaskId ?? null,
  }
}

/**
 * Bridge: ensure a RuntimeContext is available for local slash commands.
 *
 * If a RuntimeContext is already set (e.g. by a test or explicit setup),
 * this is a no-op. Otherwise, derive one from the ToolUseContext that the
 * REPL already passes to slash commands and set it as the active context.
 *
 * This bridges the gap between the REPL's command execution path (which
 * passes a ToolUseContext) and the RuntimeContext singleton (which local
 * commands like /workflows, /fork, /batch --run rely on).
 *
 * Returns the active RuntimeContext (existing or newly created).
 */
export function ensureRuntimeContextFromToolUseContext(
  ctx: ToolUseContext,
  cwd?: string,
): RuntimeContext {
  if (_activeContext) return _activeContext

  // Defensively normalize messages to a real array — the REPL's
  // ToolUseContext.messages is a reactive array that may not spread
  // correctly in all contexts.
  const rawMessages = ctx.messages
  const messages: Message[] = Array.isArray(rawMessages)
    ? Array.from(rawMessages)
    : []

  const runtimeCtx: RuntimeContext = {
    cwd: cwd ?? process.cwd(),
    sessionId: null,
    parentSessionId: null,
    model: process.env.ANTHROPIC_MODEL ?? 'GLM-5.2',
    baseUrl: process.env.ANTHROPIC_BASE_URL ?? 'http://127.0.0.1:8082',
    evaluatorModel:
      process.env.CLAUDE_CODE_GOAL_EVALUATOR_MODEL ??
      process.env.ANTHROPIC_MODEL ??
      'GLM-5.2',
    messages,
    toolUseContext: ctx,
    canUseTool: null,
    abortController: ctx.abortController,
    parentTaskId: null,
  }
  _activeContext = runtimeCtx
  return runtimeCtx
}

/**
 * Create a child RuntimeContext for fork/subagent tasks.
 * Inherits parent context but with its own message history.
 */
export function createChildRuntimeContext(
  parent: RuntimeContext,
  params: {
    prompt: string
    parentTaskId: string
    messages?: Message[]
  },
): RuntimeContext {
  const childAbort = new AbortController()
  return {
    ...parent,
    messages: params.messages ?? [],
    abortController: childAbort,
    parentSessionId: parent.sessionId,
    parentTaskId: params.parentTaskId,
    // Child contexts get their own abort controller
    toolUseContext: parent.toolUseContext
      ? {
          ...parent.toolUseContext,
          abortController: childAbort,
        }
      : null,
  }
}
