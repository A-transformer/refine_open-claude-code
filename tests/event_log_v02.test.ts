import { describe, test, expect, beforeEach } from 'bun:test'
import {
  getLocalEventLog,
  resetLocalEventLog,
  EventType,
} from '../src/services/localEventLog/index.js'

describe('Event Log v0.2 — basic operations', () => {
  beforeEach(() => {
    resetLocalEventLog()
  })

  test('append and read events', () => {
    const log = getLocalEventLog()
    log.append({ type: EventType.TASK_CREATED, taskId: 'test-1', taskType: 'loop' })
    log.append({ type: EventType.TASK_STARTED, taskId: 'test-1', taskType: 'loop', status: 'running' })

    const events = log.readEvents('test-1')
    expect(events).toHaveLength(2)
    expect(events[0].type).toBe(EventType.TASK_CREATED)
    expect(events[1].type).toBe(EventType.TASK_STARTED)
  })

  test('readEvents filters by taskId', () => {
    const log = getLocalEventLog()
    log.append({ type: EventType.TASK_CREATED, taskId: 'task-a' })
    log.append({ type: EventType.TASK_CREATED, taskId: 'task-b' })
    log.append({ type: EventType.TASK_STARTED, taskId: 'task-a' })

    const eventsA = log.readEvents('task-a')
    expect(eventsA).toHaveLength(2)
    const eventsB = log.readEvents('task-b')
    expect(eventsB).toHaveLength(1)
  })

  test('readEvents respects limit', () => {
    const log = getLocalEventLog()
    for (let i = 0; i < 20; i++) {
      log.append({ type: EventType.LOOP_ITERATION_STARTED, taskId: 'test', iteration: i })
    }

    const events = log.readEvents('test', 5)
    expect(events).toHaveLength(5)
    // Should return the last 5
    expect(events[0].iteration).toBe(15)
    expect(events[4].iteration).toBe(19)
  })

  test('clear removes all events', () => {
    const log = getLocalEventLog()
    log.append({ type: EventType.TASK_CREATED, taskId: 'test' })
    log.clear()

    const events = log.readEvents()
    expect(events).toHaveLength(0)
  })

  test('readEvents returns empty for non-existent task', () => {
    const log = getLocalEventLog()
    const events = log.readEvents('nonexistent')
    expect(events).toHaveLength(0)
  })

  test('events have timestamps', () => {
    const log = getLocalEventLog()
    const before = Date.now()
    log.append({ type: EventType.TASK_CREATED, taskId: 'test' })
    const after = Date.now()

    const events = log.readEvents('test')
    expect(events[0].timestamp).toBeGreaterThanOrEqual(before)
    expect(events[0].timestamp).toBeLessThanOrEqual(after)
  })
})

describe('Event Log v0.2 — secret sanitization', () => {
  beforeEach(() => {
    resetLocalEventLog()
  })

  test('sk- keys are redacted in summary', () => {
    const log = getLocalEventLog()
    log.append({
      type: EventType.TASK_CREATED,
      taskId: 'test',
      summary: 'Prompt contains sk-secretkey123456789',
    })

    const events = log.readEvents('test')
    expect(events[0].summary).not.toContain('sk-secretkey123456789')
    expect(events[0].summary).toContain('[REDACTED]')
  })

  test('passwords are redacted in metadata', () => {
    const log = getLocalEventLog()
    log.append({
      type: EventType.TASK_CREATED,
      taskId: 'test',
      metadata: { password: 'my-secret-pass' },
    })

    const events = log.readEvents('test')
    const metaStr = JSON.stringify(events[0].metadata)
    expect(metaStr).not.toContain('my-secret-pass')
    expect(metaStr).toContain('[REDACTED]')
  })

  test('api_key assignments are redacted', () => {
    const log = getLocalEventLog()
    log.append({
      type: EventType.TASK_CREATED,
      taskId: 'test',
      error: 'Error: api_key=super-secret-key-12345',
    })

    const events = log.readEvents('test')
    expect(events[0].error).not.toContain('super-secret-key-12345')
    expect(events[0].error).toContain('[REDACTED]')
  })
})

describe('Event Log v0.2 — event types', () => {
  test('all event types are defined', () => {
    expect(EventType.TASK_CREATED).toBe('task.created')
    expect(EventType.TASK_STARTED).toBe('task.started')
    expect(EventType.LOOP_ITERATION_STARTED).toBe('loop.iteration.started')
    expect(EventType.LOOP_ITERATION_COMPLETED).toBe('loop.iteration.completed')
    expect(EventType.LOOP_NOOP_DETECTED).toBe('loop.noop.detected')
    expect(EventType.TASK_COMPLETED).toBe('task.completed')
    expect(EventType.TASK_FAILED).toBe('task.failed')
    expect(EventType.TASK_CANCELLED).toBe('task.cancelled')
    expect(EventType.WORKFLOW_STEP_STARTED).toBe('workflow.step.started')
    expect(EventType.WORKFLOW_STEP_COMPLETED).toBe('workflow.step.completed')
    expect(EventType.WORKFLOW_STEP_FAILED).toBe('workflow.step.failed')
    expect(EventType.WORKFLOW_RESUMED).toBe('workflow.resumed')
  })
})
