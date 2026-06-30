import type { LocalCommandCall } from '../../types/command.js'

export const call: LocalCommandCall = async (args, _context) => {
  const arg = args.trim().toLowerCase()
  
  if (arg === 'on' || arg === 'true' || arg === '1') {
    process.env.CLAUDE_CODE_DEBUG = '1'
    return { type: 'text', value: 'Debug mode: ON' }
  }
  if (arg === 'off' || arg === 'false' || arg === '0') {
    delete process.env.CLAUDE_CODE_DEBUG
    return { type: 'text', value: 'Debug mode: OFF' }
  }
  
  // Toggle
  const current = process.env.CLAUDE_CODE_DEBUG === '1'
  if (current) {
    delete process.env.CLAUDE_CODE_DEBUG
    return { type: 'text', value: 'Debug mode: OFF' }
  } else {
    process.env.CLAUDE_CODE_DEBUG = '1'
    return { type: 'text', value: 'Debug mode: ON' }
  }
}

export default { call }
