// Local status utilities for /status and /cost integration
// Shows active loop, goal, tasks, and local usage estimate

import {
  getLocalTaskManager,
} from '../services/localTaskManager/index.js'
import {
  getLoopState,
  isLoopActive,
} from '../commands/loop/loop.js'
import {
  getGoalState,
  isGoalActive,
} from '../commands/goal/goal.js'
import {
  estimateUsageFromMessages,
  formatUsageEstimate,
  type LocalUsageEstimate,
} from './localUsage.js'
import { redactEnv } from './configRedaction.js'
import type { Message } from '../types/message.js'

export interface LocalStatusInfo {
  model: string
  baseUrl: string
  tokenStatus: string
  activeLoop: boolean
  activeGoal: boolean
  activeTaskCount: number
  loopSummary: string | null
  goalSummary: string | null
  taskSummary: string | null
  usage: LocalUsageEstimate | null
}

export function getLocalStatusInfo(
  messages: Message[] = [],
): LocalStatusInfo {
  const mgr = getLocalTaskManager()
  const activeTasks = mgr.listActiveTasks()

  const env: Record<string, string> = {}
  for (const key of [
    'ANTHROPIC_MODEL',
    'ANTHROPIC_BASE_URL',
  ]) {
    if (process.env[key]) env[key] = process.env[key]!
  }
  const redacted = redactEnv(env)

  // For auth token, show "configured (REDACTED)" when set, "(not set)" otherwise.
  // Never include any portion of the token value.
  const tokenConfigured = !!process.env.ANTHROPIC_AUTH_TOKEN

  const loopActive = isLoopActive()
  const goalActive = isGoalActive()

  const loopState = getLoopState()
  const goalState = getGoalState()

  return {
    model: redacted.ANTHROPIC_MODEL || '(not set)',
    baseUrl: redacted.ANTHROPIC_BASE_URL || '(not set)',
    tokenStatus: tokenConfigured
      ? 'configured (REDACTED)'
      : '(not set)',
    activeLoop: loopActive,
    activeGoal: goalActive,
    activeTaskCount: activeTasks.length,
    loopSummary: loopActive
      ? `Loop: iter ${loopState.currentIteration}/${loopState.maxIterations}` +
        (loopState.intervalMs ? `, ${loopState.intervalMs / 1000}s interval` : ', self-paced')
      : null,
    goalSummary: goalActive
      ? `Goal: iter ${goalState.currentIteration}/${goalState.maxIterations}` +
        (goalState.lastEvaluation
          ? `, ${goalState.lastEvaluation.complete ? 'complete' : 'incomplete'}`
          : '')
      : null,
    taskSummary: activeTasks.length > 0 ? mgr.getStatusSummary() : null,
    usage: messages.length > 0
      ? estimateUsageFromMessages(
          messages.map(m => ({
            role: (m as any).type === 'assistant' ? 'assistant' : 'user',
            content: (m as any).content,
          })),
        )
      : null,
  }
}

export function formatLocalStatus(messages: Message[] = []): string {
  const info = getLocalStatusInfo(messages)
  const lines: string[] = [
    '=== Local Status ===',
    `  Model: ${info.model}`,
    `  Base URL: ${info.baseUrl}`,
    `  Auth Token: ${info.tokenStatus}`,
    '',
  ]

  if (info.activeLoop) {
    lines.push(`  Active Loop: ${info.loopSummary}`)
  }
  if (info.activeGoal) {
    lines.push(`  Active Goal: ${info.goalSummary}`)
  }
  if (info.activeTaskCount > 0) {
    lines.push(`  Active Tasks: ${info.activeTaskCount}`)
    if (info.taskSummary) {
      for (const line of info.taskSummary.split('\n').slice(1)) {
        lines.push(`  ${line}`)
      }
    }
  }
  if (!info.activeLoop && !info.activeGoal && info.activeTaskCount === 0) {
    lines.push('  No active loops, goals, or tasks.')
  }

  if (info.usage) {
    lines.push('')
    lines.push(formatUsageEstimate(info.usage))
  }

  return lines.join('\n')
}
