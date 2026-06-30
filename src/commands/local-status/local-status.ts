import type { LocalCommandCall } from '../../types/command.js'
import { getLocalTaskManager } from '../../services/localTaskManager/index.js'
import { isLoopActive, getLoopState } from '../loop/loop.js'
import { isGoalActive, getGoalState } from '../goal/goal.js'

export const call: LocalCommandCall = async (_args, _context) => {
  const lines: string[] = []

  // Core environment info
  const cwd = process.cwd()
  const model = process.env.ANTHROPIC_MODEL ?? '(not set)'
  const baseUrl = process.env.ANTHROPIC_BASE_URL ?? '(not set)'
  const tokenConfigured = !!process.env.ANTHROPIC_AUTH_TOKEN
  const tokenStatus = tokenConfigured ? 'configured (REDACTED)' : '(not set)'

  lines.push('=== Open Claude Code — Local Status ===')
  lines.push(`  cwd: ${cwd}`)
  lines.push(`  Model: ${model}`)
  lines.push(`  Base URL: ${baseUrl}`)
  lines.push(`  Auth Token: ${tokenStatus}`)
  lines.push('')

  // Loop status
  if (isLoopActive()) {
    const ls = getLoopState()
    const intervalStr = ls.intervalMs ? `${ls.intervalMs / 1000}s interval` : 'self-paced'
    lines.push(`  Active Loop: ${intervalStr}, iter ${ls.currentIteration}/${ls.maxIterations}`)
    if (ls.taskId) {
      lines.push(`    Task ID: ${ls.taskId}`)
    }
  }

  // Goal status
  if (isGoalActive()) {
    const gs = getGoalState()
    lines.push(`  Active Goal: iter ${gs.currentIteration}/${gs.maxIterations}`)
    if (gs.taskId) {
      lines.push(`    Task ID: ${gs.taskId}`)
    }
  }

  // Local task counts
  const mgr = getLocalTaskManager()
  const counts = mgr.getPersistedTaskCounts()
  lines.push(`  Local Tasks: ${counts.total} total (${counts.active} active, ${counts.completed} completed, ${counts.failed} failed, ${counts.cancelled} cancelled)`)

  if (counts.active > 0) {
    const summary = mgr.getStatusSummary()
    if (summary) {
      for (const line of summary.split('\n').slice(1)) {
        lines.push(`    ${line}`)
      }
    }
  }

  if (!isLoopActive() && !isGoalActive() && counts.active === 0) {
    lines.push('  No active loops, goals, or tasks.')
  }

  return { type: 'text', value: lines.join('\n') }
}

export default { call }
