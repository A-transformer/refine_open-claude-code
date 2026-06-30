import type { LocalCommandCall } from '../../types/command.js'
import path from 'node:path'
import fs from 'node:fs'

export const call: LocalCommandCall = async (args, _context) => {
  const target = args.trim()
  if (!target) {
    return { type: 'text', value: `Current directory: ${process.cwd()}` }
  }

  const resolved = path.resolve(target)
  if (!fs.existsSync(resolved)) {
    return { type: 'text', value: `Directory does not exist: ${resolved}` }
  }
  if (!fs.statSync(resolved).isDirectory()) {
    return { type: 'text', value: `Not a directory: ${resolved}` }
  }

  try {
    process.chdir(resolved)
    return { type: 'text', value: `Changed directory to: ${resolved}` }
  } catch (err) {
    return {
      type: 'text',
      value: `Failed to change directory: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

export default { call }
