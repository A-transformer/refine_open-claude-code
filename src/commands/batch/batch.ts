import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
  type LocalTask,
} from '../../services/localTaskManager/index.js'
import { runOneTurn } from '../../services/runOneTurn.js'
import { getRuntimeContext } from '../../services/runtimeContext.js'

/**
 * Deterministic local decomposition of an instruction into subtasks.
 * No model call is made — decomposition is keyword-based.
 * Returns an array of subtask prompts.
 */
export function deterministicDecompose(instruction: string): string[] {
  // Split on common delimiters that indicate independent steps
  const stepMarkers = /\n\s*(?:\d+[.)]\s+|[-*]\s+|step\s+\d+:?\s*)/gi
  const parts = instruction.split(stepMarkers).map(s => s.trim()).filter(Boolean)

  // If we got multiple parts from step markers, use them
  if (parts.length > 1) {
    return parts
  }

  // Try semicolon separation
  const semicolonParts = instruction
    .split(/\s*;\s*/)
    .map(s => s.trim())
    .filter(Boolean)

  if (semicolonParts.length > 1) {
    return semicolonParts
  }

  // Try "and then" / "then" / "after that" separation
  const thenParts = instruction
    .split(/\s+(?:then|and then|after that)\s+/i)
    .map(s => s.trim())
    .filter(Boolean)

  if (thenParts.length > 1) {
    return thenParts
  }

  // No decomposition possible — single task
  return [instruction]
}

export const call: LocalCommandCall = async (args, _context) => {
  const trimmed = args.trim()

  // Check for --run flag (execute a queued task)
  if (trimmed.startsWith('--run ')) {
    const taskId = trimmed.slice(6).trim()
    return runBatchTask(taskId)
  }

  // Check for --model flag (opt-in model-based planning)
  if (trimmed.startsWith('--model ')) {
    const instruction = trimmed.slice(8).trim()
    if (!instruction) {
      return {
        type: 'text',
        value: 'Usage: /batch --model <instruction>',
      }
    }
    return modelBasedBatch(instruction)
  }

  if (!trimmed || trimmed === '--run' || trimmed === '--model') {
    return {
      type: 'text',
      value: [
        'Usage: /batch <instruction>       - Deterministic local planning (default)',
        '       /batch --run <task-id>     - Execute a queued task',
        '       /batch --model <instruction> - Model-based planning (opt-in)',
        '',
        'Default mode: decomposes the instruction into independent units',
        'using deterministic keyword-based parsing. No model call is made.',
        'Tasks are queued and do NOT execute automatically.',
        '',
        'Use /local-tasks to view all tasks.',
        'Use /local-tasks view <id> for task details.',
      ].join('\n'),
    }
  }

  const instruction = trimmed

  // Deterministic local decomposition (no model call)
  const subtasks = deterministicDecompose(instruction)

  // Create parent batch task
  const batchTask = getLocalTaskManager().createTask({
    type: 'batch',
    title: `Batch: ${instruction.slice(0, 60)}`,
    prompt: instruction,
    maxIterations: 5,
    maxRuntimeMs: 30 * 60 * 1000,
    metadata: {
      phase: 'decomposed',
      childTaskIds: [] as string[],
      decomposition: 'deterministic',
      subtaskCount: subtasks.length,
    },
  })

  // Create child tasks for each decomposed subtask
  const childTaskIds: string[] = []
  for (let i = 0; i < subtasks.length; i++) {
    const subtaskPrompt = subtasks[i]
    const childTask = getLocalTaskManager().createTask({
      type: 'batch',
      title: `Subtask ${i + 1}: ${subtaskPrompt.slice(0, 50)}`,
      prompt: subtaskPrompt,
      parentSessionId: null,
      maxIterations: 3,
      maxRuntimeMs: 15 * 60 * 1000,
      metadata: {
        parentTaskId: batchTask.id,
        subtaskIndex: i,
        totalSubtasks: subtasks.length,
      },
    })
    childTaskIds.push(childTask.id)
  }

  // Update parent with child references
  getLocalTaskManager().updateTask(batchTask.id, t => ({
    ...t,
    metadata: {
      ...t.metadata,
      childTaskIds,
      phase: 'decomposed',
    },
  }))

  const childList = childTaskIds
    .map((id, i) => `    - [${id.slice(0, 8)}] Subtask ${i + 1}`)
    .join('\n')

  return {
    type: 'text',
    value: [
      `Batch task created: ${batchTask.id}`,
      `  Instruction: ${instruction}`,
      `  Decomposition: deterministic (no model call)`,
      `  Child tasks: ${childTaskIds.length}`,
      childList,
      '',
      'Tasks are queued and will NOT execute automatically.',
      `To execute a task: /batch --run <task-id>`,
      '',
      'Use /local-tasks to view all tasks.',
      'Use /local-tasks view <id> for task details.',
      `Hint: Use /workflows create-from-batch ${batchTask.id.slice(0, 8)} to convert to a workflow (future feature).`,
    ].join('\n'),
  }
}

/**
 * Model-based batch planning (opt-in via --model flag).
 * Calls the model to decompose the instruction.
 */
async function modelBasedBatch(
  instruction: string,
): Promise<{ type: 'text'; value: string }> {
  const runtimeCtx = getRuntimeContext()
  if (!runtimeCtx) {
    return {
      type: 'text',
      value: [
        'Model-based batch planning requires an active REPL runtime context.',
        'Run this from within the interactive REPL.',
        '',
        'Alternatively, use /batch <instruction> for deterministic local planning.',
      ].join('\n'),
    }
  }

  const batchTask = getLocalTaskManager().createTask({
    type: 'batch',
    title: `Batch (model): ${instruction.slice(0, 60)}`,
    prompt: instruction,
    maxIterations: 5,
    maxRuntimeMs: 30 * 60 * 1000,
    metadata: {
      phase: 'model-planning',
      childTaskIds: [] as string[],
      decomposition: 'model',
    },
  })

  try {
    const decomposePrompt = `Decompose the following instruction into independent subtasks. Return only a numbered list of subtask descriptions, one per line:\n\n${instruction}`

    const result = await runOneTurn({
      prompt: decomposePrompt,
      runtimeContext: runtimeCtx,
      abortSignal: runtimeCtx.abortController?.signal,
    })

    if (!result.success) {
      getLocalTaskManager().updateTask(batchTask.id, t => ({
        ...t,
        status: 'failed',
        lastError: result.error ?? 'Model planning failed',
      }))
      return {
        type: 'text',
        value: `Model-based planning failed: ${result.error}. Use /batch <instruction> for deterministic planning.`,
      }
    }

    // Parse model response into subtasks
    const lines = result.assistantText
      .split('\n')
      .map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim())
      .filter(l => l.length > 0)

    const childTaskIds: string[] = []
    for (let i = 0; i < lines.length; i++) {
      const childTask = getLocalTaskManager().createTask({
        type: 'batch',
        title: `Subtask ${i + 1}: ${lines[i].slice(0, 50)}`,
        prompt: lines[i],
        parentSessionId: null,
        maxIterations: 3,
        maxRuntimeMs: 15 * 60 * 1000,
        metadata: {
          parentTaskId: batchTask.id,
          subtaskIndex: i,
          totalSubtasks: lines.length,
        },
      })
      childTaskIds.push(childTask.id)
    }

    getLocalTaskManager().updateTask(batchTask.id, t => ({
      ...t,
      metadata: {
        ...t.metadata,
        childTaskIds,
        phase: 'decomposed',
      },
    }))

    return {
      type: 'text',
      value: [
        `Batch task created (model planning): ${batchTask.id}`,
        `  Instruction: ${instruction}`,
        `  Decomposition: model-based`,
        `  Child tasks: ${childTaskIds.length}`,
        `To execute: /batch --run <task-id>`,
        'Use /local-tasks to view all tasks.',
      ].join('\n'),
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    getLocalTaskManager().updateTask(batchTask.id, t => ({
      ...t,
      status: 'failed',
      lastError: errorMsg,
    }))
    return {
      type: 'text',
      value: `Model-based planning error: ${errorMsg}. Use /batch <instruction> for deterministic planning.`,
    }
  }
}

async function runBatchTask(taskId: string): Promise<{ type: 'text'; value: string }> {
  const mgr = getLocalTaskManager()
  const task = mgr.getTaskByPartialId(taskId)

  if (!task) {
    return { type: 'text', value: `Task not found: ${taskId}` }
  }

  if (task.status === 'running') {
    return { type: 'text', value: `Task ${task.id.slice(0, 8)} is already running.` }
  }

  const runtimeCtx = getRuntimeContext()
  if (!runtimeCtx) {
    return {
      type: 'text',
      value: [
        `Cannot execute task: no active runtime context.`,
        `Task ${task.id.slice(0, 8)} remains queued.`,
        `Run this from within the interactive REPL.`,
      ].join('\n'),
    }
  }

  // Mark as running
  mgr.updateTask(task.id, t => ({ ...t, status: 'running' }))

  try {
    const result = await runOneTurn({
      prompt: task.prompt,
      runtimeContext: runtimeCtx,
      abortSignal: runtimeCtx.abortController?.signal,
    })

    if (result.success) {
      mgr.updateTask(task.id, t => ({
        ...t,
        status: 'completed',
        resultSummary: result.assistantText.slice(0, 200),
        iterationCount: t.iterationCount + 1,
      }))
      return {
        type: 'text',
        value: [
          `Task ${task.id.slice(0, 8)} completed.`,
          `  Result: ${result.assistantText.slice(0, 200)}`,
        ].join('\n'),
      }
    } else {
      mgr.updateTask(task.id, t => ({
        ...t,
        status: 'failed',
        lastError: result.error ?? 'Unknown error',
      }))
      return {
        type: 'text',
        value: `Task ${task.id.slice(0, 8)} failed: ${result.error}`,
      }
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    mgr.updateTask(task.id, t => ({
      ...t,
      status: 'failed',
      lastError: errorMsg,
    }))
    return { type: 'text', value: `Task ${task.id.slice(0, 8)} failed: ${errorMsg}` }
  }
}

export default { call }
