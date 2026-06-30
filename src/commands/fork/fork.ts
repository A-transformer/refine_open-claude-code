import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
} from '../../services/localTaskManager/index.js'
import { runOneTurn } from '../../services/runOneTurn.js'
import { getRuntimeContext, createChildRuntimeContext } from '../../services/runtimeContext.js'
import type { Message } from '../../types/message.js'

export const call: LocalCommandCall = async (args, _context) => {
  const directive = args.trim()
  if (!directive) {
    return {
      type: 'text',
      value:
        'Usage: /fork <directive>\n' +
        'Spawns a background subagent with the given directive.\n' +
        'The fork runs asynchronously and appears in /tasks.\n' +
        'If background execution fails, the task is marked as failed.',
    }
  }

  // Create a fork task in the TaskManager
  const task = getLocalTaskManager().createTask({
    type: 'fork',
    title: directive.slice(0, 80),
    prompt: directive,
    maxIterations: 1, // Fork runs a single turn
    maxRuntimeMs: 10 * 60 * 1000, // 10 minutes
  })

  // Get runtime context
  const parentCtx = getRuntimeContext()

  if (!parentCtx) {
    // No runtime context — queue the task for later execution
    return {
      type: 'text',
      value: [
        `Fork task created: ${task.id}`,
        `  Directive: ${directive}`,
        `  Status: queued (no active runtime context)`,
        ``,
        `No interactive session runtime context is available.`,
        `The task has been queued. To execute it:`,
        `  /tasks run ${task.id.slice(0, 8)}`,
        ``,
        `Use /tasks to view all tasks.`,
      ].join('\n'),
    }
  }

  // Create child context for the fork
  const childCtx = createChildRuntimeContext(parentCtx, {
    prompt: directive,
    parentTaskId: task.id,
  })

  // Start the fork asynchronously
  runForkInBackground(task.id, directive, childCtx).catch(err => {
    getLocalTaskManager().updateTask(task.id, t => ({
      ...t,
      status: 'failed',
      lastError: err instanceof Error ? err.message : String(err),
    }))
  })

  return {
    type: 'text',
    value: [
      `Fork task created: ${task.id}`,
      `  Directive: ${directive}`,
      `  Status: running (background)`,
      ``,
      `The fork is running in the background with full runtime context.`,
      `Use /tasks to view status.`,
      `Use /tasks view ${task.id.slice(0, 8)} to see details.`,
      `Use /tasks cancel ${task.id.slice(0, 8)} to cancel.`,
    ].join('\n'),
  }
}

/**
 * Run a fork task in the background using RuntimeContext.
 * Calls runOneTurn with the child context, which goes through
 * normal permissions, hooks, and session logging.
 */
async function runForkInBackground(
  taskId: string,
  directive: string,
  childCtx: ReturnType<typeof createChildRuntimeContext>,
): Promise<void> {
  const mgr = getLocalTaskManager()

  // Check if task was cancelled before starting
  const task = mgr.getTask(taskId)
  if (!task || task.cancelRequested) {
    return
  }

  mgr.updateTask(taskId, t => ({ ...t, status: 'running' }))

  try {
    const result = await runOneTurn({
      prompt: directive,
      runtimeContext: childCtx,
      abortSignal: childCtx.abortController?.signal,
    })

    if (result.success) {
      mgr.updateTask(taskId, t => ({
        ...t,
        status: 'completed',
        resultSummary: result.assistantText.slice(0, 200),
        iterationCount: 1,
      }))
    } else {
      mgr.updateTask(taskId, t => ({
        ...t,
        status: 'failed',
        lastError: result.error ?? 'Unknown error',
      }))
    }
  } catch (err) {
    mgr.updateTask(taskId, t => ({
      ...t,
      status: 'failed',
      lastError: err instanceof Error ? err.message : String(err),
    }))
  }
}

export default { call }
