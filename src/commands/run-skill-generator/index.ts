import type { Command } from '../../commands.js'

const runSkillGenerator = {
  type: 'local',
  name: 'run-skill-generator',
  description:
    'Analyze project and generate a run skill under .claude/skills/run-<name>/SKILL.md',
  supportsNonInteractive: true,
  load: () => import('./run-skill-generator.js'),
} satisfies Command

export default runSkillGenerator
