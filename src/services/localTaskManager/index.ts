// Local TaskManager for loop, goal, fork, batch, and workflow tasks.
// Clean-room implementation — does not depend on cloud infrastructure.
// Tasks persist to .claude/local-tasks.json for resume across sessions.

import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export type LocalTaskType =
  | 'loop'
  | 'goal'
  | 'fork'
  | 'batch'
  | 'bash'
  | 'workflow'
  | 'background'

export type LocalTaskStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface LocalTask {
  id: string
  type: LocalTaskType
  title: string
  status: LocalTaskStatus
  createdAt: number
  updatedAt: number
  sessionId: string | null
  parentSessionId: string | null
  prompt: string
  iterationCount: number
  maxIterations: number
  maxRuntimeMs: number
  cancelRequested: boolean
  lastError: string | null
  resultSummary: string | null
  metadata: Record<string, unknown>
}

// Safe fields to persist — no secrets, no raw responses
const PERSIST_FIELDS: (keyof LocalTask)[] = [
  'id', 'type', 'title', 'status', 'createdAt', 'updatedAt',
  'sessionId', 'parentSessionId', 'prompt', 'iterationCount',
  'maxIterations', 'maxRuntimeMs', 'cancelRequested',
  'lastError', 'resultSummary', 'metadata',
]

// Fields that could contain secrets — never persist these
const NEVER_PERSIST: (keyof LocalTask)[] = []

function getTaskFilePath(cwd?: string): string {
  // Allow override via env var (used by tests for isolation)
  if (process.env.CLAUDE_CODE_TASK_STORE_PATH) {
    return process.env.CLAUDE_CODE_TASK_STORE_PATH
  }
  const base = cwd ?? process.cwd()
  return path.join(base, '.claude', 'local-tasks.json')
}

function sanitizeTaskForPersistence(task: LocalTask): Record<string, unknown> {
  const safe: Record<string, unknown> = {}
  for (const field of PERSIST_FIELDS) {
    if (NEVER_PERSIST.includes(field)) continue
    const value = task[field]
    // Deep clone metadata to avoid mutation
    if (field === 'metadata' && typeof value === 'object' && value !== null) {
      safe[field] = JSON.parse(JSON.stringify(value))
    } else {
      safe[field] = value
    }
  }
  return safe
}

class LocalTaskManager {
  private tasks: Map<string, LocalTask> = new Map()
  private persistencePath: string | null = null
  private loaded: boolean = false

  setPersistencePath(p: string): void {
    this.persistencePath = p
  }

  loadPersistedTasks(cwd?: string): void {
    if (this.loaded) return
    this.loaded = true
    const filePath = this.persistencePath ?? getTaskFilePath(cwd)
    try {
      if (!fs.existsSync(filePath)) return
      const content = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(content)
      if (!Array.isArray(parsed)) return
      for (const item of parsed) {
        if (!item.id || !item.type) continue
        // Validate task shape
        const task: LocalTask = {
          id: item.id,
          type: item.type,
          title: item.title ?? '',
          status: item.status ?? 'queued',
          createdAt: item.createdAt ?? Date.now(),
          updatedAt: item.updatedAt ?? Date.now(),
          sessionId: item.sessionId ?? null,
          parentSessionId: item.parentSessionId ?? null,
          prompt: item.prompt ?? '',
          iterationCount: item.iterationCount ?? 0,
          maxIterations: item.maxIterations ?? 10,
          maxRuntimeMs: item.maxRuntimeMs ?? 30 * 60 * 1000,
          cancelRequested: item.cancelRequested ?? false,
          lastError: item.lastError ?? null,
          resultSummary: item.resultSummary ?? null,
          metadata: item.metadata ?? {},
        }
        this.tasks.set(task.id, task)
      }
    } catch {
      // Corrupt or missing file — start fresh
    }
  }

  persistTasks(): void {
    const filePath = this.persistencePath ?? getTaskFilePath()
    try {
      const dir = path.dirname(filePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const tasksArray = Array.from(this.tasks.values()).map(sanitizeTaskForPersistence)
      const content = JSON.stringify(tasksArray, null, 2)
      fs.writeFileSync(filePath, content, 'utf8')
    } catch {
      // Non-fatal: persistence failure shouldn't crash the manager
    }
  }

  createTask(input: CreateTaskInput): LocalTask {
    const now = Date.now()
    const task: LocalTask = {
      id: randomUUID(),
      type: input.type,
      title: input.title,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
      sessionId: input.sessionId ?? null,
      parentSessionId: input.parentSessionId ?? null,
      prompt: input.prompt,
      iterationCount: 0,
      maxIterations: input.maxIterations ?? 10,
      maxRuntimeMs: input.maxRuntimeMs ?? 30 * 60 * 1000,
      cancelRequested: false,
      lastError: null,
      resultSummary: null,
      metadata: input.metadata ?? {},
    }
    this.tasks.set(task.id, task)
    this.persistTasks()
    return { ...task }
  }

  updateTask(
    id: string,
    updater: (prev: LocalTask) => LocalTask,
  ): LocalTask | null {
    const existing = this.tasks.get(id)
    if (!existing) return null
    const updated = { ...updater(existing), updatedAt: Date.now() }
    this.tasks.set(id, updated)
    this.persistTasks()
    return { ...updated }
  }

  getTask(id: string): LocalTask | null {
    const task = this.tasks.get(id)
    return task ? { ...task } : null
  }

  // Support partial ID match (first 8 chars)
  getTaskByPartialId(partialId: string): LocalTask | null {
    // First try exact match
    const exact = this.tasks.get(partialId)
    if (exact) return { ...exact }
    // Try prefix match
    for (const [id, task] of this.tasks) {
      if (id.startsWith(partialId)) {
        return { ...task }
      }
    }
    return null
  }

  listTasks(filter?: {
    type?: LocalTaskType
    status?: LocalTaskStatus
  }): LocalTask[] {
    let result = Array.from(this.tasks.values())
    if (filter?.type) {
      result = result.filter(t => t.type === filter.type)
    }
    if (filter?.status) {
      result = result.filter(t => t.status === filter.status)
    }
    return result.map(t => ({ ...t }))
  }

  listActiveTasks(): LocalTask[] {
    return this.listTasks().filter(
      t => t.status === 'running' || t.status === 'waiting' || t.status === 'queued',
    )
  }

  cancelTask(id: string): boolean {
    const task = this.tasks.get(id)
    if (!task) return false
    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      return false
    }
    this.tasks.set(id, {
      ...task,
      cancelRequested: true,
      status: 'cancelled',
      updatedAt: Date.now(),
    })
    this.persistTasks()
    return true
  }

  clearCompletedTasks(): void {
    for (const [id, task] of this.tasks) {
      if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
        this.tasks.delete(id)
      }
    }
    this.persistTasks()
  }

  // Prune old completed tasks (older than maxAgeMs)
  pruneOldTasks(maxAgeMs: number = 24 * 60 * 60 * 1000): number {
    const now = Date.now()
    let pruned = 0
    for (const [id, task] of this.tasks) {
      if (
        task.status === 'completed' ||
        task.status === 'failed' ||
        task.status === 'cancelled'
      ) {
        if (now - task.updatedAt > maxAgeMs) {
          this.tasks.delete(id)
          pruned++
        }
      }
    }
    if (pruned > 0) this.persistTasks()
    return pruned
  }

  // Check if a task has exceeded its safeguards
  checkSafeguards(task: LocalTask): { ok: boolean; reason: string } {
    if (task.iterationCount >= task.maxIterations) {
      return {
        ok: false,
        reason: `Max iterations (${task.maxIterations}) reached`,
      }
    }
    const elapsed = Date.now() - task.createdAt
    if (elapsed >= task.maxRuntimeMs) {
      return {
        ok: false,
        reason: `Max runtime (${task.maxRuntimeMs / 1000}s) exceeded`,
      }
    }
    if (task.cancelRequested) {
      return { ok: false, reason: 'Cancellation requested' }
    }
    return { ok: true, reason: '' }
  }

  // Format tasks for display in /tasks
  formatTasksForDisplay(): string {
    const tasks = this.listTasks()
    if (tasks.length === 0) {
      return 'No tasks.'
    }
    const lines: string[] = ['Tasks:']
    for (const task of tasks) {
      const statusIcon = {
        queued: '○',
        running: '●',
        waiting: '◐',
        completed: '✓',
        failed: '✗',
        cancelled: '⊘',
      }[task.status]
      lines.push(
        `  ${statusIcon} [${task.id.slice(0, 8)}] ${task.type}: ${task.title} (${task.status})`,
      )
      if (task.iterationCount > 0) {
        lines.push(`    Iterations: ${task.iterationCount}/${task.maxIterations}`)
      }
      if (task.lastError) {
        lines.push(`    Error: ${task.lastError}`)
      }
      if (task.resultSummary) {
        lines.push(`    Result: ${task.resultSummary}`)
      }
    }
    return lines.join('\n')
  }

  // Format single task detail for /tasks view <id>
  formatTaskDetail(id: string): string {
    const task = this.getTaskByPartialId(id)
    if (!task) {
      return `Task not found: ${id}`
    }
    const lines: string[] = [
      `Task: ${task.id}`,
      `  Type: ${task.type}`,
      `  Title: ${task.title}`,
      `  Status: ${task.status}`,
      `  Created: ${new Date(task.createdAt).toISOString()}`,
      `  Updated: ${new Date(task.updatedAt).toISOString()}`,
      `  Session: ${task.sessionId ?? '(none)'}`,
      `  Parent Session: ${task.parentSessionId ?? '(none)'}`,
      `  Prompt: ${task.prompt}`,
      `  Iterations: ${task.iterationCount}/${task.maxIterations}`,
      `  Max Runtime: ${task.maxRuntimeMs / 1000}s`,
      `  Cancel Requested: ${task.cancelRequested}`,
    ]
    if (task.lastError) {
      lines.push(`  Last Error: ${task.lastError}`)
    }
    if (task.resultSummary) {
      lines.push(`  Result Summary: ${task.resultSummary}`)
    }
    if (task.metadata && Object.keys(task.metadata).length > 0) {
      lines.push(`  Metadata: ${JSON.stringify(task.metadata)}`)
    }
    return lines.join('\n')
  }

  // Get summary for /status
  getStatusSummary(): string {
    const active = this.listActiveTasks()
    if (active.length === 0) return ''
    const lines: string[] = [`Active tasks: ${active.length}`]
    for (const task of active) {
      lines.push(`  - [${task.type}] ${task.title} (${task.status}, iter ${task.iterationCount}/${task.maxIterations})`)
    }
    return lines.join('\n')
  }

  // Get persisted task counts for /status
  getPersistedTaskCounts(): { total: number; active: number; completed: number; failed: number; cancelled: number } {
    const all = this.listTasks()
    return {
      total: all.length,
      active: all.filter(t => t.status === 'running' || t.status === 'queued' || t.status === 'waiting').length,
      completed: all.filter(t => t.status === 'completed').length,
      failed: all.filter(t => t.status === 'failed').length,
      cancelled: all.filter(t => t.status === 'cancelled').length,
    }
  }
}

export interface CreateTaskInput {
  type: LocalTaskType
  title: string
  prompt: string
  sessionId?: string | null
  parentSessionId?: string | null
  maxIterations?: number
  maxRuntimeMs?: number
  metadata?: Record<string, unknown>
}

// Singleton instance
let _instance: LocalTaskManager | null = null

export function getLocalTaskManager(): LocalTaskManager {
  if (!_instance) {
    _instance = new LocalTaskManager()
    _instance.loadPersistedTasks()
  }
  return _instance
}

export function resetLocalTaskManager(): void {
  if (_instance) {
    _instance.tasks.clear()
    _instance.loaded = false
  }
  _instance = null
  // In test mode, also remove the persisted task store so that the next
  // getLocalTaskManager() call starts with a clean slate.
  const storePath = process.env.CLAUDE_CODE_TASK_STORE_PATH
  if (storePath) {
    try {
      fs.unlinkSync(storePath)
    } catch {
      // File may not exist — that's fine
    }
  }
}

// For testing: reset with a specific persistence path
export function resetLocalTaskManagerWithPath(testPath: string): LocalTaskManager {
  _instance = new LocalTaskManager()
  _instance.setPersistencePath(testPath)
  _instance.loaded = true // Don't load from the test path
  return _instance
}
