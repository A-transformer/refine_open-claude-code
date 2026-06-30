import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
} from '../../services/localTaskManager/index.js'

const call: LocalCommandCall = async (_args, _context) => {
  const mgr = getLocalTaskManager()
  const activeTasks = mgr.listActiveTasks()

  return {
    type: 'text',
    value: [
      '/background is not supported in local GLM mode.',
      '',
      'This command requires Anthropic cloud background agents.',
      'Cloud background agents allow long-running tasks to continue',
      'on Anthropic servers after you close your terminal.',
      '',
      'For local alternatives, use:',
      '  /fork <directive> - create a local background task',
      '  /loop <prompt> - repeat a prompt with safeguards',
      '  /goal <condition> - iterate until goal is met',
      '  /tasks - view running background tasks',
      '',
      activeTasks.length > 0
        ? `Active local tasks: ${activeTasks.length}`
        : 'No active local tasks.',
    ].join('\n'),
  }
}

export default { call }
