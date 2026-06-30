# Loop & Workflow Engine v0.2

## Overview

The local `/loop` and `/workflows` system has been upgraded from a queued/task-tracking prototype into a reliable local long-running agent loop/workflow engine. This document describes the upgraded behavior, safety model, event log format, and known limitations.

---

## /loop Command Behavior

### Subcommands

| Command | Description |
|---|---|
| `/loop <prompt>` | Creates a loop task and starts it in active REPL mode. Default max iterations: 5. |
| `/loop --max-iterations N <prompt>` | Sets max iterations to N. If N=1 and runtime context is available, attempts to run immediately. |
| `/loop status` | Shows current loop state: iteration, turns, no-ops, failures, prompt, task ID, timestamps. |
| `/loop stop` | Cancels the active loop. |
| `/loop clear` | Clears all loop state and history. |
| `/loop run` | Starts or resumes execution of a queued loop. |
| `/loop resume` | Resumes a stopped/completed loop. |
| `/loop history` | Shows past loop runs. |
| `/loop view <task-id>` | Shows detailed task info including event log. |

### State Model

Loop tasks have the following state fields:

- **status**: `queued` | `running` | `waiting` | `completed` | `failed` | `cancelled`
- **iterationCount**: current iteration number
- **lastResultSummary**: last iteration's assistant output (truncated to 200 chars)
- **noOpCount**: total no-op iterations detected
- **lastNoOpReason**: reason for last no-op detection
- **consecutiveFailures**: number of consecutive model/API failures
- **startedAt**: timestamp when loop started
- **updatedAt**: timestamp of last state change
- **completedAt**: timestamp when loop completed/failed/cancelled
- **taskId**: linked LocalTaskManager task ID

### No-op Detection

The loop engine uses deterministic no-op detection:

1. **Explicit "no action" phrases**: output contains "no action is needed", "no further action", or "nothing to do"
2. **No tool calls + minimal output**: zero tool calls and output < 50 characters
3. **Identical output**: output matches previous iteration's summary exactly

When a no-op is detected, the no-op count is incremented and the reason is stored in task metadata.

### Safeguards

| Safeguard | Default | Description |
|---|---|---|
| maxIterations | 5 | Maximum loop iterations |
| maxTurns | 50 | Maximum total turns (tool calls + iterations) |
| maxRuntimeSeconds | 1800 (30 min) | Maximum wall-clock runtime |
| maxConsecutiveNoOps | 2 | Maximum consecutive no-op iterations before stopping |
| maxConsecutiveFailures | 3 | Maximum consecutive model/API failures before stopping |

Additional safety:
- Stops on user cancellation (AbortSignal)
- Stops on potentially destructive commands
- No hidden infinite background loops
- Destructive command detection prevents `rm -rf /`, `git push --force`, etc.

---

## /workflows Command Behavior

### Subcommands

| Command | Description |
|---|---|
| `/workflows list` | Lists available workflow definitions and active tasks. |
| `/workflows show <name>` | Shows workflow details including steps, attributes, and failure policy. |
| `/workflows run <name>` | Executes a workflow sequentially. |
| `/workflows view <task-id>` | Shows per-step status, output summaries, errors, and event log tail. |
| `/workflows resume <task-id>` | Resumes a failed/incomplete workflow from the first non-completed step. |

### Markdown Format

Workflow files live in `.claude/workflows/*.md`.

```markdown
---
description: Simple smoke validation workflow
stop_on_failure: true
max_runtime_seconds: 300
concurrency: 1
---

## Step: inspect
type: prompt
List the repository structure and summarize what this project contains.

## Step: test-plan
type: check
depends_on: inspect
Suggest safe validation commands for this project.

## Step: verify
type: shell
depends_on: test-plan
continue_on_error: false
timeout_seconds: 300
echo "Verification placeholder"
```

### Step Attributes

| Attribute | Values | Description |
|---|---|---|
| `type` | `prompt` \| `shell` \| `check` \| `manual` | Step execution type (default: `prompt`) |
| `depends_on` | step name | Documents dependency (sequential execution by default) |
| `continue_on_error` | `true` \| `false` | If true, workflow continues to next step on failure |
| `timeout_seconds` | number | Documents timeout (not enforced in v0.2) |

### Frontmatter / Top Metadata

| Field | Default | Description |
|---|---|---|
| `description` | (empty) | Workflow description |
| `stop_on_failure` | `true` | Stop workflow on first failed step |
| `max_runtime_seconds` | (none) | Maximum runtime in seconds |
| `concurrency` | `1` | Parsed but executed sequentially in v0.2 |

### Failure Policy

- **stop_on_failure = true** (default): Workflow stops on first failed step. Remaining steps are marked `skipped`.
- **stop_on_failure = false**: Workflow continues to next step even on failure.
- **continue_on_error = true** (per-step): That step's failure does not stop the workflow regardless of `stop_on_failure`.

### Per-Step State

Each step stores:
- **status**: `pending` | `running` | `completed` | `failed` | `skipped`
- **startedAt**: timestamp
- **completedAt**: timestamp
- **outputSummary**: assistant output (truncated to 200 chars)
- **error**: error message if failed

### Resume

`/workflows resume <task-id>` continues from the first incomplete or failed step. The workflow definition file must still exist in `.claude/workflows/`.

---

## Event Log Format

**Path**: `.claude/local-task-events.jsonl`

**Format**: Append-only JSONL. Each line is a JSON object.

```json
{"timestamp":1719600000000,"type":"task.created","taskId":"abc-123","taskType":"loop","status":"queued"}
{"timestamp":1719600001000,"type":"task.started","taskId":"abc-123","taskType":"loop","status":"running"}
{"timestamp":1719600002000,"type":"loop.iteration.started","taskId":"abc-123","taskType":"loop","iteration":0}
{"timestamp":1719600003000,"type":"loop.iteration.completed","taskId":"abc-123","taskType":"loop","iteration":0,"summary":"Done"}
{"timestamp":1719600004000,"type":"task.completed","taskId":"abc-123","taskType":"loop","status":"completed","summary":"completed"}
```

### Event Types

| Type | Description |
|---|---|
| `task.created` | Task created in LocalTaskManager |
| `task.started` | Task execution started |
| `loop.iteration.started` | Loop iteration began |
| `loop.iteration.completed` | Loop iteration finished |
| `loop.noop.detected` | No-op detected in loop iteration |
| `task.completed` | Task completed successfully |
| `task.failed` | Task failed |
| `task.cancelled` | Task cancelled by user |
| `workflow.step.started` | Workflow step began |
| `workflow.step.completed` | Workflow step completed |
| `workflow.step.failed` | Workflow step failed |
| `workflow.resumed` | Workflow resumed from incomplete step |

### Secret Handling

The event log automatically redacts:
- `sk-*` API keys
- `Bearer` tokens
- Values of keys named `password`, `token`, `secret`, `api_key`, `auth_token`, `access_key`, `private_key`
- Any string matching `token=...`, `password=...`, `secret=...`, `api_key=...` patterns

Redacted values are replaced with `[REDACTED]`.

---

## Safety Model

### Git Dirty Awareness

Before executing loop/workflow steps, the engine checks `git status --porcelain`:
- If uncommitted changes exist, the dirty state is recorded in task metadata.
- The engine does **not** auto-commit.
- The engine does **not** discard changes.

### Path Safety

- All file operations must stay under the current working directory.
- Path traversal (`../../../etc/passwd`) is blocked.
- System directories (`/etc`, `/usr`, `/bin`, `/boot`, `/dev`, `/proc`, `/sys`) are blocked.

### Destructive Command Detection

The engine detects and refuses to execute:
- `rm -rf /` or `rm -rf *`
- `git push --force`
- `git reset --hard`
- `git clean -f`
- `kill -9` / `killall`
- `chmod 777 /`
- `dd if=... of=/dev/...`
- `mkfs`
- `shutdown` / `reboot`
- Writing to system directories

### Environment Safety

- Never prints real env tokens (ANTHROPIC_AUTH_TOKEN is shown as "configured (REDACTED)")
- Does not copy `.env` files into docs
- Does not commit secrets
- Event log sanitizes all secret patterns

---

## /local-tasks Integration

### `/local-tasks view <id>`

Shows:
- Task details (type, title, status, timestamps, prompt, iterations)
- Workflow step results (if workflow task)
- No-op count and last reason (if loop task)
- Git dirty state
- Event log tail (last 10 events)

### `/local-tasks active`

Shows all tasks with status `running`, `queued`, or `waiting`.

---

## /batch Integration

- `/batch <instruction>` creates parent + child tasks deterministically (no model call).
- Output includes hint: `Use /workflows create-from-batch <batch-id> to convert to a workflow (future feature).`
- `/workflows create-from-batch` is documented as future work.

---

## /goal Integration

- `/goal <condition>` sets a goal and queues it.
- `/goal run` or `/goal resume` starts execution using the goal loop runner.
- `/goal status` shows detailed state including evaluator info.
- `/goal clear` cancels the active goal.

---

## Known Limitations

1. **Concurrency**: `concurrency > 1` is parsed and documented but executed sequentially in v0.2.
2. **Timeout enforcement**: `timeout_seconds` on steps is parsed but not enforced.
3. **`/workflows create-from-batch`**: Documented as future work, not implemented.
4. **Interval-based loops**: The interval wait is supported but runs in the foreground (no background scheduling).
5. **Step dependencies**: `depends_on` is parsed and documented but not enforced (sequential execution only).
6. **No cross-session resume**: Loop state is in-memory; only task metadata persists to `.claude/local-tasks.json`.

---

## How to Run Final Smoke Test

### Refined runtime smoke test:

```bash
./run-glm52.sh
```

### Run tests:

```bash
export PATH="$HOME/.bun/bin:$PATH"
bun test tests/
```

### Prepare runtime:

```bash
cd run
node ./scripts/prepare-runtime.mjs
```

Expected output:
```
Prepared runtime workspace: .../run/work
Generated markdown loaders: 29
Generated relative stubs: 128
```

After validation, clean up:
```bash
rm -rf run/work run/dist
```

Keep `run/bun.lock`. `run/node_modules` is generated by `bun install` and is gitignored — it can be kept locally.

---

## Difference Between Old Driver Launcher and Refined Runtime Launcher

| Aspect | Old Driver | Refined Runtime |
|---|---|---|
| Location | External project (no longer used) | This repository (`./run-glm52.sh`) |
| Purpose | Development driver only | Refined runtime for production use |
| Loop Engine | v0.1 (queued only, no execution) | v0.2 (active REPL, subcommands, event log) |
| Workflow Engine | v0.1 (basic parser, no attributes) | v0.2 (frontmatter, attributes, failure policy, resume) |
| Event Log | None | `.claude/local-task-events.jsonl` |
| Safety | Basic safeguards | Git dirty, path safety, destructive command detection |
| Tests | 254 | 338 |
| Modifiable | No — do not modify | Yes — all changes go here |
