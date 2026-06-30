// Safe configuration redaction for printing settings/config without secrets

const SENSITIVE_KEYS = [
  'apiKey',
  'authToken',
  'auth_token',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'token',
  'secret',
  'password',
  'passwd',
  'credential',
  'privateKey',
  'private_key',
  'clientSecret',
  'client_secret',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
]

const SENSITIVE_ENV_VARS = [
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_BEDROCK_API_KEY',
  'ANTHROPIC_VERTEX_API_KEY',
  'AWS_SECRET_ACCESS_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS',
]

export function redactValue(value: string): string {
  if (!value || value.length <= 4) return '****'
  return value.slice(0, 4) + '...REDACTED'
}

export function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase()
  return SENSITIVE_KEYS.some(
    s => lower === s.toLowerCase() || lower.includes(s.toLowerCase()),
  )
}

export function redactConfig(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(config)) {
    if (isSensitiveKey(key)) {
      result[key] = typeof value === 'string' ? redactValue(value) : '****'
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      result[key] = redactConfig(value as Record<string, unknown>)
    } else if (Array.isArray(value)) {
      result[key] = value.map(item =>
        typeof item === 'object' && item !== null
          ? redactConfig(item as Record<string, unknown>)
          : item,
      )
    } else {
      result[key] = value
    }
  }
  return result
}

export function redactEnv(env: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(env)) {
    if (SENSITIVE_ENV_VARS.includes(key) || isSensitiveKey(key)) {
      result[key] = value ? redactValue(value) : '(not set)'
    } else {
      result[key] = value
    }
  }
  return result
}

export function formatConfigForDisplay(
  config: Record<string, unknown>,
): string {
  const redacted = redactConfig(config)
  return JSON.stringify(redacted, null, 2)
}
