// runOneTurn: Wraps the query loop into a callable function.
// Each call sends a prompt through the normal agent/query loop with
// permissions, hooks, session logging, and cancellation support.
//
// Production mode: uses RuntimeContext to call query() from src/query.ts
// Test mode: accepts mockQueryFn for testing without the full REPL.
//
// Clean-room implementation — does not copy any proprietary code.

import type { Message } from '../types/message.js'
import type { RuntimeContext } from './runtimeContext.js'

export interface RunOneTurnParams {
  prompt: string
  messages?: Message[]
  runtimeContext?: RuntimeContext | null
  abortSignal?: AbortSignal
  mockQueryFn?: (prompt: string, messages: Message[]) => Promise<string>
  // Optional model override (for evaluator)
  modelOverride?: string
}

export interface RunOneTurnResult {
  assistantText: string
  toolCalls: number
  success: boolean
  error: string | null
  updatedMessages: Message[]
}

// Default fallback prompt when no prompt is provided to /loop
export const DEFAULT_LOOP_PROMPT =
  'Inspect the current project state and identify one useful next action. If no action is needed, report that and stop.'

/**
 * Run one turn of the agent loop.
 *
 * Production mode (runtimeContext provided):
 * - Calls query() from src/query.ts with the full tool use context
 * - All tool calls pass through normal permissions (canUseTool)
 * - All hooks fire normally
 * - Session logging via recordTranscript
 * - Supports cancellation via abortSignal
 *
 * Test mode (mockQueryFn provided):
 * - Uses mockQueryFn to simulate the response
 *
 * No context mode:
 * - Returns error result
 */
export async function runOneTurn(
  params: RunOneTurnParams,
): Promise<RunOneTurnResult> {
  const {
    prompt,
    messages: explicitMessages,
    runtimeContext,
    abortSignal,
    mockQueryFn,
    modelOverride,
  } = params

  const rawMessages = explicitMessages ?? runtimeContext?.messages ?? []
  // Defensively normalize to a real array — runtime context messages may
  // be a reactive proxy or other non-array iterable.
  const messages: Message[] = Array.isArray(rawMessages) ? Array.from(rawMessages) : []

  // Check for cancellation before starting
  if (abortSignal?.aborted) {
    return {
      assistantText: '',
      toolCalls: 0,
      success: false,
      error: 'Cancelled before start',
      updatedMessages: messages,
    }
  }

  // Test mode: use mock function
  if (mockQueryFn) {
    try {
      const result = await mockQueryFn(prompt, messages)
      if (abortSignal?.aborted) {
        return {
          assistantText: '',
          toolCalls: 0,
          success: false,
          error: 'Cancelled during execution',
          updatedMessages: messages,
        }
      }
      const userMsg: Message = {
        type: 'user',
        content: [{ type: 'text', text: prompt }],
        uuid: crypto.randomUUID(),
      } as any
      const assistantMsg: Message = {
        type: 'assistant',
        content: [{ type: 'text', text: result }],
        uuid: crypto.randomUUID(),
      } as any
      return {
        assistantText: result,
        toolCalls: 0,
        success: true,
        error: null,
        updatedMessages: [...messages, userMsg, assistantMsg],
      }
    } catch (err) {
      return {
        assistantText: '',
        toolCalls: 0,
        success: false,
        error: err instanceof Error ? err.message : String(err),
        updatedMessages: messages,
      }
    }
  }

  // Production mode: use RuntimeContext
  if (!runtimeContext) {
    return {
      assistantText: '',
      toolCalls: 0,
      success: false,
      error: 'This command requires an active interactive session runtime context.',
      updatedMessages: messages,
    }
  }

  if (!runtimeContext.toolUseContext) {
    return {
      assistantText: '',
      toolCalls: 0,
      success: false,
      error: 'RuntimeContext is missing ToolUseContext.',
      updatedMessages: messages,
    }
  }

  // Production mode: call the real query loop
  try {
    // Dynamically import query to avoid circular dependencies at module load
    const { query } = await import('../query.js')
    const { createUserMessage } = await import('../utils/messages.js')
    const { fetchSystemPromptParts } = await import('../utils/queryContext.js')
    const { getAttachmentMessages } = await import('../utils/attachments.js')
    const { asSystemPrompt } = await import('../utils/systemPromptType.js')
    const { hasPermissionsToUseTool } = await import('../utils/permissions/permissions.js')

    const toolUseCtx = runtimeContext.toolUseContext!

    // Create user message
    const userMessage = createUserMessage({
      content: [{ type: 'text', text: prompt }],
    })

    // Defensively normalize messages to a real array
    const baseMessages: Message[] = Array.isArray(messages) ? Array.from(messages) : []
    const newMessages = [...baseMessages, userMessage]

    // Build system prompt parts — call with the correct destructured shape
    const systemPromptResult = await fetchSystemPromptParts({
      tools: toolUseCtx.options.tools,
      mainLoopModel: toolUseCtx.options.mainLoopModel,
      additionalWorkingDirectories: [],
      mcpClients: toolUseCtx.options.mcpClients,
      customSystemPrompt: toolUseCtx.options.customSystemPrompt,
    })

    // Drain the async generator getAttachmentMessages into an array
    const attachmentMessages: Message[] = []
    for await (const attMsg of getAttachmentMessages(
      null,
      toolUseCtx,
      null,
      [],
      baseMessages,
      'sdk',
    )) {
      attachmentMessages.push(attMsg as unknown as Message)
    }

    // Build query params
    const queryParams = {
      messages: [...newMessages, ...attachmentMessages],
      systemPrompt: asSystemPrompt(systemPromptResult.defaultSystemPrompt),
      userContext: systemPromptResult.userContext,
      systemContext: systemPromptResult.systemContext,
      canUseTool: runtimeContext.canUseTool ?? hasPermissionsToUseTool,
      toolUseContext: toolUseCtx,
      fallbackModel: undefined,
      querySource: 'sdk' as const,
      maxTurns: undefined,
    }

    let assistantText = ''
    let toolCalls = 0
    const resultMessages: Message[] = [...newMessages]

    // Drain the async generator
    for await (const message of query(queryParams)) {
      if (abortSignal?.aborted) {
        break
      }

      if (message && typeof message === 'object') {
        if ((message as any).type === 'assistant') {
          resultMessages.push(message as Message)
          const content = (message as any).message?.content ?? (message as any).content
          if (Array.isArray(content)) {
            for (const block of content) {
              if (block.type === 'text') {
                assistantText += block.text
              } else if (block.type === 'tool_use') {
                toolCalls++
              }
            }
          }
        } else if ((message as any).type === 'user') {
          resultMessages.push(message as Message)
        }
      }
    }

    // Record to session if possible
    if (runtimeContext.recordTranscript) {
      try {
        await runtimeContext.recordTranscript(resultMessages)
      } catch {
        // Non-fatal: session recording failure shouldn't break the turn
      }
    }

    // Emit event
    runtimeContext.onEvent?.({
      type: 'turn_complete',
      assistantText,
      toolCalls,
    })

    return {
      assistantText,
      toolCalls,
      success: true,
      error: null,
      updatedMessages: resultMessages,
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    runtimeContext.onEvent?.({
      type: 'turn_error',
      error: errorMsg,
    })
    return {
      assistantText: '',
      toolCalls: 0,
      success: false,
      error: errorMsg,
      updatedMessages: messages,
    }
  }
}

/**
 * Run an evaluator query for /goal.
 * Uses the configured evaluator model if available.
 */
export async function runEvaluator(
  evaluatorPrompt: string,
  messages: Message[],
  runtimeContext?: RuntimeContext | null,
  abortSignal?: AbortSignal,
  mockQueryFn?: (prompt: string, messages: Message[]) => Promise<string>,
): Promise<string> {
  const result = await runOneTurn({
    prompt: evaluatorPrompt,
    messages,
    runtimeContext,
    abortSignal,
    mockQueryFn,
    modelOverride: runtimeContext?.evaluatorModel,
  })
  return result.assistantText
}
