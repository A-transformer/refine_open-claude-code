# open-claude-code 严格运行时功能审计

基于严格定义重新审计。运行时路径：`run-glm52.sh` → `source .env.glm52` → `bun run prepare-runtime` → `bun work/src/dev-entry.ts` → `cli.tsx` → `main.tsx`。

两个系统性阻塞因素贯穿所有判断：

- **F1**: `feature()` 来自 `bun:bundle`，dev 模式下始终返回 `false`。影响点见 `src/tools.ts` 第 29/36/39/42/46/50 行、`src/commands.ts` 第 63/67/70/73/77/80/83/86/91/96/101/104/108/113/118 行、`src/main.tsx` 第 76/80/171/337/548/559/577/612/647/685/706/963/1050/1058/1116/1399/1477/1571/1608/1642/1728/1769/1872/1910/1945/2184/2197/2206/2246/2258/2518/2647/2663/2915/2918/3035/3156 行。
- **F2**: `CLAUDE_CODE_SIMPLE=1`（`run/overlay/src/dev-entry.ts` 第 24 行），`src/utils/envUtils.ts` 的 `isBareMode()` 第 60-64 行返回 `true`，导致 `src/setup.ts` 的 `setup()` 跳过 `loadPluginHooks()`、`initSessionMemory()`、attribution hooks、team memory watcher 等。

## 1. Custom Subagents — partial

源码完整：`src/tools/AgentTool/loadAgentsDir.ts` 的 `loadAgentsDir()` 加载 `.claude/agents/` 定义，`src/tools/AgentTool/runAgent.ts` 的 `runAgent()` 执行子 agent。`AgentTool` 在 `src/tools.ts` 第 3 行无条件导入，不受 `feature()` 阻塞。

但 `src/tools/AgentTool/AgentTool.tsx` 第 111 行 `feature('KAIROS')` 控制 input schema 字段（`isEnabled` 字段在 F1 下被 omit），第 223/553 行 `feature('COORDINATOR_MODE')` 控制协调模式分支被跳过。核心子 agent 执行不受影响。

- 降级理由：核心可用但 KAIROS 增强字段和 coordinator 模式被 F1 禁用，无法验证 GLM-5.2 对 subagent prompt 的实际响应质量。
- Smoke test needed：是 — 创建 `.claude/agents/test.md`，启动后输入 "use the test agent to list files"，验证 `runAgent()` 是否被调用。
- Development ROI：high

## 2. Agent Teams — partial

`src/utils/agentSwarmsEnabled.ts` 的 `isAgentSwarmsEnabled()` 第 24-44 行：非 ant 用户需要 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` 或 `--agent-teams` 旗标，且 GrowthBook gate `tengu_amber_flint` 通过。dev 模式下 GrowthBook 初始化依赖远程 settings（`src/entrypoints/init.ts` 的 `init()`），`CLAUDE_CODE_SIMPLE=1` 时可能未加载，`getFeatureValue_CACHED_MAY_BE_STALE()` 返回默认值。

`src/setup.ts` 第 105 行：`!isBareMode() && isAgentSwarmsEnabled()` — F2 使 `isBareMode()` 为 `true`，teammate snapshot 被跳过。`src/setup.ts` 第 365 行 `feature('TEAMMEM')` 控制 team memory watcher，F1 下为 `false`。`src/tools/TeamCreateTool/` 和 `TeamDeleteTool/` 不受 `feature()` 阻塞，但依赖 team 基础设施。

- 降级理由：F1 + F2 双重阻塞，GrowthBook gate 无法验证。
- Smoke test needed：是 — 设置 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` 和 `CLAUDE_CODE_SIMPLE=0`，验证 `/agents` 命令是否可用。
- Development ROI：medium

## 3. Skills — partial

`src/skills/bundled/index.ts` 的 `initBundledSkills()` 在 `src/main.tsx` 第 1925 行调用，不受 F1/F2 阻塞。`src/skills/loadSkillsDir.ts` 的 `loadSkillsDir()` 加载 `.claude/skills/`。`src/tools/SkillTool/SkillTool.ts` 在 `src/tools.ts` 第 4 行无条件导入。

但 `src/tools/SkillTool/SkillTool.ts` 第 108 行 `feature('EXPERIMENTAL_SKILL_SEARCH')` 控制 `remoteSkillModules`，F1 下为 `null`，远程 skill 搜索不可用。`src/commands.ts` 第 550 行 `feature('MCP_SKILLS')` 控制 MCP skill 生成，F1 下被跳过。`src/skills/bundled/loop.ts` 依赖 `CRON_CREATE_TOOL_NAME`，但 `CronCreateTool` 受 `feature('AGENT_TRIGGERS')` 阻塞（见 Section 8）。

- 降级理由：内置 skill 注册不受阻，但 `/loop` skill 依赖的 cron 工具被 F1 禁用。远程 skill 搜索被 F1 禁用。
- Smoke test needed：是 — 启动后输入 `/skills`，验证内置 skill 列表。
- Development ROI：high

## 4. Hooks — partial

`src/utils/hooks/hooksConfigManager.ts` 管理配置，`src/utils/hooks/hooksSettings.ts` 解析 `settings.json` 中的 hooks。`src/setup.ts` 第 166 行 `captureHooksConfigSnapshot()` 和第 172 行 `initializeFileChangedWatcher()` 无条件执行，不受 F2 阻塞。

但 `src/setup.ts` 第 320-329 行：`skipPluginPrefetch` 在 `isBareMode()` 时为 `true`，`loadPluginHooks()` 和 `setupPluginHookHotReload()` 被跳过。用户自定义 hooks（在 `settings.json` 中配置的）仍通过 `captureHooksConfigSnapshot()` 加载，但插件提供的 hooks 不可用。

- 降级理由：用户自定义 hooks 可用，但 plugin hooks 被 F2 禁用，hot-reload 不可用。
- Smoke test needed：是 — 在 `settings.json` 中配置 `PreToolUse` hook 执行 `echo test`，验证是否触发。
- Development ROI：high

## 5. MCP — partial

`src/services/mcp/client.ts` 的 `getMcpToolsCommandsAndResources()` 提供工具/命令/资源。`src/tools/MCPTool/MCPTool.ts` 不受 `feature()` 阻塞。`src/services/mcp/officialRegistry.ts` 的 `prefetchOfficialMcpUrls()` 在 `src/main.tsx` 中调用。

但 `src/services/mcp/auth.ts` 的 MCP OAuth 依赖网络连接，`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`（`run/.env.glm52` 第 9 行）可能影响 registry 预取。`src/services/mcp/officialRegistry.ts` 的 `prefetchOfficialMcpUrls()` 是否被 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 跳过需验证。

- 降级理由：MCP 工具本身不受 F1/F2 阻塞，但 official registry 预取可能被 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 影响，未经运行时验证。
- Smoke test needed：是 — 在 `.claude/settings.json` 中配置一个 stdio MCP 服务器，启动后验证 `/mcp` 命令。
- Development ROI：high

## 6. Plugins — partial

`src/plugins/bundled/index.ts` 的 `initBuiltinPlugins()` 在 `src/main.tsx` 第 1924 行调用，不受 F1 阻塞。但 `src/main.tsx` 第 1919-1925 行的注释说明：`initBuiltinPlugins()` 和 `initBundledSkills()` 在 `!isBareMode()` 时才执行（被 `if` 包裹）。F2 使 `isBareMode()` 为 `true`，插件注册被跳过。

`src/setup.ts` 第 320 行 `skipPluginPrefetch` 为 `true`，`loadPluginHooks()` 被跳过。`src/services/plugins/` 下的插件管理命令可能依赖 GrowthBook 初始化。

- 降级理由：F2 阻塞 `initBuiltinPlugins()` 和 `loadPluginHooks()`。
- Smoke test needed：否 — 源码路径明确被 F2 阻塞。
- Development ROI：medium

## 7. Worktree Isolation — partial

`src/tools/EnterWorktreeTool/EnterWorktreeTool.ts` 不受 `feature()` 阻塞。`src/utils/worktree.ts` 的 `createWorktreeForSession()` 实现核心逻辑。`src/setup.ts` 第 176-285 行处理 `--worktree` / `--tmux` 旗标。

但 `src/setup.ts` 第 249-269 行的 tmux 创建路径中，`src/utils/worktree.ts` 的 `generateTmuxSessionName()` 和 `createTmuxSessionForWorktree()` 可能依赖 `feature()` 控制的 UDS messaging（F1 阻塞 `feature('UDS_INBOX')`）。`src/entrypoints/cli.tsx` 第 248-274 行的 `--worktree --tmux` 快速路径受 `feature()` 门控的 `isWorktreeModeEnabled()` 检查，但 `src/utils/worktreeModeEnabled.ts` 的 `isWorktreeModeEnabled()` 实际读 settings，不受 F1 影响。

- 降级理由：工具代码不受 F1 阻塞，但 tmux 集成路径未经运行时验证，且 `--worktree` 旗标需要 git 仓库环境。
- Smoke test needed：是 — 在 git 仓库中执行 `bun work/src/dev-entry.ts --worktree`，验证 worktree 是否创建。
- Development ROI：low

## 8. Scheduled Tasks / Loop — missing

`src/tools/ScheduleCronTool/CronCreateTool.ts` 受 `src/tools.ts` 第 29 行 `feature('AGENT_TRIGGERS')` 控制，F1 下 `cronTools` 为空数组 `[]`。`/loop` skill（`src/skills/bundled/loop.ts`）依赖 `CRON_CREATE_TOOL_NAME`，工具未注册时 skill 无法执行。`src/hooks/useScheduledTasks.ts` 无 `feature()` 门控，但调度的任务需要 `CronCreateTool` 注册才能创建。

- 降级理由：F1 完全阻塞 `CronCreateTool`/`CronDeleteTool`/`CronListTool` 注册，`/loop` skill 失去依赖。
- Smoke test needed：否 — `src/tools.ts` 第 29 行明确 `feature('AGENT_TRIGGERS') ? [...] : []`，F1 下为 `[]`。
- Development ROI：high（polyfill `feature` 后即可解锁）

## 9. Artifacts — missing

无源码实现。`src/constants/files.ts` 中的 "artifact" 仅用于文件命名。无独立模块、工具或命令。

- Smoke test needed：否
- Development ROI：low

## 10. Sandbox / Permissions — partial

`src/utils/sandbox/sandbox-adapter.ts` 封装 `@anthropic-ai/sandbox-runtime`。`src/utils/permissions/permissions.ts` 和 `PermissionMode.ts` 实现权限模式。`src/utils/permissions/bashClassifier.ts` 对 Bash 命令分类。`src/setup.ts` 第 396-441 行的 `--dangerously-skip-permissions` 检查不受 F1/F2 阻塞。

但 `src/setup.ts` 第 337-370 行：`!isBareMode()` 守卫跳过 attribution hooks、session file access hooks、team memory watcher。`src/utils/permissions/autoModeState.ts` 受 `feature('TRANSCRIPT_CLASSIFIER')` 控制（`src/main.tsx` 第 171/337/1399/1769/2663 行），auto mode 分类器不可用。`src/utils/permissions/permissionSetup.ts` 的初始化路径需验证是否被 F2 跳过。

- 降级理由：核心权限系统可用，但 auto mode 分类器被 F1 禁用，部分 hook 被 F2 跳过。
- Smoke test needed：是 — 启动后执行 `ls` 命令，验证权限提示是否出现。
- Development ROI：medium

## 11. Fallback Model — missing

`src/services/api/withRetry.ts` 的 `withRetry()` 仅做 HTTP 重试，不切换模型。`src/utils/model/validateModel.ts` 的 `get3PFallbackSuggestion()` 仅提供提示文本。无运行时自动 fallback 逻辑。GLM-5.2 不可用时请求直接失败。

- Smoke test needed：否
- Development ROI：medium

## 12. Safe Mode — missing

无源码实现。无 `safeMode` 相关定义。

- Smoke test needed：否
- Development ROI：low

## 13. Model Restrictions — partial

`src/utils/model/modelAllowlist.ts` 的 `isModelAllowed()` 第 100-170 行从 `settings.json` 的 `availableModels` 读取配置。`src/utils/model/model.ts` 的 `getUserSpecifiedModelSetting()` 第 73 行调用 `isModelAllowed()`。不受 F1/F2 阻塞。

但 `getSettings_DEPRECATED()` 依赖 `src/utils/settings/settings.ts` 的 settings 加载，`src/entrypoints/init.ts` 的 `init()` 中 `enableConfigs()` 和 `applySafeConfigEnvironmentVariables()` 在 `CLAUDE_CODE_SIMPLE=1` 下仍执行（`init()` 不受 `isBareMode()` 守卫）。settings 加载应正常工作，但 `availableModels` 字段是否被 `applyConfigEnvironmentVariables()` 正确合并需验证。

- 降级理由：代码路径不受 F1/F2 阻塞，但 settings 加载链路未经运行时验证。
- Smoke test needed：是 — 在 `~/.claude/settings.json` 中设置 `availableModels: ["GLM-5.2"]`，验证 `/model` 命令输出。
- Development ROI：high

## 14. Background Agents — missing

`src/entrypoints/cli.tsx` 第 185 行 `feature('BG_SESSIONS')` 控制 `ps`/`logs`/`attach`/`kill`/`--bg` 快速路径，F1 下为 `false`，整个分支跳过。`src/main.tsx` 第 1116 行 `feature('BG_SESSIONS')` 同样为 `false`。`src/tasks/` 下的 task 基础设施代码完整，但入口被 F1 完全阻塞。

`src/hooks/useSessionBackgrounding.ts` 不受 `feature()` 阻塞，但后台化触发后需要 `BG_SESSIONS` 相关逻辑处理。

- 降级理由：F1 完全阻塞 CLI 入口和 main.tsx 中的 background sessions 路径。
- Smoke test needed：否 — `src/entrypoints/cli.tsx` 第 185 行 `feature('BG_SESSIONS')` 明确为 `false`。
- Development ROI：medium

## 15. Tracing / Usage Attribution — partial

`src/cost-tracker.ts` 跟踪使用成本，不受 F1/F2 阻塞。`src/utils/attribution.ts` 提供 git commit attribution。`src/setup.ts` 第 371 行 `initSinks()` 无条件执行。`src/entrypoints/init.ts` 的 `init()` 中遥测初始化通过 `initializeTelemetryAfterTrust()` 调用。

但 `src/setup.ts` 第 350-361 行：`feature('COMMIT_ATTRIBUTION')` 控制 `registerAttributionHooks()`，F1 下跳过。`src/setup.ts` 第 365 行 `feature('TEAMMEM')` 控制 team memory watcher，F1 下跳过。`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` 可能禁用分析上报。`src/entrypoints/init.ts` 第 248-285 行 `initializeTelemetryAfterTrust()` 依赖 `isEligibleForRemoteManagedSettings()`，dev 模式下可能返回 `false`，遥测立即初始化但配置不完整。

- 降级理由：`cost-tracker.ts` 可用但 attribution hooks 被 F1 禁用，遥测配置不完整。
- Smoke test needed：是 — 执行一次 API 请求后输入 `/cost`，验证成本数据。
- Development ROI：medium

## 严格审计汇总

| # | 功能 | 严格状态 | 阻塞因素 | Smoke test | Dev ROI |
|---|---|---|---|---|---|
| 1 | Custom Subagents | partial | F1 (KAIROS/COORDINATOR 字段) | 是 | high |
| 2 | Agent Teams | partial | F1+F2 (TEAMMEM, isBareMode, GrowthBook) | 是 | medium |
| 3 | Skills | partial | F1 (AGENT_TRIGGERS→/loop, SKILL_SEARCH) | 是 | high |
| 4 | Hooks | partial | F2 (loadPluginHooks 跳过) | 是 | high |
| 5 | MCP | partial | CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC (待验证) | 是 | high |
| 6 | Plugins | partial | F2 (initBuiltinPlugins 跳过) | 否 | medium |
| 7 | Worktree Isolation | partial | 未经运行时验证 | 是 | low |
| 8 | Scheduled Tasks / Loop | missing | F1 (AGENT_TRIGGERS→cronTools=[]) | 否 | high |
| 9 | Artifacts | missing | 无源码 | 否 | low |
| 10 | Sandbox / Permissions | partial | F1 (TRANSCRIPT_CLASSIFIER), F2 (部分 hooks) | 是 | medium |
| 11 | Fallback Model | missing | 无运行时逻辑 | 否 | medium |
| 12 | Safe Mode | missing | 无源码 | 否 | low |
| 13 | Model Restrictions | partial | settings 加载链路未验证 | 是 | high |
| 14 | Background Agents | missing | F1 (BG_SESSIONS) | 否 | medium |
| 15 | Tracing / Usage | partial | F1 (COMMIT_ATTRIBUTION), DISABLE_NONESSENTIAL_TRAFFIC | 是 | medium |

## 与 v1 报告的差异

以下功能从 v1 的 "present" 降级为 "partial"：

- **Custom Subagents**: v1 标为 present，严格审计发现 `AgentTool.tsx` 中 KAIROS/COORDINATOR 字段被 F1 禁用。
- **Skills**: v1 标为 present，严格审计发现 `/loop` skill 依赖的 `CronCreateTool` 被 F1 完全阻塞。
- **Hooks**: v1 标为 present，严格审计发现 `loadPluginHooks()` 被 F2 跳过。
- **MCP**: v1 标为 present，严格审计发现 official registry 预取可能被 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 影响。
- **Worktree Isolation**: v1 标为 present，严格审计因缺乏运行时验证降级。
- **Model Restrictions**: v1 标为 present，严格审计因 settings 加载链路未验证降级。

以下功能从 v1 的 "partially present" 降级为 "missing"：

- **Scheduled Tasks / Loop**: v1 标为 partially，严格审计发现 `feature('AGENT_TRIGGERS')` 使 `cronTools` 为空数组，功能完全不可用。
- **Background Agents**: v1 标为 partially，严格审计发现 `feature('BG_SESSIONS')` 在 CLI 入口和 main.tsx 中均为 `false`，无用户入口。

## 最高优先级修复建议

1. **Polyfill `feature()`** — 在 `run/overlay/src/dev-entry.ts` 中添加 `(globalThis as any).feature = () => true`，解锁 `AGENT_TRIGGERS`、`BG_SESSIONS`、`TEAMMEM`、`COMMIT_ATTRIBUTION` 等。风险：部分 ant-only 代码路径可能因缺少内部 API 而运行时错误。Dev ROI：high。
2. **设置 `CLAUDE_CODE_SIMPLE=0`** — 解锁 `initBuiltinPlugins()`、`loadPluginHooks()`、`initSessionMemory()`、attribution hooks。需处理 OAuth 预检和信任对话框。Dev ROI：high。
3. **验证 MCP 连接** — 配置一个 stdio MCP 服务器进行 smoke test，确认 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 不影响 MCP 工具加载。Dev ROI：high。
