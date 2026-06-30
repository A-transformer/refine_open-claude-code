# Runtime Loop Integration Plan

## Goal
Wire /loop, /goal, /fork, /batch, /workflows, /tasks, /status, and /cost into
real runtime behavior using a local TaskManager that integrates with the existing
query loop architecture.

## Architecture context
- `query.ts` exports `query()` — an async generator that runs the full agent loop
- `QueryEngine.ts` exports `ask()` — a higher-level wrapper that creates a QueryEngine
- `sessionStorage.ts` exports `recordTranscript()` for session persistence
- `src/tasks/types.ts` defines task state types (LocalShellTask, LocalAgentTask, etc.)
- `src/commands/tasks/tasks.tsx` renders a BackgroundTasksDialog component
- Commands use `LocalCommandCall` (type 'local') or `LocalJSXCommandCall` (type 'local-jsx')
- The existing `ToolUseContext` provides `getAppState`, `setAppState`, `canUseTool`, etc.

## Implementation plan

### 1. LocalTaskManager (src/services/localTaskManager.ts)
- Singleton task manager for loop, goal, fork, batch, workflow tasks
- Tasks stored in-memory with optional session persistence
- Provides createTask, updateTask, listTasks, cancelTask, getTask
- Each task has: id, type, title, status, prompt, iterations, safeguards, result
- Tasks can be cancelled via cancel flag
- No secrets stored in task data

### 2. runOneTurn abstraction (src/services/runOneTurn.ts)
- Wraps the existing query loop into a callable function
- Takes a prompt string and context, returns assistant response text
- Uses the same permission system, hooks, and session logging
- Supports abort/cancellation
- Designed to be called from /loop, /goal, /fork
- In test mode, accepts a mock function for the actual query

### 3. /loop integration (src/commands/loop/loop.ts)
- Register a task in LocalTaskManager when loop starts
- Call runOneTurn for each iteration
- Check safeguards between iterations
- Support interval-based and self-paced modes
- Cancel via task manager or /loop stop
- Update task status on completion/failure/cancel

### 4. /goal integration (src/commands/goal/goal.ts)
- Register a task in LocalTaskManager when goal starts
- After each runOneTurn, call evaluator (runOneTurn with evaluator prompt)
- Parse evaluator JSON response
- If not complete, continue with next_prompt
- Check safeguards between iterations
- Cancel via task manager or /goal clear

### 5. /fork integration (src/commands/fork/fork.ts)
- Create a fork task in LocalTaskManager
- Run runOneTurn asynchronously with the directive
- Report result back to parent session
- Show in /tasks

### 6. /batch improvement (src/commands/batch/batch.ts)
- Planning-only mode: decompose into subtasks
- Create queued tasks for each unit
- Require user approval before execution
- Mark as partial if background runtime missing

### 7. /workflows improvement (src/commands/workflows/workflows.ts)
- Show active tasks from LocalTaskManager
- Show workflow definitions if available

### 8. /tasks improvement
- Show LocalTaskManager tasks alongside existing background tasks
- Support /tasks cancel <id>

### 9. /status and /cost integration
- Show active loop/goal/task state from LocalTaskManager
- Show local usage estimate from localUsage.ts
- Redact all sensitive info

### 10. Lockfile policy
- run/bun.lock is reproducible lock metadata — keep it
- run/node_modules is generated — keep gitignored
- Regenerate run/bun.lock if missing via `cd run && bun install`
