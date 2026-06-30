import { describe, test, expect } from 'bun:test'
import {
  redactValue,
  isSensitiveKey,
  redactConfig,
  redactEnv,
  formatConfigForDisplay,
} from '../src/utils/configRedaction.js'

describe('redactValue', () => {
  test('redacts long values', () => {
    const result = redactValue('sk-abc123def456')
    expect(result).toContain('REDACTED')
    expect(result).not.toContain('abc123')
  })

  test('fully redacts short values', () => {
    expect(redactValue('ab')).toBe('****')
    expect(redactValue('')).toBe('****')
  })
})

describe('isSensitiveKey', () => {
  test('detects API keys', () => {
    expect(isSensitiveKey('apiKey')).toBe(true)
    expect(isSensitiveKey('ANTHROPIC_API_KEY')).toBe(true)
    expect(isSensitiveKey('authToken')).toBe(true)
  })

  test('detects tokens', () => {
    expect(isSensitiveKey('token')).toBe(true)
    expect(isSensitiveKey('accessToken')).toBe(true)
  })

  test('detects passwords', () => {
    expect(isSensitiveKey('password')).toBe(true)
    expect(isSensitiveKey('passwd')).toBe(true)
  })

  test('does not flag non-sensitive keys', () => {
    expect(isSensitiveKey('model')).toBe(false)
    expect(isSensitiveKey('baseUrl')).toBe(false)
    expect(isSensitiveKey('effort')).toBe(false)
  })
})

describe('redactConfig', () => {
  test('redacts sensitive values', () => {
    const config = {
      model: 'GLM-5.2',
      apiKey: 'sk-secret-key-12345',
      nested: {
        token: 'secret-token',
        name: 'test',
      },
    }
    const result = redactConfig(config)
    expect(result.model).toBe('GLM-5.2')
    expect(result.apiKey).not.toBe('sk-secret-key-12345')
    expect(String(result.apiKey)).toContain('REDACTED')
    expect(result.nested.token).not.toBe('secret-token')
    expect(result.nested.name).toBe('test')
  })

  test('handles arrays', () => {
    const config = {
      items: [{ key: 'safe' }, { apiKey: 'secret123456' }],
    }
    const result = redactConfig(config)
    expect(result.items[0].key).toBe('safe')
    expect(String(result.items[1].apiKey)).toContain('REDACTED')
  })
})

describe('redactEnv', () => {
  test('redacts sensitive env vars', () => {
    const env = {
      ANTHROPIC_AUTH_TOKEN: 'sk-secret-token-12345',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:8082',
      ANTHROPIC_MODEL: 'GLM-5.2',
    }
    const result = redactEnv(env)
    expect(result.ANTHROPIC_BASE_URL).toBe('http://127.0.0.1:8082')
    expect(result.ANTHROPIC_MODEL).toBe('GLM-5.2')
    expect(result.ANTHROPIC_AUTH_TOKEN).not.toContain('secret-token')
  })
})

describe('formatConfigForDisplay', () => {
  test('produces redacted JSON', () => {
    const config = {
      model: 'GLM-5.2',
      apiKey: 'sk-very-secret-key-123456789',
    }
    const formatted = formatConfigForDisplay(config)
    expect(formatted).toContain('GLM-5.2')
    expect(formatted).not.toContain('very-secret-key')
    expect(formatted).toContain('REDACTED')
  })
})
