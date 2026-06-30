import { describe, test, expect, beforeEach } from 'bun:test'
import { resetLocalTaskManager } from '../src/services/localTaskManager/index.js'
import { resetLoopState } from '../src/commands/loop/loop.js'
import { resetGoalState } from '../src/commands/goal/goal.js'

describe('/local-status display fixes', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLoopState()
    resetGoalState()
  })

  test('/local-status does not produce duplicate section headers', async () => {
    process.env.ANTHROPIC_MODEL = 'test-model'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:9999'
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-test-secret-token-12345'

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.call('', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      const output = result.value

      // Should have exactly one section header
      const sectionHeaders = output.match(/=== .*Status ===/g) ?? []
      expect(sectionHeaders.length).toBe(1)
      expect(sectionHeaders[0]).toContain('Open Claude Code — Local Status')

      // Should NOT contain the old duplicate header
      expect(output).not.toContain('=== Local Status ===')
    }
  })

  test('/local-status does not leak token prefix', async () => {
    const secretToken = 'sk-NOT-A-REAL-TOKEN-abcdef123456'
    process.env.ANTHROPIC_AUTH_TOKEN = secretToken

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.call('', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      const output = result.value

      // Must not contain any portion of the token
      expect(output).not.toContain('sk-N')
      expect(output).not.toContain('NOT-A-REAL')
      expect(output).not.toContain(secretToken)
      expect(output).not.toContain('abcdef123456')

      // Should show only "configured (REDACTED)"
      expect(output).toContain('configured (REDACTED)')
    }
  })

  test('formatLocalStatus does not leak token prefix', async () => {
    const secretToken = 'sk-SECRET-PREFIX-token-xyz'
    process.env.ANTHROPIC_AUTH_TOKEN = secretToken
    process.env.ANTHROPIC_MODEL = 'test-model'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8888'

    const { formatLocalStatus } = await import('../src/utils/localStatus.js')
    const output = formatLocalStatus([])

    // Must not contain any portion of the token
    expect(output).not.toContain('sk-S')
    expect(output).not.toContain('SECRET')
    expect(output).not.toContain(secretToken)
    expect(output).not.toContain('xyz')

    // Should show only "configured (REDACTED)"
    expect(output).toContain('configured (REDACTED)')
  })

  test('formatLocalStatus shows (not set) when no token', async () => {
    delete process.env.ANTHROPIC_AUTH_TOKEN

    const { formatLocalStatus } = await import('../src/utils/localStatus.js')
    const output = formatLocalStatus([])

    expect(output).toContain('(not set)')
    expect(output).not.toContain('configured')
  })

  test('getLocalStatusInfo returns clean token status', async () => {
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-leaked-prefix-check-123456'

    const { getLocalStatusInfo } = await import('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])

    expect(info.tokenStatus).toBe('configured (REDACTED)')
    expect(info.tokenStatus).not.toContain('sk-')
    expect(info.tokenStatus).not.toContain('leaked')
  })
})
