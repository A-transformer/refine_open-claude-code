import type { LocalCommandCall } from '../../types/command.js'
import {
  getLocalTaskManager,
} from '../../services/localTaskManager/index.js'
import { runOneTurn } from '../../services/runOneTurn.js'
import { getRuntimeContext } from '../../services/runtimeContext.js'
import {
  getLocalEventLog,
  EventType,
} from '../../services/localEventLog/index.js'
import {
  checkGitDirty,
} from '../../services/localSafety/index.js'
import fs from 'node:fs'
import path from 'node:path'

interface WorkflowStepDef {
  name: string
  type: 'prompt' | 'shell' | 'check' | 'manual'
  content: string
  dependsOn?: string
  continueOnError?: boolean
  timeoutSeconds?: number
}

interface WorkflowDef {
  name: string
  description: string
  steps: WorkflowStepDef[]
  raw: string
  stopOnFailure: boolean
  maxRuntimeSeconds?: number
  concurrency: number
}

interface WorkflowStepResult {
  name: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  startedAt: number | null
  completedAt: number | null
  outputSummary: string | null
  error: string | null
}

function parseWorkflowMarkdown(content: string, name: string): WorkflowDef {
  const lines = content.split('\n')
  const steps: WorkflowStepDef[] = []
  let description = ''
  let stopOnFailure = true
  let maxRuntimeSeconds: number | undefined
  let concurrency = 1
  let currentSection = ''
  let currentContent: string[] = []
  let currentStepAttrs: Partial<WorkflowStepDef> = {}

  // Parse frontmatter/metadata lines (before first step header)
  let inFrontmatter = false
  let frontmatterProcessed = false

  for (const line of lines) {
    const trimmed = line.trim()

    // YAML frontmatter
    if (trimmed === '---' && !frontmatterProcessed) {
      inFrontmatter = !inFrontmatter
      continue
    }
    if (inFrontmatter) {
      if (trimmed.startsWith('description:')) {
        description = trimmed.slice(12).trim()
      } else if (trimmed.startsWith('stop_on_failure:')) {
        stopOnFailure = trimmed.slice(16).trim() === 'true'
      } else if (trimmed.startsWith('max_runtime_seconds:')) {
        maxRuntimeSeconds = parseInt(trimmed.slice(20).trim(), 10)
      } else if (trimmed.startsWith('concurrency:')) {
        concurrency = parseInt(trimmed.slice(12).trim(), 10) || 1
      }
      continue
    }

    // Top-level metadata (not in frontmatter, before first step)
    if (!currentSection && steps.length === 0) {
      if (trimmed.startsWith('description:')) {
        description = trimmed.slice(12).trim()
        continue
      }
      if (trimmed.startsWith('stop_on_failure:')) {
        stopOnFailure = trimmed.slice(16).trim() === 'true'
        continue
      }
      if (trimmed.startsWith('max_runtime_seconds:')) {
        maxRuntimeSeconds = parseInt(trimmed.slice(20).trim(), 10)
        continue
      }
      if (trimmed.startsWith('concurrency:')) {
        concurrency = parseInt(trimmed.slice(12).trim(), 10) || 1
        continue
      }
    }

    // Step headers: ## Step: or ### Step: (h2 or deeper)
    const stepMatch = trimmed.match(/^#{2,}\s*(?:Step\s*)?[:\-]?\s*(.+)/i)
    if (stepMatch) {
      // Save previous section
      if (currentSection && currentContent.length > 0) {
        const stepContent = currentContent.join('\n').trim()
        if (stepContent) {
          steps.push({
            type: currentStepAttrs.type ?? (currentSection === 'shell' ? 'shell' : 'prompt'),
            content: stepContent,
            name: currentSection,
            ...currentStepAttrs,
          })
        }
      }
      currentSection = stepMatch[1].toLowerCase()
      currentContent = []
      currentStepAttrs = {}
      frontmatterProcessed = true
      continue
    }

    // Parse step attributes in comment or simple line format
    if (currentSection) {
      // Attribute lines: type: prompt, depends_on: inspect, continue_on_error: true, timeout_seconds: 300
      const attrMatch = trimmed.match(/^(?:#?\s*)?(type|depends_on|continue_on_error|timeout_seconds)\s*:\s*(.+)$/)
      if (attrMatch) {
        const key = attrMatch[1]
        const val = attrMatch[2].trim()
        if (key === 'type') {
          currentStepAttrs.type = val as 'prompt' | 'shell' | 'check' | 'manual'
        } else if (key === 'depends_on') {
          currentStepAttrs.dependsOn = val
        } else if (key === 'continue_on_error') {
          currentStepAttrs.continueOnError = val === 'true'
        } else if (key === 'timeout_seconds') {
          currentStepAttrs.timeoutSeconds = parseInt(val, 10)
        }
        continue
      }
    }

    // Detect shell blocks
    if (trimmed.startsWith('```bash') || trimmed.startsWith('```sh') || trimmed.startsWith('```shell')) {
      currentStepAttrs.type = 'shell'
      continue
    }
    if (trimmed === '```' && currentSection) {
      continue
    }

    if (currentSection) {
      currentContent.push(line)
    }
  }

  // Save last section
  if (currentSection && currentContent.length > 0) {
    const stepContent = currentContent.join('\n').trim()
    if (stepContent) {
      steps.push({
        type: currentStepAttrs.type ?? (currentSection === 'shell' ? 'shell' : 'prompt'),
        content: stepContent,
        name: currentSection,
        ...currentStepAttrs,
      })
    }
  }

  // If no steps were parsed, treat the whole content as a single prompt step
  if (steps.length === 0) {
    steps.push({
      type: 'prompt',
      content: content.trim(),
      name: 'main',
    })
  }

  return { name, description, steps, raw: content, stopOnFailure, maxRuntimeSeconds, concurrency }
}

function discoverWorkflows(cwd: string): WorkflowDef[] {
  const wfDir = path.join(cwd, '.claude', 'workflows')
  if (!fs.existsSync(wfDir)) return []

  const workflows: WorkflowDef[] = []
  const files = fs.readdirSync(wfDir)
  for (const file of files) {
    if (file.endsWith('.md') || file.endsWith('.json')) {
      const filePath = path.join(wfDir, file)
      try {
        const content = fs.readFileSync(filePath, 'utf8')
        const name = file.replace(/\.(md|json)$/, '')
        if (file.endsWith('.md')) {
          workflows.push(parseWorkflowMarkdown(content, name))
        } else {
          const parsed = JSON.parse(content)
          workflows.push({
            name: parsed.name ?? name,
            description: parsed.description ?? '',
            steps: parsed.steps ?? [],
            raw: content,
            stopOnFailure: parsed.stop_on_failure ?? true,
            maxRuntimeSeconds: parsed.max_runtime_seconds,
            concurrency: parsed.concurrency ?? 1,
          })
        }
      } catch {
        // Skip invalid files
      }
    }
  }
  return workflows
}

export const call: LocalCommandCall = async (args, _context) => {
  const trimmed = args.trim()

  // /workflows list
  if (!trimmed || trimmed === 'list') {
    return listWorkflows()
  }

  // /workflows show <name>
  if (trimmed.startsWith('show ')) {
    const name = trimmed.slice(5).trim()
    return showWorkflow(name)
  }

  // /workflows run <name>
  if (trimmed.startsWith('run ')) {
    const name = trimmed.slice(4).trim()
    return runWorkflow(name)
  }

  // /workflows view <task-id>
  if (trimmed.startsWith('view ')) {
    const id = trimmed.slice(5).trim()
    return viewWorkflowTask(id)
  }

  // /workflows resume <task-id>
  if (trimmed.startsWith('resume ')) {
    const id = trimmed.slice(7).trim()
    return resumeWorkflow(id)
  }

  return listWorkflows()
}

function listWorkflows(): { type: 'text'; value: string } {
  const mgr = getLocalTaskManager()
  const workflows = discoverWorkflows(process.cwd())
  const wfTasks = mgr.listTasks({ type: 'workflow' })
  const allActiveTasks = mgr.listActiveTasks()

  const lines: string[] = []

  // Show discovered workflows
  if (workflows.length > 0) {
    lines.push('Available workflows:')
    for (const wf of workflows) {
      const desc = wf.description ? ` - ${wf.description}` : ''
      lines.push(`  - ${wf.name}${desc} (${wf.steps.length} steps, stop_on_failure: ${wf.stopOnFailure})`)
    }
  } else {
    lines.push('No workflow definitions found in .claude/workflows/')
  }

  // Show active workflow tasks
  if (wfTasks.length > 0) {
    lines.push('')
    lines.push('Workflow tasks:')
    for (const task of wfTasks) {
      const icon = task.status === 'running' ? '●' : task.status === 'completed' ? '✓' : '○'
      lines.push(`  ${icon} [${task.id.slice(0, 8)}] ${task.title} (${task.status})`)
    }
  }

  // Show all active tasks
  if (allActiveTasks.length > 0) {
    lines.push('')
    lines.push(`Active tasks (${allActiveTasks.length}):`)
    for (const task of allActiveTasks) {
      lines.push(`  - [${task.type}] ${task.title} (${task.status})`)
    }
  }

  if (workflows.length === 0 && wfTasks.length === 0 && allActiveTasks.length === 0) {
    lines.push('')
    lines.push('Workflow runtime: partial (local mode)')
    lines.push('  - Task tracking: available')
    lines.push('  - Workflow definitions: create .claude/workflows/*.md')
    lines.push('  - Use /workflows run <name> to execute')
  }

  lines.push('')
  lines.push('Commands:')
  lines.push('  /workflows list            - List available workflows')
  lines.push('  /workflows show <name>     - Show workflow details')
  lines.push('  /workflows run <name>      - Run a workflow')
  lines.push('  /workflows view <task-id>  - View workflow task status')
  lines.push('  /workflows resume <task-id> - Resume a failed/incomplete workflow')

  return { type: 'text', value: lines.join('\n') }
}

function showWorkflow(name: string): { type: 'text'; value: string } {
  const workflows = discoverWorkflows(process.cwd())
  const wf = workflows.find(w => w.name === name)

  if (!wf) {
    return {
      type: 'text',
      value: `Workflow not found: ${name}\nUse /workflows list to see available workflows.`,
    }
  }

  const lines: string[] = [
    `Workflow: ${wf.name}`,
    `  Description: ${wf.description || '(none)'}`,
    `  Steps: ${wf.steps.length}`,
    `  Stop on failure: ${wf.stopOnFailure}`,
    `  Max runtime: ${wf.maxRuntimeSeconds ? wf.maxRuntimeSeconds + 's' : '(default)'}`,
    `  Concurrency: ${wf.concurrency}`,
    '',
  ]

  for (let i = 0; i < wf.steps.length; i++) {
    const step = wf.steps[i]
    lines.push(`  Step ${i + 1}: [${step.type}] ${step.name}`)
    if (step.dependsOn) lines.push(`    depends_on: ${step.dependsOn}`)
    if (step.continueOnError) lines.push(`    continue_on_error: true`)
    if (step.timeoutSeconds) lines.push(`    timeout_seconds: ${step.timeoutSeconds}`)
    lines.push(`    ${step.content.slice(0, 100)}${step.content.length > 100 ? '...' : ''}`)
  }

  lines.push('')
  lines.push(`Run with: /workflows run ${wf.name}`)

  return { type: 'text', value: lines.join('\n') }
}

async function runWorkflow(name: string): Promise<{ type: 'text'; value: string }> {
  const workflows = discoverWorkflows(process.cwd())
  const wf = workflows.find(w => w.name === name)

  if (!wf) {
    return {
      type: 'text',
      value: `Workflow not found: ${name}\nUse /workflows list to see available workflows.`,
    }
  }

  const runtimeCtx = getRuntimeContext()
  if (!runtimeCtx) {
    return {
      type: 'text',
      value: [
        `Cannot run workflow: no active runtime context.`,
        `Run this from within the interactive REPL.`,
      ].join('\n'),
    }
  }

  return executeWorkflow(wf, runtimeCtx, null)
}

/**
 * Execute a workflow with step tracking and failure policy.
 */
async function executeWorkflow(
  wf: WorkflowDef,
  runtimeCtx: NonNullable<ReturnType<typeof getRuntimeContext>>,
  resumeFromTaskId: string | null,
): Promise<{ type: 'text'; value: string }> {
  const mgr = getLocalTaskManager()
  const eventLog = getLocalEventLog()

  // Check git dirty state
  const gitState = checkGitDirty()

  // Create or resume workflow task
  let task
  let startStepIndex = 0

  if (resumeFromTaskId) {
    task = mgr.getTaskByPartialId(resumeFromTaskId)
    if (!task) {
      return { type: 'text', value: `Workflow task not found: ${resumeFromTaskId}` }
    }
    // Find first incomplete step
    const stepResults = (task.metadata?.stepResults as WorkflowStepResult[]) ?? []
    startStepIndex = stepResults.findIndex(s => s.status !== 'completed')
    if (startStepIndex === -1) {
      return { type: 'text', value: `Workflow ${task.id.slice(0, 8)} is already complete.` }
    }

    eventLog.append({
      type: EventType.WORKFLOW_RESUMED,
      taskId: task.id,
      taskType: 'workflow',
      summary: `Resuming from step ${startStepIndex + 1}`,
    })
  } else {
    task = mgr.createTask({
      type: 'workflow',
      title: `Workflow: ${wf.name}`,
      prompt: wf.description || wf.name,
      maxIterations: wf.steps.length,
      maxRuntimeMs: wf.maxRuntimeSeconds ? wf.maxRuntimeSeconds * 1000 : 30 * 60 * 1000,
      metadata: {
        workflowName: wf.name,
        totalSteps: wf.steps.length,
        stopOnFailure: wf.stopOnFailure,
        gitDirty: gitState.dirty,
        gitSummary: gitState.summary,
        stepResults: wf.steps.map(s => ({
          name: s.name,
          status: 'pending',
          startedAt: null,
          completedAt: null,
          outputSummary: null,
          error: null,
        })),
      },
    })

    eventLog.append({
      type: EventType.TASK_CREATED,
      taskId: task.id,
      taskType: 'workflow',
      status: 'queued',
      summary: `Workflow: ${wf.name}`,
    })
  }

  // Mark as running
  mgr.updateTask(task.id, t => ({ ...t, status: 'running' }))
  eventLog.append({
    type: EventType.TASK_STARTED,
    taskId: task.id,
    taskType: 'workflow',
    status: 'running',
  })

  const results: string[] = []
  let workflowFailed = false
  let failedStepName: string | null = null

  // Execute steps sequentially (concurrency > 1 is documented but executed sequentially)
  for (let i = startStepIndex; i < wf.steps.length; i++) {
    const step = wf.steps[i]

    // Check cancellation
    const current = mgr.getTask(task.id)
    if (!current || current.cancelRequested) {
      results.push(`Step ${i + 1}: cancelled`)
      break
    }

    const stepStartTime = Date.now()
    eventLog.append({
      type: EventType.WORKFLOW_STEP_STARTED,
      taskId: task.id,
      taskType: 'workflow',
      iteration: i,
      summary: step.name,
    })

    // Update step status to running
    const stepResults = ((mgr.getTask(task.id)?.metadata?.stepResults) as WorkflowStepResult[]) ?? []
    if (stepResults[i]) {
      stepResults[i].status = 'running'
      stepResults[i].startedAt = stepStartTime
    }
    mgr.updateTask(task.id, t => ({
      ...t,
      metadata: { ...t.metadata, stepResults },
      iterationCount: i,
    }))

    // Execute step
    let stepSuccess = false
    let stepOutput = ''
    let stepError = ''

    if (step.type === 'manual') {
      // Manual step — mark as waiting
      results.push(`Step ${i + 1} [manual]: waiting for user action - ${step.content.slice(0, 100)}`)
      stepSuccess = true
      stepOutput = 'Manual step - user action required'
    } else if (step.type === 'check') {
      // Check step — run through runOneTurn with instruction to check only
      const result = await runOneTurn({
        prompt: `Check/verify: ${step.content}\n\nDo not modify files. Report findings only.`,
        runtimeContext: runtimeCtx,
        abortSignal: runtimeCtx.abortController?.signal,
      })
      if (result.success) {
        stepSuccess = true
        stepOutput = result.assistantText.slice(0, 200)
        results.push(`Step ${i + 1} [check]: completed`)
      } else {
        stepError = result.error ?? 'Check failed'
        results.push(`Step ${i + 1} [check]: failed - ${result.error}`)
      }
    } else if (step.type === 'shell') {
      const result = await runOneTurn({
        prompt: `Run the following shell command and report the result:\n\`\`\`bash\n${step.content}\n\`\`\``,
        runtimeContext: runtimeCtx,
        abortSignal: runtimeCtx.abortController?.signal,
      })
      if (result.success) {
        stepSuccess = true
        stepOutput = result.assistantText.slice(0, 200)
        results.push(`Step ${i + 1} [shell]: completed`)
      } else {
        stepError = result.error ?? 'Shell step failed'
        results.push(`Step ${i + 1} [shell]: failed - ${result.error}`)
      }
    } else {
      // Prompt step
      const result = await runOneTurn({
        prompt: step.content,
        runtimeContext: runtimeCtx,
        abortSignal: runtimeCtx.abortController?.signal,
      })
      if (result.success) {
        stepSuccess = true
        stepOutput = result.assistantText.slice(0, 200)
        results.push(`Step ${i + 1} [prompt]: completed`)
      } else {
        stepError = result.error ?? 'Prompt step failed'
        results.push(`Step ${i + 1} [prompt]: failed - ${result.error}`)
      }
    }

    // Update step result
    const stepEndTime = Date.now()
    const updatedStepResults = ((mgr.getTask(task.id)?.metadata?.stepResults) as WorkflowStepResult[]) ?? []
    if (updatedStepResults[i]) {
      updatedStepResults[i].status = stepSuccess ? 'completed' : 'failed'
      updatedStepResults[i].completedAt = stepEndTime
      updatedStepResults[i].outputSummary = stepOutput
      updatedStepResults[i].error = stepSuccess ? null : stepError
    }

    eventLog.append({
      type: stepSuccess ? EventType.WORKFLOW_STEP_COMPLETED : EventType.WORKFLOW_STEP_FAILED,
      taskId: task.id,
      taskType: 'workflow',
      iteration: i,
      summary: step.name,
      error: stepSuccess ? undefined : stepError,
    })

    mgr.updateTask(task.id, t => ({
      ...t,
      metadata: { ...t.metadata, stepResults: updatedStepResults },
    }))

    // Failure policy
    if (!stepSuccess) {
      workflowFailed = true
      failedStepName = step.name

      if (step.continueOnError) {
        // Continue to next step
        continue
      }

      if (wf.stopOnFailure) {
        // Mark remaining steps as skipped
        for (let j = i + 1; j < wf.steps.length; j++) {
          if (updatedStepResults[j]) {
            updatedStepResults[j].status = 'skipped'
          }
        }
        mgr.updateTask(task.id, t => ({
          ...t,
          metadata: { ...t.metadata, stepResults: updatedStepResults },
        }))

        // Mark workflow as failed
        mgr.updateTask(task.id, t => ({
          ...t,
          status: 'failed',
          lastError: `Step ${i + 1} (${step.name}) failed: ${stepError}`,
          resultSummary: `Failed at step ${i + 1}: ${step.name}`,
        }))
        eventLog.append({
          type: EventType.TASK_FAILED,
          taskId: task.id,
          taskType: 'workflow',
          error: `Failed at step ${i + 1}: ${step.name}`,
        })
        break
      }
    }
  }

  // Mark completed if all steps succeeded
  const finalTask = mgr.getTask(task.id)
  if (finalTask && finalTask.status === 'running') {
    mgr.updateTask(task.id, t => ({
      ...t,
      status: 'completed',
      resultSummary: `${wf.steps.length} steps completed`,
    }))
    eventLog.append({
      type: EventType.TASK_COMPLETED,
      taskId: task.id,
      taskType: 'workflow',
      status: 'completed',
      summary: `${wf.steps.length} steps completed`,
    })
  }

  return {
    type: 'text',
    value: [
      `Workflow: ${wf.name}`,
      `  Task ID: ${task.id}`,
      ...results.map(r => `  ${r}`),
      workflowFailed ? `  Failed at step: ${failedStepName}` : '',
      '',
      `Use /workflows view ${task.id.slice(0, 8)} for details.`,
      `Use /workflows resume ${task.id.slice(0, 8)} to resume from failed step.`,
    ].filter(Boolean).join('\n'),
  }
}

/**
 * View a workflow task's step status.
 */
function viewWorkflowTask(id: string): { type: 'text'; value: string } {
  const mgr = getLocalTaskManager()
  const eventLog = getLocalEventLog()

  const task = mgr.getTaskByPartialId(id)
  if (!task) {
    return { type: 'text', value: `Workflow task not found: ${id}` }
  }

  const stepResults = (task.metadata?.stepResults as WorkflowStepResult[]) ?? []
  const events = eventLog.readEvents(task.id, 20)

  const lines: string[] = [
    `Workflow Task: ${task.id}`,
    `  Title: ${task.title}`,
    `  Status: ${task.status}`,
    `  Created: ${new Date(task.createdAt).toISOString()}`,
    `  Updated: ${new Date(task.updatedAt).toISOString()}`,
    `  Workflow: ${task.metadata?.workflowName ?? '(unknown)'}`,
    `  Total steps: ${stepResults.length}`,
    `  Git state: ${task.metadata?.gitSummary ?? '(not checked)'}`,
    '',
    'Steps:',
  ]

  for (let i = 0; i < stepResults.length; i++) {
    const sr = stepResults[i]
    const icon = {
      pending: '○',
      running: '●',
      completed: '✓',
      failed: '✗',
      skipped: '⊘',
    }[sr.status] ?? '?'
    lines.push(`  ${icon} Step ${i + 1}: ${sr.name} (${sr.status})`)
    if (sr.startedAt) {
      lines.push(`    Started: ${new Date(sr.startedAt).toISOString()}`)
    }
    if (sr.completedAt) {
      lines.push(`    Completed: ${new Date(sr.completedAt).toISOString()}`)
    }
    if (sr.outputSummary) {
      lines.push(`    Output: ${sr.outputSummary.slice(0, 100)}`)
    }
    if (sr.error) {
      lines.push(`    Error: ${sr.error}`)
    }
  }

  if (task.lastError) {
    lines.push('', `Error: ${task.lastError}`)
  }
  if (task.resultSummary) {
    lines.push(`Result: ${task.resultSummary}`)
  }

  // Event log tail
  if (events.length > 0) {
    lines.push('', 'Recent events:')
    for (const e of events) {
      lines.push(`  [${new Date(e.timestamp).toISOString()}] ${e.type}${e.iteration !== undefined ? ` (step ${e.iteration + 1})` : ''}${e.summary ? ` - ${e.summary}` : ''}${e.error ? ` - ${e.error}` : ''}`)
    }
  }

  return { type: 'text', value: lines.join('\n') }
}

/**
 * Resume a failed or incomplete workflow from the first non-completed step.
 */
async function resumeWorkflow(id: string): Promise<{ type: 'text'; value: string }> {
  const mgr = getLocalTaskManager()
  const task = mgr.getTaskByPartialId(id)

  if (!task) {
    return { type: 'text', value: `Workflow task not found: ${id}` }
  }

  if (task.type !== 'workflow') {
    return { type: 'text', value: `Task ${task.id.slice(0, 8)} is not a workflow task.` }
  }

  if (task.status === 'running') {
    return { type: 'text', value: `Workflow ${task.id.slice(0, 8)} is already running.` }
  }

  if (task.status === 'completed') {
    return { type: 'text', value: `Workflow ${task.id.slice(0, 8)} is already completed.` }
  }

  const runtimeCtx = getRuntimeContext()
  if (!runtimeCtx) {
    return {
      type: 'text',
      value: [
        'Cannot resume workflow: no active runtime context.',
        'Run this from within the interactive REPL.',
      ].join('\n'),
    }
  }

  // Find the workflow definition
  const wfName = task.metadata?.workflowName as string
  const workflows = discoverWorkflows(process.cwd())
  const wf = workflows.find(w => w.name === wfName)

  if (!wf) {
    return {
      type: 'text',
      value: `Workflow definition not found: ${wfName}. Cannot resume without the workflow file.`,
    }
  }

  return executeWorkflow(wf, runtimeCtx, task.id)
}

// Export parser for testing
export { parseWorkflowMarkdown, discoverWorkflows }
export type { WorkflowDef, WorkflowStepDef, WorkflowStepResult }

export default { call }
