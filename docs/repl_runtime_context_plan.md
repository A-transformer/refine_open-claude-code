# REPL Runtime Context Plan

## Goal
Turn /loop, /goal, /fork, /batch, /tasks, /status, /workflows into a real local
runtime that works inside the interactive REPL, persists task state, and preserves
GLM-5.2 / OpenAI-compatible backend behavior.

## Architecture
The existing query path is:
  User input → handlePromptSubmit → processUserInput → QueryEngine.ask → query()

query() is an async generator that yields StreamEvent | Message. It takes
QueryParams which include messages, systemPrompt, canUseTool, toolUseContext.

ToolUseContext carries: tools, mcpClients, abortController, getAppState,
setAppState, readFileState, and more.

## RuntimeContext abstraction
Create a RuntimeContext that captures the essentials needed by runOneTurn:
- cwd, sessionId, parentSessionId
- messages (current conversation)
- toolUseContext (or enough to construct one)
- canUseTool
- abortController
- model/backend config
- hook execution (delegated to toolUseContext)
- session persistence (via recordTranscript)

The key insight: rather than trying to reconstruct ToolUseContext from scratch,
we store a reference to the active REPL's toolUseContext and reuse it.
The REPL already constructs this context for every user turn. We capture it.

## runOneTurn production mode
When RuntimeContext is available:
1. Create a user message from the prompt
2. Call query() with the captured toolUseContext
3. Drain the async generator, collecting messages
4. Record to session via recordTranscript
5. Return the assistant text + updated messages

When RuntimeContext is NOT available:
- Return error: "This command requires an active interactive session runtime context."

## Task persistence
Store tasks in .claude/local-tasks.json as JSON array.
Load on startup. Save on every update.
Only persist safe metadata (no secrets, no raw responses).

## Evaluator model
CLAUDE_CODE_GOAL_EVALUATOR_MODEL env var.
If not set, falls back to ANTHROPIC_MODEL.
Passed to runOneTurn as a model override.

## /fork
With RuntimeContext: runs runOneTurn in background async.
Without: queues task, requires /tasks run <id>.

## /batch
Creates parent + child tasks. Does not execute without /batch --run.
Sequential execution only (no worktree fan-out).

## /workflows
Discovers .claude/workflows/*.md files.
/workflows run <name> creates a workflow task with child tasks per step.
