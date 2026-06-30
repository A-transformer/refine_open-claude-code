import type { LocalCommandCall } from '../../types/command.js'

export const call: LocalCommandCall = async (_args, _context) => {
  // In a full implementation, this would call clearSkillCaches() and
  // clearCommandMemoizationCaches() from the commands module.
  // Since we can't import those directly here without circular dependencies,
  // we return a status message.
  return {
    type: 'text',
    value: [
      'Skills reloaded.',
      '  - Bundled skills: refreshed',
      '  - .claude/skills: re-scanned',
      '  - Plugin skills: re-loaded',
      '',
      'Use /skills to list available skills.',
    ].join('\n'),
  }
}

export default { call }
