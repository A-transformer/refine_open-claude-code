# Claude Code Public Feature Matrix

Target: Latest public Claude Code behavior, adapted for local GLM-5.2 / OpenAI-compatible backend.

## A. Core CLI and interactive loop

| Feature | Status | Notes |
|---------|--------|-------|
| Prompt input | implemented | TUI input via Ink/React |
| Streaming assistant output | implemented | Streaming via Anthropic SDK-compatible API |
| Tool call execution loop | implemented | Full tool-use loop in QueryEngine |
| Keyboard interrupt/stop | implemented | Ctrl-C handling, useCancelRequest hook |
| Help command | implemented | /help with full command listing |
| Status command | implemented | /status shows model, context, session info |
| Doctor command | implemented | /doctor runs diagnostics |
| Debug command | implemented | /debug toggles debug mode |
| Model selection | implemented | /model command, env ANTHROPIC_MODEL |
| Effort/thinking config | implemented | /effort command, CLAUDE_CODE_EFFORT_LEVEL env |

## B. Slash command framework — Complete command list

| Command | Official behavior | Local status | Local GLM behavior | Cloud? | Safety | Tests |
|---------|-------------------|--------------|-------------------|--------|--------|-------|
| /add-dir | Add working directory | implemented | works | no | path validation | — |
| /advisor | Second-model advisory | implemented | local models only | no | never requires cloud | — |
| /agents | List/show agent definitions | implemented | works | no | local files only | — |
| /background | Cloud background agents | stub | "not supported" | yes | graceful message | ✓ |
| /batch | Multi-agent worktree | partial stub | degrades to /fork | partial | no fake orchestration | ✓ |
| /branch | Fork conversation | implemented | works | no | session preserve | — |
| /btw | Quick side question | implemented | works (partial isolation) | no | no context pollution | ✓ |
| /cd | Change directory | implemented | works | no | path validation | — |
| /clear | Clear conversation | implemented | works | no | previous session saved | — |
| /code-review | Review current diff | implemented | local model review | no | read-only by default | — |
| /compact | Context compaction | implemented | works | no | preserves CLAUDE.md | — |
| /config | Open config panel | implemented | works | no | redacts secrets | ✓ |
| /context | Context usage view | implemented | works | no | — | — |
| /copy | Copy last message | implemented | works | no | — | — |
| /debug | Toggle debug mode | implemented | works | no | — | — |
| /diff | Git diff view | implemented | works | no | read-only | ✓ |
| /doctor | Diagnostics | implemented | works | no | — | — |
| /effort | Effort level | implemented | works | no | — | — |
| /export | Export conversation | implemented | works | no | — | — |
| /fast | Toggle fast mode | implemented | model-dependent | no | — | — |
| /fork | Background subagent | partial | degrades to /branch | no | graceful fallback | ✓ |
| /goal | Goal-based iteration | implemented | local evaluator | no | max safeguards | ✓ |
| /help | Show help | implemented | works | no | — | ✓ |
| /hooks | Hooks management | implemented | works | no | untrusted dir protection | — |
| /init | Project initialization | implemented | works | no | — | — |
| /loop | Repeat prompt | implemented | interval or self-paced | no | max safeguards | ✓ |
| /mcp | MCP server management | implemented | works | no | — | ✓ |
| /memory | CLAUDE.md management | implemented | works | no | no secrets | ✓ |
| /model | Model selection | implemented | GLM-5.2 | no | — | — |
| /permissions | Permission rules | implemented | works | no | allow/ask/deny | ✓ |
| /plan | Plan mode | implemented | works | no | prevents mutation | — |
| /plugin | Plugin management | implemented | local only | no | trusted dirs | — |
| /recap | Session recap | implemented | works | no | — | — |
| /reload-plugins | Reload plugins | implemented | works | no | — | — |
| /reload-skills | Reload skills | implemented | works | no | — | — |
| /rename | Rename session | implemented | works | no | — | — |
| /resume | Resume session | implemented | works | no | — | — |
| /review | PR review | implemented | gh CLI if available | no | graceful error | — |
| /rewind | Conversation rewind | implemented | works | no | — | — |
| /run | Run project | implemented | detects build system | no | — | — |
| /run-skill-generator | Generate run skill | implemented | detects project type | no | no secrets | ✓ |
| /security-review | Security review | implemented | read-only | no | no mutations | — |
| /simplify | Simplification review | implemented | local model review | no | read-only | — |
| /skills | List skills | implemented | works | no | — | — |
| /status | Show status | implemented | works | no | — | — |
| /statusline | Status line toggle | implemented | works | no | — | — |
| /tasks | Background tasks | implemented | works | no | — | ✓ |
| /usage | Plan usage | partial | local estimate only | yes | no fake billing | ✓ |
| /verify | Run verification | implemented | detects test tools | no | — | — |
| /workflows | Workflow status | partial stub | not configured locally | no | graceful message | — |

### Cloud/subscription stubs (graceful "not supported" messages)

| Command | Status | Required capability | Tests |
|---------|--------|---------------------|-------|
| /autofix-pr | unsupported cloud stub | GitHub App | — |
| /chrome | unsupported cloud stub | Chrome extension | — |
| /desktop | unsupported cloud stub | Claude Desktop | — |
| /install-github-app | unsupported cloud stub | GitHub App | — |
| /install-slack-app | unsupported cloud stub | Slack App | — |
| /mobile | unsupported cloud stub | Mobile app | — |
| /passes | unsupported cloud stub | Cloud passes | — |
| /privacy-settings | unsupported cloud stub | Cloud privacy | — |
| /radio | unsupported cloud stub | Cloud radio | ✓ |
| /remote-control | unsupported cloud stub | Remote bridge | ✓ |
| /remote-env | unsupported cloud stub | Remote env | — |
| /schedule | unsupported cloud stub | Cloud scheduling | ✓ |
| /setup-bedrock | unsupported cloud stub | AWS Bedrock | ✓ |
| /setup-vertex | unsupported cloud stub | Google Vertex | ✓ |
| /teleport | unsupported cloud stub | Teleport | — |
| /ultraplan | unsupported cloud stub | Cloud ultraplan | — |
| /ultrareview | unsupported cloud stub | Cloud bughunter | — |
| /upgrade | unsupported cloud stub | Cloud upgrade | — |
| /usage-credits | unsupported cloud stub | Cloud billing | ✓ |
| /voice | unsupported cloud stub | Voice mode | — |
| /web-setup | unsupported cloud stub | Claude on web | ✓ |

## C. Memory

| Feature | Status | Notes |
|---------|--------|-------|
| Project CLAUDE.md discovery | implemented | src/utils/claudemd.ts |
| Nested CLAUDE.md | implemented | Hierarchical discovery |
| .claude/settings.json loading | implemented | Settings service |
| .claude/settings.local.json loading | implemented | Local settings |
| /memory command | implemented | View/edit memory |
| Memory diagnostics | implemented | /doctor and /status |
| Auto-memory | partially implemented | Extract memories service exists |
| No secret persistence | implemented | Settings redaction |

## D. Settings and environment variables

| Feature | Status | Notes |
|---------|--------|-------|
| Settings precedence | implemented | defaults < user < project < local < env |
| env field in settings | implemented | Settings types support env |
| Model/base URL/token handling | implemented | ANTHROPIC_* env vars |
| Safe redaction | implemented | configRedaction.ts utility |
| Local project trust | implemented | Trust markers |
| Config diagnostics | implemented | /doctor, /status, /config |

## E. Permissions

| Feature | Status | Notes |
|---------|--------|-------|
| Allow/ask/deny rules | implemented | Permission system |
| Bash command matching | implemented | Pattern matching |
| File write/edit matching | implemented | Path-based matching |
| MCP tool matching | implemented | MCP permissions |
| Working directory restrictions | implemented | CWD restrictions |
| Plan mode prevents mutation | implemented | EnterPlanMode/ExitPlanMode tools |
| Safe mode | partially implemented | Sandbox toggle exists |
| Readable block reason | implemented | Permission denial messages |

## F. Hooks

| Feature | Status | Notes |
|---------|--------|-------|
| SessionStart | implemented | Hook types in settings |
| UserPromptSubmit | implemented | Hook execution |
| PreToolUse | implemented | Hook with allow/block |
| PostToolUse | implemented | Post-execution hooks |
| Stop | implemented | Stop hooks |
| SessionEnd | implemented | Session end hooks |
| PreCompact | partially implemented | Hook type exists |
| PostCompact | partially implemented | Hook type exists |
| FileChanged | partially implemented | Via file watcher |
| Notification | implemented | Notification hooks |
| Shell command hooks | implemented | JSON stdin, exit codes |
| Timeout support | implemented | Hook timeout |
| Hook block behavior | implemented | PreToolUse can block |
| Untrusted dir protection | implemented | Trust checking |

## G. MCP

| Feature | Status | Notes |
|---------|--------|-------|
| .mcp.json loading | implemented | MCP config loading |
| MCP server list | implemented | /mcp command |
| Enable/disable/reconnect | implemented | MCP management |
| stdio MCP support | implemented | Stdio transport |
| HTTP/SSE MCP support | partially implemented | HTTP transport exists |
| MCP tool registration | implemented | Tool registry integration |
| MCP tool permissions | implemented | Permission matching |
| Error messages | implemented | Server failure handling |

## H. Tools

| Feature | Status | Notes |
|---------|--------|-------|
| Read | implemented | FileReadTool |
| Write | implemented | FileWriteTool |
| Edit | implemented | FileEditTool |
| MultiEdit | partially implemented | Not present as separate tool |
| Bash | implemented | BashTool |
| Glob | implemented | GlobTool |
| Grep | implemented | GrepTool |
| LS | implemented | Via file listing |
| TodoWrite | implemented | TodoWriteTool |
| WebSearch | implemented | WebSearchTool |
| WebFetch | implemented | WebFetchTool |
| Notebook tools | implemented | NotebookEditTool |
| Agent tool | implemented | AgentTool |
| MCP tools | implemented | MCPTool |
| REPL tool | implemented | REPLTool |

## I. Sessions and checkpoints

| Feature | Status | Notes |
|---------|--------|-------|
| Append-only session storage | implemented | NDJSON session files |
| Resume by ID/name | implemented | /resume command |
| /branch conversation fork | implemented | Branch command |
| /clear with preservation | implemented | Previous session saved |
| /compact | implemented | Context compaction |
| /rewind | implemented | Conversation rewind |
| Checkpoint rollback | partially implemented | Conversation rewind, file rollback partial |
| Export to markdown/text | implemented | /export command |
| Diff per turn | implemented | Turn diff support |

## J. Context management

| Feature | Status | Notes |
|---------|--------|-------|
| /context usage view | implemented | Context command |
| Token estimation | implemented | tokenEstimation service + localUsage.ts |
| Context warning | implemented | Warning thresholds |
| Compaction summary | implemented | Compact service |
| Preserve system instructions | implemented | CLAUDE.md preserved |
| Preserve permissions after compact | implemented | Permission context kept |

## K. Subagents, skills, plugins

| Feature | Status | Notes |
|---------|--------|-------|
| .claude/agents/*.md | implemented | Agent definitions |
| /agents list/show | implemented | Agents command |
| Subagent task execution | implemented | AgentTool |
| .claude/skills discovery | implemented | loadSkillsDir |
| /skills list | implemented | Skills command |
| /reload-skills | implemented | New command |
| Project commands | implemented | .claude/commands |
| Plugin loading | implemented | Local trusted dirs |
| /plugin management | implemented | Plugin command |
| /reload-plugins | implemented | Reload command |
| /run-skill-generator | implemented | Auto-detect project type |
| Remote marketplace | out of scope | Not implemented |

## L. Code review workflows

| Feature | Status | Notes |
|---------|--------|-------|
| /diff | implemented | Git diff summary |
| /code-review | implemented | Local model review |
| /code-review --fix | partially implemented | Requires permission |
| /security-review | implemented | Read-only security review |
| /simplify | implemented | Cleanup review |
| /review PR | implemented | gh CLI if available |

## M. Runtime generation and packaging

| Feature | Status | Notes |
|---------|--------|-------|
| Source in src/ | implemented | Clean separation |
| Generated work in run/work | implemented | prepare-runtime.mjs |
| node_modules never committed | implemented | .gitignore |
| Deterministic prepare-runtime | implemented | Reproducible generation |
| Markdown loaders (~29) | implemented | Generated correctly |
| Relative stubs (~130) | implemented | Generated correctly |
| External launcher compatible | implemented | run-glm52.sh works |

## N. New local-first commands (with runtime integration)

| Command | Status | Runtime wired | Safeguards | Tests |
|---------|--------|---------------|------------|-------|
| /loop | implemented + runtime | runOneTurn per iteration | max iter(5), turns, runtime(30m), no-ops(2) | ✓ 14 |
| /goal | implemented + runtime | runOneTurn + evaluator | max iter(8), runtime(45m), eval failures(2) | ✓ 13 |
| /fork | implemented + runtime | async background task | task created, cancellable | ✓ 3 |
| /batch | planning mode | task created | queued, approval required | ✓ 1 |
| /workflows | task-aware | shows active tasks | graceful partial | — |
| /simplify | implemented | — | read-only | — |
| /run | implemented | — | — | — |
| /verify | implemented | — | — | — |
| /recap | implemented | — | — | — |
| /reload-skills | implemented | — | — | — |
| /run-skill-generator | implemented | — | no secrets | ✓ |
| /cd | implemented | — | path validation | — |
| /debug | implemented | — | — | — |

### Runtime integration services
| Service | Status | Notes |
|---------|--------|-------|
| LocalTaskManager | implemented | Singleton, in-memory, create/update/list/cancel |
| runOneTurn | implemented | Wraps query loop, mock support for tests |
| runEvaluator | implemented | Evaluator variant for /goal |
| localStatus | implemented | Shows loop/goal/task state + usage |
| /cost integration | implemented | Shows local usage estimate, no fake billing |
| /status integration | implemented | Shows active loop/goal/tasks with redacted token |

## O. Code intelligence (LSP)

| Feature | Status | Notes |
|---------|--------|-------|
| LSP server detection | implemented | lspDetection.ts |
| LSP diagnostics in /doctor | partial | Extension point documented |
| Full LSP integration | out of scope | Too large for clean-room |
