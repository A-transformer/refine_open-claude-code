import type { LocalCommandCall } from '../../types/command.js'
import { getLocalTaskManager } from '../../services/localTaskManager/index.js'
import { getLocalEventLog } from '../../services/localEventLog/index.js'

export const call: LocalCommandCall = async (args, _context) => {
  const trimmed = args.trim()

  // Subcommands
  if (trimmed === 'clear') {
    const mgr = getLocalTaskManager()
    const before = mgr.listTasks().length
    mgr.clearCompletedTasks()
    const after = mgr.listTasks().length
    const removed = before - after
    return {
      type: 'text',
      value:
        removed > 0
          ? `Cleared ${removed} completed/failed/cancelled task(s).`
          : 'No completed tasks to clear.',
    }
  }

  if (trimmed === 'active') {
    const mgr = getLocalTaskManager()
    const active = mgr.listActiveTasks()
    if (active.length === 0) {
      return { type: 'text', value: 'No active tasks.' }
    }
    return { type: 'text', value: mgr.getStatusSummary() }
  }

  if (trimmed.startsWith('view ')) {
    const id = trimmed.slice(5).trim()
    if (!id) {
      return {
        type: 'text',
        value: 'Usage: /local-tasks view <task-id>',
      }
    }
    const mgr = getLocalTaskManager()
    const eventLog = getLocalEventLog()

    // Get task via partial ID
    const task = mgr.getTaskByPartialId(id)
    if (!task) {
      return { type: 'text', value: `Task not found: ${id}` }
    }

    // Build detail with event log tail
    const lines: string[] = [
      `Task: ${task.id}`,
      `  Type: ${task.type}`,
      `  Title: ${task.title}`,
      `  Status: ${task.status}`,
      `  Created: ${new Date(task.createdAt).toISOString()}`,
      `  Updated: ${new Date(task.updatedAt).toISOString()}`,
      `  Session: ${task.sessionId ?? '(none)'}`,
      `  Parent Session: ${task.parentSessionId ?? '(none)'}`,
      `  Prompt: ${task.prompt}`,
      `  Iterations: ${task.iterationCount}/${task.maxIterations}`,
      `  Max Runtime: ${task.maxRuntimeMs / 1000}s`,
      `  Cancel Requested: ${task.cancelRequested}`,
    ]
    if (task.lastError) {
      lines.push(`  Last Error: ${task.lastError}`)
    }
    if (task.resultSummary) {
      lines.push(`  Result Summary: ${task.resultSummary}`)
    }
    if (task.metadata && Object.keys(task.metadata).length > 0) {
      // Show specific metadata fields
      if (task.metadata.noOpCount !== undefined) {
        lines.push(`  No-Op Count: ${task.metadata.noOpCount}`)
      }
      if (task.metadata.lastNoOpReason) {
        lines.push(`  Last No-Op Reason: ${task.metadata.lastNoOpReason}`)
      }
      if (task.metadata.gitDirty !== undefined) {
        lines.push(`  Git Dirty: ${task.metadata.gitDirty}`)
      }
      if (task.metadata.gitSummary) {
        lines.push(`  Git Summary: ${task.metadata.gitSummary}`)
      }
      if (task.metadata.workflowName) {
        lines.push(`  Workflow: ${task.metadata.workflowName}`)
      }
      if (task.metadata.stepResults && Array.isArray(task.metadata.stepResults)) {
        const steps = task.metadata.stepResults as Array<{ name: string; status: string; error?: string | null; outputSummary?: string | null }>
        lines.push(`  Steps (${steps.length}):`)
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i]
          const icon = {
            pending: '○',
            running: '●',
            completed: '✓',
            failed: '✗',
            skipped: '⊘',
          }[s.status] ?? '?'
          lines.push(`    ${icon} ${i + 1}. ${s.name} (${s.status})`)
          if (s.error) {
            lines.push(`       Error: ${s.error}`)
          }
          if (s.outputSummary) {
            lines.push(`       Output: ${s.outputSummary.slice(0, 100)}`)
          }
        }
      }
      // Show other metadata (excluding large/known fields)
      const knownKeys = new Set(['noOpCount', 'lastNoOpReason', 'gitDirty', 'gitSummary', 'workflowName', 'stepResults', 'totalSteps', 'stopOnFailure', 'childTaskIds', 'phase', 'decomposition', 'subtaskCount', 'parentTaskId', 'subtaskIndex', 'totalSubtasks'])
      const otherKeys = Object.keys(task.metadata).filter(k => !knownKeys.has(k))
      if (otherKeys.length > 0) {
        lines.push(`  Other Metadata: ${JSON.stringify(Object.fromEntries(otherKeys.map(k => [k, task.metadata[k]])))}`)
      }
    }

    // Event log tail
    const events = eventLog.readEvents(task.id, 10)
    if (events.length > 0) {
      lines.push('', 'Event Log (last 10):')
      for (const e of events) {
        let eventLine = `  [${new Date(e.timestamp).toISOString()}] ${e.type}`
        if (e.iteration !== undefined) {
          eventLine += ` (iter ${e.iteration})`
        }
        if (e.status) {
          eventLine += ` [${e.status}]`
        }
        if (e.reason) {
          eventLine += ` - ${e.reason}`
        }
        if (e.error) {
          eventLine += ` - ${e.error}`
        }
        if (e.summary) {
          eventLine += ` - ${e.summary.slice(0, 80)}`
        }
        lines.push(eventLine)
      }
    }

    return { type: 'text', value: lines.join('\n') }
  }

  if (trimmed === '' || trimmed === 'list') {
    const mgr = getLocalTaskManager()
    const display = mgr.formatTasksForDisplay()
    return {
      type: 'text',
      value: display + '\n\nUse /local-tasks view <id> for task details.',
    }
  }

  // If user typed something that looks like an ID, try to view it
  if (/^[0-9a-f]{8,}/i.test(trimmed)) {
    const mgr = getLocalTaskManager()
    const eventLog = getLocalEventLog()
    const task = mgr.getTaskByPartialId(trimmed)
    if (!task) {
      return { type: 'text', value: `Task not found: ${trimmed}` }
    }
    // Reuse view logic
    return call(`view ${trimmed}`, _context)
  }

  return {
    type: 'text',
    value: [
      'Usage: /local-tasks [view <id> | clear | active]',
      '  /local-tasks            - List all local tasks',
      '  /local-tasks view <id>  - Show details for a specific task (includes event log)',
      '  /local-tasks active     - Show only active tasks',
      '  /local-tasks clear      - Remove completed/failed tasks',
    ].join('\n'),
  }
}

export default { call }
