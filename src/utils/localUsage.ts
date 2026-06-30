// Local token usage estimation for GLM/local backends
// Since the local backend may not return Anthropic billing info,
// we estimate tokens from session logs.

export interface LocalUsageEstimate {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  turns: number
  estimatedContextWindow: number
}

// Rough token estimation: ~4 characters per token for English text
const CHARS_PER_TOKEN = 4

export function estimateTokens(text: string): number {
  if (!text) return 0
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

export function estimateUsageFromMessages(
  messages: Array<{ role: string; content: unknown }>,
): LocalUsageEstimate {
  let inputTokens = 0
  let outputTokens = 0

  for (const msg of messages) {
    const content =
      typeof msg.content === 'string'
        ? msg.content
        : JSON.stringify(msg.content ?? '')
    const tokens = estimateTokens(content)
    if (msg.role === 'user' || msg.role === 'system') {
      inputTokens += tokens
    } else if (msg.role === 'assistant') {
      outputTokens += tokens
    } else {
      inputTokens += tokens
    }
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    turns: messages.filter(m => m.role === 'user').length,
    estimatedContextWindow: inputTokens + outputTokens,
  }
}

export function formatUsageEstimate(usage: LocalUsageEstimate): string {
  return [
    'Local Usage Estimate (approximate)',
    `  Input tokens:  ~${usage.inputTokens.toLocaleString()}`,
    `  Output tokens: ~${usage.outputTokens.toLocaleString()}`,
    `  Total tokens:  ~${usage.totalTokens.toLocaleString()}`,
    `  Turns:         ${usage.turns}`,
    '',
    'Note: Token counts are estimated (~4 chars/token).',
    'Local GLM backend does not provide billing data.',
  ].join('\n')
}
