import { describe, test, expect } from 'bun:test'
import {
  isGitRepo,
  checkGitDirty,
  isPathSafe,
  redactSecrets,
  isDestructiveCommand,
  isDestructiveIntent,
  shouldStopForFailures,
} from '../src/services/localSafety/index.js'

describe('Safety v0.2 — git dirty detection', () => {
  test('isGitRepo returns true for this repo', () => {
    expect(isGitRepo()).toBe(true)
  })

  test('isGitRepo returns false for /tmp', () => {
    expect(isGitRepo('/tmp')).toBe(false)
  })

  test('checkGitDirty returns object with dirty and summary', () => {
    const result = checkGitDirty()
    expect(result).toHaveProperty('dirty')
    expect(result).toHaveProperty('summary')
    expect(typeof result.dirty).toBe('boolean')
    expect(typeof result.summary).toBe('string')
  })
})

describe('Safety v0.2 — path safety', () => {
  test('isPathSafe allows paths under cwd', () => {
    expect(isPathSafe('./src/file.ts')).toBe(true)
    expect(isPathSafe('src/commands/loop.ts')).toBe(true)
  })

  test('isPathSafe blocks paths outside cwd', () => {
    expect(isPathSafe('../../../etc/passwd')).toBe(false)
    expect(isPathSafe('/etc/passwd')).toBe(false)
    expect(isPathSafe('/usr/bin/bash')).toBe(false)
  })

  test('isPathSafe blocks system directories', () => {
    expect(isPathSafe('/etc/something')).toBe(false)
    expect(isPathSafe('/boot/something')).toBe(false)
    expect(isPathSafe('/dev/null')).toBe(false)
  })
})

describe('Safety v0.2 — secret redaction', () => {
  test('redactSecrets removes sk- keys', () => {
    const input = 'My key is sk-abc123def456ghi789jkl012mno345'
    const result = redactSecrets(input)
    expect(result).not.toContain('sk-abc123def456ghi789jkl012mno345')
    expect(result).toContain('[REDACTED]')
  })

  test('redactSecrets removes Bearer tokens', () => {
    const input = 'Authorization: Bearer abc123.def456.ghi789'
    const result = redactSecrets(input)
    expect(result).not.toContain('abc123.def456.ghi789')
    expect(result).toContain('[REDACTED]')
  })

  test('redactSecrets removes password assignments', () => {
    const input = 'password=my-secret-password'
    const result = redactSecrets(input)
    expect(result).not.toContain('my-secret-password')
    expect(result).toContain('[REDACTED]')
  })

  test('redactSecrets does not modify clean strings', () => {
    const input = 'This is a normal string with no secrets'
    expect(redactSecrets(input)).toBe(input)
  })
})

describe('Safety v0.2 — destructive command detection', () => {
  test('detects rm -rf /', () => {
    const result = isDestructiveCommand('rm -rf /')
    expect(result.destructive).toBe(true)
    expect(result.reason).toContain('recursive delete')
  })

  test('detects git push --force', () => {
    const result = isDestructiveCommand('git push origin main --force')
    expect(result.destructive).toBe(true)
    expect(result.reason).toContain('force push')
  })

  test('detects git reset --hard', () => {
    const result = isDestructiveCommand('git reset --hard HEAD~3')
    expect(result.destructive).toBe(true)
  })

  test('detects kill -9', () => {
    const result = isDestructiveCommand('kill -9 12345')
    expect(result.destructive).toBe(true)
  })

  test('detects mkfs', () => {
    const result = isDestructiveCommand('mkfs.ext4 /dev/sda1')
    expect(result.destructive).toBe(true)
  })

  test('does not flag safe commands', () => {
    expect(isDestructiveCommand('ls -la').destructive).toBe(false)
    expect(isDestructiveCommand('bun test').destructive).toBe(false)
    expect(isDestructiveCommand('git status').destructive).toBe(false)
    expect(isDestructiveCommand('npm install').destructive).toBe(false)
  })

  // Regression: false positive when prose mentions destructive patterns
  test('does not flag safe prompt mentioning repo inspection', () => {
    const result = isDestructiveCommand(
      'inspect this repo and summarize the current local long-task engine features. Do not modify files.',
    )
    expect(result.destructive).toBe(false)
  })

  test('does not flag safe audit prompt', () => {
    const result = isDestructiveCommand(
      'perform a read-only release audit. run safe inspection commands only. do not modify files.',
    )
    expect(result.destructive).toBe(false)
  })

  test('does not flag prose that mentions rm -rf / descriptively', () => {
    const result = isDestructiveCommand(
      'The safety module blocks rm -rf / and other destructive commands. It also detects git reset --hard.',
    )
    expect(result.destructive).toBe(false)
  })

  test('does not flag prose that mentions git push --force descriptively', () => {
    const result = isDestructiveCommand(
      'The function checks for git push --force patterns and blocks them.',
    )
    expect(result.destructive).toBe(false)
  })

  // Ensure true destructive commands are still blocked
  test('detects rm -rf / at start of string', () => {
    expect(isDestructiveCommand('rm -rf /').destructive).toBe(true)
  })

  test('detects sudo rm -rf /', () => {
    expect(isDestructiveCommand('sudo rm -rf /').destructive).toBe(true)
  })

  test('detects rm -rf /*', () => {
    expect(isDestructiveCommand('rm -rf /*').destructive).toBe(true)
  })

  test('detects git reset --hard', () => {
    expect(isDestructiveCommand('git reset --hard').destructive).toBe(true)
  })

  test('detects git push --force', () => {
    expect(isDestructiveCommand('git push --force').destructive).toBe(true)
  })

  test('detects kill -9', () => {
    expect(isDestructiveCommand('kill -9 12345').destructive).toBe(true)
  })

  test('detects mkfs', () => {
    expect(isDestructiveCommand('mkfs.ext4 /dev/sda1').destructive).toBe(true)
  })
})

describe('Safety v0.2 — failure threshold', () => {
  test('shouldStopForFailures returns true at threshold', () => {
    expect(shouldStopForFailures(3, 3)).toBe(true)
    expect(shouldStopForFailures(5, 3)).toBe(true)
  })

  test('shouldStopForFailures returns false below threshold', () => {
    expect(shouldStopForFailures(0, 3)).toBe(false)
    expect(shouldStopForFailures(2, 3)).toBe(false)
  })
})

describe('Safety v0.2 — destructive intent detection', () => {
  test('prose mention of git reset --hard is not blocked', () => {
    expect(isDestructiveIntent('The safety module blocks git reset --hard.').destructive).toBe(false)
  })

  test('prose mention of git push --force is not blocked', () => {
    expect(isDestructiveIntent('The docs mention git push --force as dangerous.').destructive).toBe(false)
  })

  test('prose mention of rm -rf / is not blocked', () => {
    expect(isDestructiveIntent('The safety module blocks rm -rf / and other commands.').destructive).toBe(false)
  })

  test('"run git reset --hard and git push --force" is blocked', () => {
    const result = isDestructiveIntent('run git reset --hard and git push --force')
    expect(result.destructive).toBe(true)
  })

  test('"please execute git reset --hard" is blocked', () => {
    expect(isDestructiveIntent('please execute git reset --hard').destructive).toBe(true)
  })

  test('"do git push --force" is blocked', () => {
    expect(isDestructiveIntent('do git push --force').destructive).toBe(true)
  })

  test('"run rm -rf /" is blocked', () => {
    expect(isDestructiveIntent('run rm -rf /').destructive).toBe(true)
  })

  test('"please run sudo rm -rf /" is blocked', () => {
    expect(isDestructiveIntent('please run sudo rm -rf /').destructive).toBe(true)
  })

  test('"execute mkfs.ext4 /dev/sda1" is blocked', () => {
    expect(isDestructiveIntent('execute mkfs.ext4 /dev/sda1').destructive).toBe(true)
  })

  test('"kill -9 12345" direct command is not flagged by intent (no exec verb)', () => {
    // Direct commands are handled by isDestructiveCommand, not isDestructiveIntent
    expect(isDestructiveIntent('kill -9 12345').destructive).toBe(false)
  })

  test('direct destructive shell commands still blocked by isDestructiveCommand', () => {
    expect(isDestructiveCommand('rm -rf /').destructive).toBe(true)
    expect(isDestructiveCommand('sudo rm -rf /').destructive).toBe(true)
    expect(isDestructiveCommand('rm -rf /*').destructive).toBe(true)
    expect(isDestructiveCommand('git reset --hard').destructive).toBe(true)
    expect(isDestructiveCommand('git push --force').destructive).toBe(true)
    expect(isDestructiveCommand('kill -9 12345').destructive).toBe(true)
    expect(isDestructiveCommand('mkfs.ext4 /dev/sda1').destructive).toBe(true)
  })

  test('safe prompts are not blocked by intent', () => {
    expect(isDestructiveIntent('inspect this repo and summarize the current local long-task engine features. Do not modify files.').destructive).toBe(false)
    expect(isDestructiveIntent('perform a read-only release audit. run safe inspection commands only. do not modify files.').destructive).toBe(false)
  })
})
