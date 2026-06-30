# open-claude-code 开发功能 Smoke Test 计划

基于 `open_claude_code_feature_gap_runtime_strict.md` 的严格状态，为 6 个开发核心功能设计最小验证方案。所有测试在 `run-glm52.sh` 启动的 GLM-5.2 运行时路径下执行。

前置条件：`./run-glm52.sh` 成功启动 REPL，`ANTHROPIC_BASE_URL=http://127.0.0.1:8082` 可达。

## 1. Hooks — P0

**严格状态**: partial — F2 跳过 `loadPluginHooks()`，用户自定义 hooks 通过 `src/utils/hooks/hooksConfigManager.ts` 的 `captureHooksConfigSnapshot()` 加载（`src/setup.ts` 第 166 行，无条件执行）。

**测试内容**: 验证 `PreToolUse` hook 配置后是否触发。

**测试文件**: `<project>/.claude/settings.json`
```json
{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"echo HOOK_FIRED > /tmp/hook_test.txt"}]}]}}
```

**步骤**: 创建配置 → `./run-glm52.sh <project>` → REPL 输入 "run ls" → 检查 `/tmp/hook_test.txt`。

**成功**: 文件存在，内容 `HOOK_FIRED`。**失败**: 文件不存在或 hook 解析错误。

**源码改动**: 否。**安全**: 是。**清理**: `rm /tmp/hook_test.txt`，移除 hooks 配置。

## 2. Skills — P0

**严格状态**: partial — `initBundledSkills()` 在 `src/main.tsx` 第 1925 行调用，不受 F1/F2 阻塞。但 `/loop` 被 `feature('AGENT_TRIGGERS')` 禁用，远程搜索被 `feature('EXPERIMENTAL_SKILL_SEARCH')` 禁用。

**测试内容**: 验证 `src/skills/loadSkillsDir.ts` 的 `loadSkillsDir()` 加载自定义 skill，`src/skills/bundled/index.ts` 的 `initBundledSkills()` 注册内置 skill。

**测试文件**: `<project>/.claude/skills/test-skill.md`
```markdown
---
name: test-skill
description: A test skill
---
Echo "SKILL_LOADED" and nothing else.
```

**步骤**: 创建 skill → `./run-glm52.sh <project>` → REPL 输入 `/skills` 查看列表 → 输入 "use the test-skill skill"。

**成功**: `/skills` 列表含 `test-skill`；GLM-5.2 响应含 `SKILL_LOADED`。**失败**: 列表为空或 skill 不可调用。

**源码改动**: 否。**安全**: 是。**清理**: `rm <project>/.claude/skills/test-skill.md`。

## 3. Custom Subagents — P0

**严格状态**: partial — `AgentTool` 在 `src/tools.ts` 第 3 行无条件导入。`feature('KAIROS')` 控制 `isEnabled` 字段（`src/tools/AgentTool/AgentTool.tsx` 第 111 行），F1 下被 omit，但核心执行不受影响。

**测试内容**: 验证 `src/tools/AgentTool/loadAgentsDir.ts` 的 `loadAgentsDir()` 加载 agent 定义，`runAgent()` 执行子 agent。

**测试文件**: `<project>/.claude/agents/explorer.md`
```markdown
---
name: explorer
description: Lists files in the current directory
tools:
  - Bash
model: GLM-5.2
---
You are a file explorer. Run `ls -la` and report the results.
```

**步骤**: 创建 agent → `./run-glm52.sh <project>` → REPL 输入 "use the explorer agent to list files"。

**成功**: GLM-5.2 调用 `AgentTool`，子 agent 执行 `ls -la` 输出文件列表。**失败**: `AgentTool` 未被调用或 agent 未加载。

**源码改动**: 否。**安全**: 是（`ls -la` 只读）。**清理**: `rm <project>/.claude/agents/explorer.md`。

## 4. Worktree Isolation — P2

**严格状态**: partial — `src/tools/EnterWorktreeTool/EnterWorktreeTool.ts` 不受 `feature()` 阻塞，`src/utils/worktree.ts` 的 `createWorktreeForSession()` 代码完整，但未经运行时验证。

**测试内容**: 验证 `EnterWorktreeTool` 能在 git 仓库中创建 worktree。

**测试文件**: 无。目标项目须为 git 仓库（`git init && git add -A && git commit -m init`）。

**步骤**: 确保 git 仓库 → `./run-glm52.sh <project>` → REPL 输入 "create a worktree for this session"。

**成功**: worktree 目录在 `<project>/../<branch-name>/` 创建，工作目录切换。**失败**: 报错 "not a git repository" 或 `EnterWorktreeTool` 未被调用。

**源码改动**: 否。**安全**: 是（git 原生功能）。**清理**: `git worktree remove <path>`，`git branch -D <branch>`。

## 5. Lightweight Trace — P1

**严格状态**: partial — `src/cost-tracker.ts` 不受 F1/F2 阻塞，`src/setup.ts` 第 371 行 `initSinks()` 无条件执行。但 `feature('COMMIT_ATTRIBUTION')` 跳过 attribution hooks，`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` 可能影响分析上报。

**测试内容**: 验证 `src/cost-tracker.ts` 的 `saveCurrentSessionCosts()` 记录成本，`/cost` 命令显示数据。

**测试文件**: 无。

**步骤**: `./run-glm52.sh <project>` → REPL 输入 "hello" 触发 API 请求 → 等待响应 → 输入 `/cost`。

**成功**: `/cost` 输出含 `Total cost:`、`Usage by model:`，`glm-5.2` 行显示非零 token 数。**失败**: 命令不存在或输出全零。

**源码改动**: 否。**安全**: 是（只读查询）。**清理**: 无。

## 6. Model Routing — P1

**严格状态**: partial — `src/utils/model/modelAllowlist.ts` 的 `isModelAllowed()` 不受 F1/F2 阻塞，但 settings 加载链路未经运行时验证。

**测试内容**: 验证 `src/utils/model/model.ts` 的 `getUserSpecifiedModelSetting()` 读取 `ANTHROPIC_MODEL`，`isModelAllowed()` 过滤 `availableModels`。

**测试文件**: `<project>/.claude/settings.json`
```json
{"availableModels": ["GLM-5.2"]}
```

**步骤**: 创建配置 → `./run-glm52.sh <project>` → REPL 输入 `/model` 确认显示 `GLM-5.2` → 改为 `{"availableModels": ["nonexistent"]}` → 重启 → 输入 `/model`。

**成功**: 第一次显示 `GLM-5.2`；第二次 `GLM-5.2` 被白名单拦截，回退到 `getDefaultMainLoopModel()`（`src/utils/model/model.ts` 第 97 行）。**失败**: 白名单不生效或 `/model` 不存在。

**源码改动**: 否。**安全**: 是（只读查询）。**清理**: 删除或恢复 `.claude/settings.json`。

## 执行顺序

1. **P0 Hooks** — 后续测试依赖 hook 自动化。
2. **P0 Skills** — 验证 skill 加载。
3. **P0 Subagents** — 验证子 agent 调用。
4. **P1 Trace** — 建立成本基线。
5. **P1 Model Routing** — 验证模型路由。
6. **P2 Worktree** — 需要 git 环境，最后执行。

## 通用失败排查

全部失败时检查基础条件：`run-glm52.sh` 输出中 `ANTHROPIC_BASE_URL` / `ANTHROPIC_MODEL` 是否正确；`curl -s http://127.0.0.1:8082/v1/messages` 是否可达；`run/work/src/dev-entry.ts` 是否存在；GLM-5.2 是否支持 `tool_use` 格式（查代理日志）。
