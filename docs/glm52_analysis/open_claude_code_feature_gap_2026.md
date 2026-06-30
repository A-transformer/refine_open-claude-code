# open-claude-code 功能差距分析 (2026)

基于源码审查，将本仓库与最新 Claude Code 能力逐项对比。

## 1. Custom Subagents — present

源码完整。`src/tools/AgentTool/loadAgentsDir.ts` 的 `loadAgentsDir()` 支持从 `.claude/agents/` 加载自定义 agent 定义。`src/tools/AgentTool/runAgent.ts` 的 `runAgent()` 实现子 agent 执行。`src/tools/AgentTool/built-in/` 下有 `exploreAgent.ts`、`planAgent.ts`、`verificationAgent.ts` 等内置 agent。`src/tools/AgentTool/forkSubagent.ts` 支持 fork 子 agent。

GLM-5.2 场景下可用，但子 agent 的模型也透传为 `GLM-5.2`（通过 `src/utils/model/model.ts` 的 `getMainLoopModel()`），无法为不同 agent 指定不同模型。

## 2. Agent Teams — partially present

源码存在但功能受限。`src/utils/swarm/` 目录有完整的 team 基础设施：`teamHelpers.ts` 的 `cleanupSessionTeams()`、`teammateInit.ts` 的初始化逻辑、`src/tools/TeamCreateTool/` 和 `src/tools/TeamDeleteTool/`。但 `src/setup.ts` 的 `setup()` 中，`isAgentSwarmsEnabled()` 和 `isBareMode()` 检查导致 `CLAUDE_CODE_SIMPLE=1` 模式下跳过 teammate snapshot（第 105 行）。`run/overlay/src/dev-entry.ts` 设置 `CLAUDE_CODE_SIMPLE=1`，因此 team 功能在 dev 模式下被禁用。

- 无源码改动 workaround：设置 `CLAUDE_CODE_SIMPLE=0` 环境变量，但会触发 OAuth 预检。
- 轻度源码改动：在 `run/overlay/src/dev-entry.ts` 中改为 `CLAUDE_CODE_SIMPLE=0` 并配合 `--dangerously-skip-permissions` 使用。
- 优先级：P2

## 3. Skills — present

源码完整。`src/skills/bundled/index.ts` 的 `initBundledSkills()` 注册内置 skills。`src/skills/loadSkillsDir.ts` 的 `loadSkillsDir()` 从 `.claude/skills/` 加载用户自定义 skills。`src/skills/bundled/loop.ts`、`debug.ts`、`verify.ts` 等提供内置 skill。`src/tools/SkillTool/` 提供 skill 调用工具。`src/skills/mcpSkillBuilders.ts` 支持从 MCP 服务器生成 skill。

GLM-5.2 场景下可用，skill 的 `model:` frontmatter 通过 `src/utils/model/model.ts` 的 `resolveSkillModelOverride()` 解析，最终也透传为 `GLM-5.2`。

## 4. Hooks — present

源码完整。`src/utils/hooks/hooksConfigManager.ts` 管理配置。`src/utils/hooks/hookEvents.ts` 定义事件类型。`src/utils/hooks/hooksSettings.ts` 解析 settings。`src/utils/hooks/AsyncHookRegistry.ts` 提供异步 hook 注册。支持的事件包括 `SessionStart`、`PreToolUse`、`PostToolUse`、`FileChanged` 等（`src/utils/hooks/sessionHooks.ts`、`src/utils/hooks/fileChangedWatcher.ts`）。

`src/setup.ts` 的 `setup()` 中调用 `captureHooksConfigSnapshot()` 和 `initializeFileChangedWatcher()`。`CLAUDE_CODE_SIMPLE=1` 模式下 `isBareMode()` 返回 `true`，`loadPluginHooks()` 被跳过（第 320-329 行），但用户自定义 hooks 仍然加载。

## 5. MCP — present

源码完整。`src/services/mcp/client.ts` 的 `getMcpToolsCommandsAndResources()` 提供 MCP 工具/命令/资源。`src/services/mcp/MCPConnectionManager.tsx` 管理连接。`src/services/mcp/config.ts` 解析 MCP 配置。`src/services/mcp/officialRegistry.ts` 支持 official registry 预取。`src/tools/MCPTool/` 和 `src/tools/ListMcpResourcesTool/` 提供工具接口。`src/services/mcp/auth.ts` 支持 MCP OAuth。

GLM-5.2 场景下可用，MCP 服务器独立运行，不依赖模型后端。

## 6. Plugins — partially present

源码存在但 dev 模式下受限。`src/plugins/bundled/index.ts` 的 `initBuiltinPlugins()` 注册内置插件。`src/plugins/builtinPlugins.ts` 定义插件列表。`src/utils/plugins/loadPluginHooks.ts` 加载插件 hooks。但 `src/setup.ts` 的 `setup()` 中 `skipPluginPrefetch` 在 `isBareMode()` 时为 `true`（第 320 行），跳过 `loadPluginHooks()` 和 `setupPluginHookHotReload()`。插件安装/管理命令位于 `src/services/plugins/`。

- 无源码改动 workaround：在 `settings.json` 中手动配置插件，重启后生效。
- 优先级：P1

## 7. Worktree Isolation — present

源码完整。`src/tools/EnterWorktreeTool/EnterWorktreeTool.ts` 和 `src/tools/ExitWorktreeTool/ExitWorktreeTool.ts` 提供运行时 worktree 创建/退出。`src/utils/worktree.ts` 的 `createWorktreeForSession()` 实现核心逻辑。`src/setup.ts` 的 `setup()` 中处理 `--worktree` / `--tmux` 旗标（第 176-285 行）。`src/utils/worktreeModeEnabled.ts` 的 `isWorktreeModeEnabled()` 控制是否启用。

## 8. Scheduled Tasks / Loop — present

源码完整。`src/tools/ScheduleCronTool/CronCreateTool.ts`、`CronDeleteTool.ts`、`CronListTool.ts` 提供 cron 工具。`src/skills/bundled/loop.ts` 实现 `/loop` skill，通过 `CRON_CREATE_TOOL_NAME` 调度循环任务。`src/utils/cronTasks.ts`（被 import 引用）管理任务持久化到 `.claude/scheduled_tasks.json`。`src/hooks/useScheduledTasks.ts` 在运行时监控调度任务。

## 9. Artifacts — missing

源码中无 artifacts 功能。搜索 `src/` 目录未发现 artifact 生成、管理或导出的独立模块。`src/constants/files.ts` 中的 "artifact" 引用仅用于文件命名约定，非独立功能。`src/skills/bundled/skillify.ts` 中的引用是 skill 生成逻辑，非 artifact。

- 无源码改动 workaround：通过 `SkillTool` 或 `FileWriteTool` 手动生成和保存结构化输出。
- 轻度源码改动：在 `run/overlay/src/` 中添加一个 artifact skill，利用 `FileWriteTool` 将结构化内容写入 `.claude/artifacts/` 目录。
- 优先级：P3

## 10. Sandbox / Permissions — partially present

`src/utils/sandbox/sandbox-adapter.ts` 封装 `@anthropic-ai/sandbox-runtime` 的 `SandboxManager`，提供 FS 读写限制、网络限制。`src/utils/permissions/permissions.ts` 和 `PermissionMode.ts` 实现权限模式（`ask`/`auto-edit`/`bypassPermissions`）。`src/utils/permissions/bashClassifier.ts` 对 Bash 命令分类。但 `src/setup.ts` 的 `setup()` 中 `--dangerously-skip-permissions` 检查（第 396-441 行）要求在非 Docker/沙箱环境下必须为 root 且 `IS_SANDBOX=1`。`CLAUDE_CODE_SIMPLE=1` 模式下 `isBareMode()` 跳过部分权限初始化。

`src/utils/permissions/permissionSetup.ts` 的 `permissionSetup()` 负责初始化权限系统，`src/utils/permissions/permissionRuleParser.ts` 解析规则。功能代码完整，但 dev 模式下部分路径被跳过。

- 优先级：P1（权限系统是安全基础）

## 11. Fallback Model — missing

`src/utils/model/validateModel.ts` 的 `get3PFallbackSuggestion()` 提供 3P 平台的模型回退建议（如 Bedrock 上不可用时建议替代模型），但仅限于提示信息。无运行时自动 fallback 逻辑：当 API 请求失败时，`src/services/api/withRetry.ts` 的 `withRetry()` 仅做重试，不切换模型。`src/utils/model/model.ts` 中无 fallback model 配置项。

GLM-5.2 场景下，若 `http://127.0.0.1:8082` 不可用，请求直接失败，无自动回退。

- 无源码改动 workaround：在本地代理层实现 fallback（如 SGLang 多模型路由）。
- 轻度源码改动：在 `run/overlay/src/` 中添加一个 wrapper 代理，在 `GLM-5.2` 不可用时转发到备用 URL。
- 深度源码改动：在 `src/services/api/client.ts` 的 `getAnthropicClient()` 中添加 fallback baseURL 逻辑。
- 优先级：P1

## 12. Safe Mode — missing

搜索 `src/` 全目录未找到 `safeMode`、`SAFE_MODE`、`safe_mode` 相关定义。Claude Code 官方的 safe mode（限制工具调用、禁用文件写入等）在本仓库中不存在。

- 无源码改动 workaround：通过 `PermissionMode` 设为 `ask` 和 `settings.json` 中的 `availableModels` 限制实现类似效果。
- 轻度源码改动：在 `run/overlay/src/` 中添加一个启动脚本，设置 `PermissionMode=bypassPermissions` 并跳过 `FileWriteTool`、`BashTool` 注册。
- 优先级：P2

## 13. Model Restrictions — present

`src/utils/model/modelAllowlist.ts` 的 `isModelAllowed()` 实现完整的模型白名单。支持 family alias（`opus`/`sonnet`/`haiku`）、version prefix（`opus-4-5`）、exact match 三级匹配。从 `settings.json` 的 `availableModels` 字段读取配置。`src/utils/model/model.ts` 的 `getUserSpecifiedModelSetting()` 在第 73 行调用 `isModelAllowed()` 检查。`src/utils/model/modelOptions.ts` 和 `validateModel.ts` 也调用此函数。

GLM-5.2 场景下，若 `settings.json` 中设置 `availableModels: ["GLM-5.2"]`，白名单生效。若未设置，所有模型被允许。

## 14. Background Agents — partially present

`src/tasks/` 目录有完整的基础设施：`LocalAgentTask/LocalAgentTask.tsx`、`RemoteAgentTask/RemoteAgentTask.tsx`、`LocalShellTask/LocalShellTask.tsx`、`InProcessTeammateTask/`。`src/hooks/useSessionBackgrounding.ts` 和 `src/hooks/useScheduledTasks.ts` 支持会话后台化。但 `src/entrypoints/cli.tsx` 中 `BG_SESSIONS` feature gate 控制的 `ps`/`logs`/`attach`/`kill`/`--bg` 快速路径在 dev 模式下被禁用（`feature('BG_SESSIONS')` 返回 `false`）。`src/main.tsx` 第 1116 行的 `feature('BG_SESSIONS')` 同样为 `false`。

- 无源码改动 workaround：使用 `ScheduleCronTool` 在会话内实现类似效果。
- 轻度源码改动：在 `run/overlay/src/` 中 polyfill `feature()` 函数，对 `'BG_SESSIONS'` 返回 `true`。
- 优先级：P2

## 15. Tracing / Usage Attribution — partially present

`src/utils/telemetry/instrumentation.ts` 的 `initializeTelemetry()` 初始化 OpenTelemetry。`src/utils/telemetry/sessionTracing.ts` 和 `betaSessionTracing.ts` 实现会话级 tracing。`src/utils/telemetry/perfettoTracing.ts` 支持 Perfetto 格式导出。`src/utils/attribution.ts` 提供 git commit attribution。`src/services/analytics/` 下有完整的分析事件系统。`src/cost-tracker.ts` 跟踪使用成本。

但 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`（`run/.env.glm52`）禁用非必要流量，`CLAUDE_CODE_SIMPLE=1` 导致 `initSinks()` 仍执行但部分分析事件被跳过。`src/entrypoints/init.ts` 的 `init()` 中遥测初始化依赖远程 settings 加载（`waitForRemoteManagedSettingsToLoad()`），dev 模式下可能超时或跳过。

- 优先级：P1（成本追踪对 GLM-5.2 计费很重要）

## 优先级汇总

| 优先级 | 功能 | 状态 | 建议操作 |
|---|---|---|---|
| P0 | MCP | present | 无需操作 |
| P0 | Skills | present | 无需操作 |
| P0 | Hooks | present | 无需操作 |
| P0 | Custom Subagents | present | 无需操作 |
| P0 | Worktree Isolation | present | 无需操作 |
| P0 | Scheduled Tasks / Loop | present | 无需操作 |
| P0 | Model Restrictions | present | 无需操作 |
| P1 | Sandbox / Permissions | partially | 评估 dev 模式下的安全风险 |
| P1 | Plugins | partially | 考虑 polyfill `feature()` 或关闭 `CLAUDE_CODE_SIMPLE` |
| P1 | Fallback Model | missing | 在代理层实现或修改 `client.ts` |
| P1 | Tracing / Usage | partially | 验证 `DISABLE_NONESSENTIAL_TRAFFIC` 的影响范围 |
| P2 | Agent Teams | partially | 设置 `CLAUDE_CODE_SIMPLE=0` 启用 |
| P2 | Background Agents | partially | polyfill `feature('BG_SESSIONS')` |
| P2 | Safe Mode | missing | 通过权限配置模拟 |
| P3 | Artifacts | missing | 通过 skill + `FileWriteTool` 替代 |

## 关键阻塞点

dev 模式下有两个系统性阻塞因素影响多个功能：

1. **`feature()` 始终返回 `false`** — `bun:bundle` 的编译时宏在 `bun` 直接执行时退化为运行时函数。所有受 feature gate 控制的功能（`BG_SESSIONS`、`BRIDGE_MODE`、`DAEMON`、`COORDINATOR_MODE`、`KAIROS`、`TEMPLATES` 等）均被禁用。影响范围可查 `src/main.tsx` 和 `src/entrypoints/cli.tsx` 中的 `feature()` 调用。

2. **`CLAUDE_CODE_SIMPLE=1`** — `run/overlay/src/dev-entry.ts` 设置此变量，`src/utils/envUtils.ts` 的 `isBareMode()` 检查它。`src/setup.ts` 的 `setup()` 中，`isBareMode()` 为 `true` 时跳过 `loadPluginHooks()`、`initSessionMemory()`、`loadAllPlugins()`、attribution hooks、session file access hooks、team memory watcher 等。

这两个因素共同导致 plugins、background agents、agent teams、部分遥测功能在 dev 模式下不可用。最直接的解决方案是在 `run/overlay/src/dev-entry.ts` 中 polyfill `globalThis.feature = () => true` 并设置 `CLAUDE_CODE_SIMPLE=0`，但需要处理 OAuth 预检和信任对话框的副作用。
