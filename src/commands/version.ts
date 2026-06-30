import type { Command, LocalCommandCall } from '../types/command.js'

const LOCAL_VERSION = 'v0.1.0-local'

const call: LocalCommandCall = async () => {
  const macroVersion = typeof MACRO !== 'undefined' ? MACRO.VERSION : ''
  const buildTime = typeof MACRO !== 'undefined' ? MACRO.BUILD_TIME : ''
  // In local runtime, show "Open Claude Code" branding instead of upstream version
  const versionStr = macroVersion
    ? `Open Claude Code ${LOCAL_VERSION} (upstream ${macroVersion}${buildTime ? ', built ' + buildTime : ''})`
    : `Open Claude Code ${LOCAL_VERSION}`
  return {
    type: 'text',
    value: versionStr,
  }
}

const version = {
  type: 'local',
  name: 'version',
  description:
    'Print the version this session is running (not what autoupdate downloaded)',
  isEnabled: () => process.env.USER_TYPE === 'ant',
  supportsNonInteractive: true,
  load: () => Promise.resolve({ call }),
} satisfies Command

export default version
