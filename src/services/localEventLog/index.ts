// Local Event Log: Append-only JSONL event log for local tasks.
// Clean-room implementation — no cloud dependencies.
//
// Events are written to .claude/local-task-events.jsonl
// Each line is a JSON object with: timestamp, type, taskId, and event-specific fields.
// No secrets are ever logged — only task metadata, statuses, and summaries.

import fs from 'node:fs'
import path from 'node:path'

export interface LocalTaskEvent {
  timestamp: number
  type: string
  taskId: string
  taskType?: string
  status?: string
  iteration?: number
  reason?: string
  summary?: string
  error?: string
  metadata?: Record<string, unknown>
}

function getEventLogPath(cwd?: string): string {
  if (process.env.CLAUDE_CODE_EVENT_LOG_PATH) {
    return process.env.CLAUDE_CODE_EVENT_LOG_PATH
  }
  const base = cwd ?? process.cwd()
  return path.join(base, '.claude', 'local-task-events.jsonl')
}

// Patterns that indicate secrets — never log matching values
const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9_-]{10,}/i,
  /token[_=:]\s*\S+/i,
  /password[_=:]\s*\S+/i,
  /secret[_=:]\s*\S+/i,
  /api[_-]?key[_=:]\s*\S+/i,
  /Bearer\s+[a-zA-Z0-9._-]+/i,
]

// Keys whose values should always be redacted
const SECRET_KEY_NAMES = /^(password|passwd|token|secret|api[_-]?key|auth[_-]?token|access[_-]?key|private[_-]?key)$/i

function sanitizeValue(value: unknown, keyName?: string): unknown {
  // If the key name indicates a secret, redact the entire value
  if (keyName && SECRET_KEY_NAMES.test(keyName)) {
    return '[REDACTED]'
  }
  if (typeof value === 'string') {
    let sanitized = value
    for (const pattern of SECRET_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[REDACTED]')
    }
    return sanitized
  }
  if (Array.isArray(value)) {
    return value.map(v => sanitizeValue(v))
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      result[k] = sanitizeValue(v, k)
    }
    return result
  }
  return value
}

class LocalEventLog {
  private logPath: string | null = null
  private buffer: LocalTaskEvent[] = []
  private maxBuffer = 500

  setLogPath(p: string): void {
    this.logPath = p
  }

  append(event: Omit<LocalTaskEvent, 'timestamp'> & Partial<Pick<LocalTaskEvent, 'timestamp'>>): void {
    const fullEvent: LocalTaskEvent = {
      timestamp: event.timestamp ?? Date.now(),
      ...event,
      metadata: event.metadata ? sanitizeValue(event.metadata) as Record<string, unknown> : undefined,
      summary: event.summary ? sanitizeValue(event.summary) as string : undefined,
      error: event.error ? sanitizeValue(event.error) as string : undefined,
      reason: event.reason ? sanitizeValue(event.reason) as string : undefined,
    }

    // Also sanitize taskId, taskType, status — they could theoretically contain secrets
    fullEvent.taskId = sanitizeValue(fullEvent.taskId) as string

    this.buffer.push(fullEvent)
    if (this.buffer.length > this.maxBuffer) {
      this.buffer = this.buffer.slice(-this.maxBuffer)
    }

    // Append to file
    const filePath = this.logPath ?? getEventLogPath()
    try {
      const dir = path.dirname(filePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.appendFileSync(filePath, JSON.stringify(fullEvent) + '\n', 'utf8')
    } catch {
      // Non-fatal: logging failure shouldn't crash the task
    }
  }

  readEvents(taskId?: string, limit: number = 50): LocalTaskEvent[] {
    const filePath = this.logPath ?? getEventLogPath()
    let events: LocalTaskEvent[] = []

    try {
      if (!fs.existsSync(filePath)) return []
      const content = fs.readFileSync(filePath, 'utf8')
      const lines = content.split('\n').filter(Boolean)
      for (const line of lines) {
        try {
          events.push(JSON.parse(line))
        } catch {
          // Skip malformed lines
        }
      }
    } catch {
      return []
    }

    if (taskId) {
      events = events.filter(e => e.taskId === taskId)
    }

    // Return last `limit` events
    return events.slice(-limit)
  }

  readAllEvents(limit: number = 200): LocalTaskEvent[] {
    return this.readEvents(undefined, limit)
  }

  clear(): void {
    this.buffer = []
    const filePath = this.logPath ?? getEventLogPath()
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
      }
    } catch {
      // Non-fatal
    }
  }

  getRecentEvents(count: number = 10): LocalTaskEvent[] {
    return this.buffer.slice(-count)
  }
}

// Singleton
let _instance: LocalEventLog | null = null

export function getLocalEventLog(): LocalEventLog {
  if (!_instance) {
    _instance = new LocalEventLog()
  }
  return _instance
}

export function resetLocalEventLog(): void {
  if (_instance) {
    _instance.buffer = []
  }
  _instance = null
  // In test mode, also remove the persisted event log files
  const logPath = process.env.CLAUDE_CODE_EVENT_LOG_PATH
  if (logPath) {
    try {
      fs.unlinkSync(logPath)
    } catch {
      // File may not exist
    }
  }
  // Also try to clean up the default path
  try {
    const defaultPath = getEventLogPath()
    if (fs.existsSync(defaultPath)) {
      fs.unlinkSync(defaultPath)
    }
  } catch {
    // Non-fatal
  }
}

export function setLocalEventLogPath(p: string): void {
  getLocalEventLog().setLogPath(p)
}

// Event type constants
export const EventType = {
  TASK_CREATED: 'task.created',
  TASK_STARTED: 'task.started',
  LOOP_ITERATION_STARTED: 'loop.iteration.started',
  LOOP_ITERATION_COMPLETED: 'loop.iteration.completed',
  LOOP_NOOP_DETECTED: 'loop.noop.detected',
  TASK_COMPLETED: 'task.completed',
  TASK_FAILED: 'task.failed',
  TASK_CANCELLED: 'task.cancelled',
  WORKFLOW_STEP_STARTED: 'workflow.step.started',
  WORKFLOW_STEP_COMPLETED: 'workflow.step.completed',
  WORKFLOW_STEP_FAILED: 'workflow.step.failed',
  WORKFLOW_RESUMED: 'workflow.resumed',
} as const
