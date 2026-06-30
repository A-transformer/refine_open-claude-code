import { formatTotalCost } from '../../cost-tracker.js'
import { currentLimits } from '../../services/claudeAiLimits.js'
import type { LocalCommandCall } from '../../types/command.js'
import { isClaudeAISubscriber } from '../../utils/auth.js'
import { getLocalTaskManager } from '../../services/localTaskManager/index.js'
import { formatUsageEstimate, estimateUsageFromMessages } from '../../utils/localUsage.js'

export const call: LocalCommandCall = async (_args, _context) => {
  if (isClaudeAISubscriber()) {
    let value: string

    if (currentLimits.isUsingOverage) {
      value =
        'You are currently using your overages to power your Claude Code usage. We will automatically switch you back to your subscription rate limits when they reset'
    } else {
      value =
        'You are currently using your subscription to power your Claude Code usage'
    }

    if (process.env.USER_TYPE === 'ant') {
      value += `\n\n[ANT-ONLY] Showing cost anyway:\n ${formatTotalCost()}`
    }
    return { type: 'text', value }
  }

  // Local GLM mode: show approximate usage instead of dollar billing
  const mgr = getLocalTaskManager()
  const taskSummary = mgr.getStatusSummary()

  // If we have context with messages, estimate usage
  const messages = _context as any
  if (messages && Array.isArray((messages as any).messages)) {
    const usage = estimateUsageFromMessages(
      (messages as any).messages.map((m: any) => ({
        role: m.type === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    )
    let result = formatUsageEstimate(usage)
    if (taskSummary) {
      result += '\n\n' + taskSummary
    }
    return { type: 'text', value: result }
  }

  // Fallback: just show task summary
  let result = formatTotalCost()
  if (taskSummary) {
    result += '\n\n' + taskSummary
  }
  return { type: 'text', value: result }
}
