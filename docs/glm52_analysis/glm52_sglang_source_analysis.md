# GLM-5.2 + SGLang 源码分析

## 1. 整体架构

open-claude-code 仓库将 Anthropic Claude Code CLI 的 TypeScript 源码提取到 `src/`，通过运行时准备层 `run/scripts/prepare-runtime.mjs` 将源码加工为可运行工作区 `run/work/src/`。三层结构：源码层 `src/`、运行时准备层 `run/`（含 `shims/`、`overlay/`、`.env.*`）、生成工作区 `run/work/src/`。原始源码依赖 `bun:bundle` 的 `feature()` 编译时宏和 `MACRO.*` 内联常量，`prepare-runtime.mjs` 用文件复制、正则替换和 stub 生成模拟这些能力。入口脚本 `run-glm52.sh` 加载 `.env.glm52` 后执行 `bun run prepare-runtime`，再启动 `run/work/src/dev-entry.ts`。

## 2. CLI 入口与启动流程

启动链：`run-glm52.sh` → `source .env.glm52` → `bun run prepare-runtime` → `bun work/src/dev-entry.ts`。`dev-entry.ts` 设置 `globalThis.MACRO`（版本号等常量）和 `CLAUDE_CODE_SIMPLE=1`（跳过 OAuth 预检），随后 `await import('./entrypoints/cli.tsx')`。`src/entrypoints/cli.tsx` 的 `main()` 函数先检查快速路径（`--version`、`--dump-system-prompt`、`--claude-in-chrome-mcp` 等），最终动态导入 `../main.js` 调用 `cliMain()`。`src/main.tsx` 的 `main()` 使用 Commander.js 解析命令，调用 `init()`（`src/entrypoints/init.ts`，负责 `enableConfigs()`、mTLS、代理配置、API 预连接）和 `setup()`（`src/setup.ts`，负责工作目录、hooks 快照、权限验证），最后通过 `launchRepl()`（`src/replLauncher.tsx`）启动交互式 REPL。

## 5. Claude Code 前端如何连接本地 GLM-5.2 代理

连接分为三层：环境变量注入、SDK 客户端构造、模型名称透传。

**环境变量注入层** — `run/.env.glm52` 定义了四个关键变量：

- `ANTHROPIC_BASE_URL=http://127.0.0.1:8082`：将 API 请求指向本地代理。
- `ANTHROPIC_AUTH_TOKEN=sk-...`：Bearer token，用于代理鉴权。
- `ANTHROPIC_MODEL=GLM-5.2`：主循环模型名，直接透传给 API。
- `ANTHROPIC_DEFAULT_OPUS_MODEL=GLM-5.2` / `ANTHROPIC_DEFAULT_SONNET_MODEL=GLM-5.2` / `ANTHROPIC_DEFAULT_HAIKU_MODEL=GLM-5.2`：将所有 Claude 模型别名（opus/sonnet/haiku）统一映射到 GLM-5.2。

`run-glm52.sh` 通过 `set -a; source .env.glm52; set +a` 将这些变量 export 到进程环境中。

**SDK 客户端构造层** — `src/services/api/client.ts` 的 `getAnthropicClient()` 函数构造 `Anthropic` SDK 客户端：

- 当 `CLAUDE_CODE_USE_BEDROCK` / `CLAUDE_CODE_USE_VERTEX` / `CLAUDE_CODE_USE_FOUNDRY` 均未设置时，`getAPIProvider()`（`src/utils/model/providers.ts`）返回 `'firstParty'`，走直连 API 路径。
- `Anthropic` SDK 构造函数（`@anthropic-ai/sdk` 的 `src/client.ts`）自动读取 `process.env['ANTHROPIC_BASE_URL']` 作为 `baseURL`，读取 `process.env['ANTHROPIC_AUTH_TOKEN']` 作为 `authToken`。
- `configureApiKeyHeaders()`（`src/services/api/client.ts`）将 `ANTHROPIC_AUTH_TOKEN` 放入 `Authorization: Bearer` header。
- `isFirstPartyAnthropicBaseUrl()`（`src/utils/model/providers.ts`）检查 `ANTHROPIC_BASE_URL` 是否指向 `api.anthropic.com`，返回 `false` 后跳过 first-party 专属逻辑（如 `x-client-request-id` 注入）。

**模型名称透传层** — `src/utils/model/model.ts` 的 `getUserSpecifiedModelSetting()` 优先读取 `process.env.ANTHROPIC_MODEL`，返回 `'GLM-5.2'`。`getDefaultOpusModel()` / `getDefaultSonnetModel()` / `getDefaultHaikuModel()` 分别读取对应的 `ANTHROPIC_DEFAULT_*_MODEL` 环境变量，同样返回 `'GLM-5.2'`。`parseUserSpecifiedModel()` 对非别名输入原样返回，因此 `'GLM-5.2'` 未经转换直接传入 API 请求的 `model` 字段。`normalizeModelStringForAPI()` 仅移除 `[1m]` / `[2m]` 后缀，不影响 `GLM-5.2`。

最终效果：Claude Code 前端发出的每条 `/v1/messages` 请求都发往 `http://127.0.0.1:8082`，请求体中 `model` 字段为 `GLM-5.2`，Header 中携带 `Authorization: Bearer sk-...`。本地代理（如 SGLang）负责将 Anthropic Messages API 格式转译为 GLM-5.2 的原生接口。

## 6. 主要目录与重要文件

**顶层文件**

- `run-glm52.sh` — GLM-5.2 启动脚本，加载 `.env.glm52` 后执行 `prepare-runtime` 和 `dev-entry.ts`。
- `run-deepseek.sh` — DeepSeek 启动脚本，结构相同，加载 `.env.deepseek`。
- `CLAUDE.md` — 项目指令文件，规定中文输出、不擅自修改代码等行为规范。
- `README.md` / `README-zh.md` — 项目说明，含目录树注释。

**`run/` 运行时准备层**

- `run/scripts/prepare-runtime.mjs` — 核心准备脚本，复制 `src/` 到 `work/src/`，生成 markdown loader 和缺失模块 stub。
- `run/package.json` — 依赖声明，所有原生 NAPI 包替换为 `file:./shims/*` 空实现。
- `run/tsconfig.json` — 配置 `paths` 映射 `src/*` → `./work/src/*`。
- `run/.env.glm52` — GLM-5.2 环境变量（`ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`、`ANTHROPIC_MODEL` 等）。
- `run/.env.deepseek` — DeepSeek 环境变量。
- `run/overlay/src/dev-entry.ts` — 覆盖层，提供 `MACRO` 常量和 `CLAUDE_CODE_SIMPLE=1` 设置。
- `run/shims/` — 11 个空实现包（`color-diff-napi`、`sharp`、`audio-capture-napi`、`modifiers-napi` 等），每个只导出 noop 类或空函数。

**`src/` 源码层关键目录**

- `src/entrypoints/` — `cli.tsx`（CLI 入口）、`init.ts`（初始化）、`mcp.ts`、`sdk/`。
- `src/services/api/` — `client.ts`（`getAnthropicClient()`）、`claude.ts`（API 调用与消息处理）、`bootstrap.ts`、`withRetry.ts`。
- `src/utils/model/` — `model.ts`（`getMainLoopModel()`、`parseUserSpecifiedModel()`）、`providers.ts`（`getAPIProvider()`）、`configs.ts`（`ALL_MODEL_CONFIGS` 模型 ID 映射表）、`aliases.ts`（`MODEL_ALIASES`）、`modelStrings.ts`（`getModelStrings()`）。
- `src/utils/auth.ts` — `isAnthropicAuthEnabled()`、`getAuthTokenSource()`、`getAnthropicApiKey()`。
- `src/utils/envUtils.ts` — `isEnvTruthy()`、`isBareMode()`、`getClaudeConfigHomeDir()`。
- `src/main.tsx` — 主引导文件，Commander.js 命令定义与启动编排。
- `src/setup.ts` — `setup()` 函数，环境准备与权限验证。
- `src/QueryEngine.ts` — 规划/执行引擎。
- `src/query.ts` — 查询工具函数。
- `src/Tool.ts` — 工具接口定义。
- `src/tools/` — 各工具实现（`BashTool/`、`FileEditTool/`、`WebSearchTool/`、`AgentTool/` 等）。
- `src/commands/` — 90+ 命令处理器（`model/`、`config/`、`mcp/`、`compact/` 等）。
- `src/components/` — React/Ink UI 组件。
- `src/ink/` — 终端 UI 层（布局、事件、termio）。
- `src/services/` — 后端服务（`analytics/`、`mcp/`、`oauth/`、`plugins/`、`compact/` 等）。
- `src/bootstrap/state.ts` — 运行时全局状态（session ID、cwd、model override 等）。

## 7. 运行时工作区生成：scripts/prepare-runtime.mjs

`run/scripts/prepare-runtime.mjs` 是一个 Node.js 脚本，由 `bun run prepare-runtime` 调用（`run/package.json` 的 `scripts.prepare-runtime`）。其 `main()` 函数执行以下步骤：

1. **清空并复制** — `rmrf(WORK_DIR)` 删除 `run/work/`，`fs.cpSync(SRC_DIR, WORK_SRC, { recursive: true })` 将 `src/` 完整复制到 `run/work/src/`。随后若 `run/overlay/src/` 存在，再以 `fs.cpSync(OVERLAY_SRC, WORK_SRC, { recursive: true })` 覆盖合并，使 `overlay/src/dev-entry.ts` 覆盖原始 `dev-entry.ts`。

2. **Commander 兼容补丁** — 读取 `work/src/main.tsx`，将 `"-d2e, --debug-to-stderr"` 替换为 `"--debug-to-stderr"`，因为 Commander v14 拒绝多字符短旗标。

3. **Markdown 导入改写** — 遍历 `WORK_SRC` 下所有 `.ts`/`.tsx`/`.js`/`.jsx`/`.mjs`/`.cjs` 文件，调用 `rewriteMarkdownImports()` 将 `.md` 导入路径改写为 `.md.js`，并为每个 `.md` 文件生成对应的 `.md.js` loader。

4. **缺失模块 stub 生成** — 遍历所有源文件，调用 `collectImports()` 提取相对路径 import，对找不到物理文件的相对导入调用 `findRelativeTarget()` 确定目标路径，再用 `renderMissingModuleStub()` 生成 stub 文件。

5. **输出统计** — 打印生成的 markdown loader 数量和 relative stub 数量。

脚本核心常量：`ROOT = path.resolve(process.cwd(), '..')`（即仓库根目录），`SRC_DIR = ROOT + '/src'`，`WORK_DIR = cwd + '/work'`，`OVERLAY_SRC = cwd + '/overlay/src'`。

## 8. Markdown loader 与 relative stub 的生成机制

**Markdown loader 生成**

`rewriteMarkdownImports(filePath, markdownLoads)` 函数用三个正则表达式扫描源码：

- `mdFromRe`：匹配 `from '....md'` — 改写为 `from '....md.js'`。
- `mdSideEffectRe`：匹配 `import '....md'` — 同上改写。
- `mdRequireRe`：匹配 `require('....md')` — 同上改写。

对每个被改写的 `.md` 路径，将其绝对路径加入 `markdownLoads` Set。随后 `renderMarkdownLoader(mdBasename)` 生成 loader 文件内容：

```js
import fs from 'node:fs';
export default fs.readFileSync(new URL('./file.md', import.meta.url), 'utf8');
```

若原始 `.md` 文件不存在，则生成 `export default "";`。当前工作区中存在约 40+ 个 `.md.js` loader 文件，主要分布在 `run/work/src/skills/bundled/claude-api/` 下。

**Relative stub 生成**

`collectImports(filePath)` 函数用正则提取三种导入：

- `fromRegex`：`import/export ... from '...'` — 解析 default 和 named 导出。
- `sideEffectImportRegex`：`import '...'` — 无绑定。
- `requireRegex`：`require('...')` — 视为 default 导入。

对每个以 `.` 开头的相对 specifier，调用 `findRelativeTarget(importerFile, specifier)` 尝试解析：

- 有扩展名：直接检查，`.js` 后缀也尝试 `.ts` / `.tsx`。
- 无扩展名：依次尝试 `.ts` / `.tsx` / `.js` / `.jsx` / `.mjs` / `.cjs` / `index.*`。

若文件不存在，`renderMissingModuleStub(namedExports, needsDefault)` 生成一个 Proxy noop stub：

```js
const __noop = () => undefined;
const __proxy = new Proxy(__noop, {
  get: () => __proxy,
  apply: () => undefined,
});
export default __proxy;       // 若需要 default
export const Foo = __proxy;   // 每个 named export
```

当前工作区中有 130 个生成的 stub 文件，例如 `run/work/src/ink/cursor.js`、`run/work/src/commands/torch.js` 等。

## 9. Provider/Model 映射的实现位置

Provider 和 model 的映射分散在 `src/utils/model/` 下的多个文件中：

**Provider 判定** — `src/utils/model/providers.ts` 的 `getAPIProvider()` 通过检查 `CLAUDE_CODE_USE_BEDROCK` / `CLAUDE_CODE_USE_VERTEX` / `CLAUDE_CODE_USE_FOUNDRY` 环境变量返回 `'firstParty' | 'bedrock' | 'vertex' | 'foundry'`。GLM-5.2 场景下三者均未设置，返回 `'firstParty'`。`isFirstPartyAnthropicBaseUrl()` 检查 `ANTHROPIC_BASE_URL` 是否指向 `api.anthropic.com`，GLM-5.2 场景下返回 `false`。

**模型 ID 配置表** — `src/utils/model/configs.ts` 定义 `ALL_MODEL_CONFIGS` 对象，为每个模型 key（如 `opus46`、`sonnet46`、`haiku45`）提供四个 provider 的具体 ID 字符串。例如 `CLAUDE_OPUS_4_6_CONFIG.firstParty = 'claude-opus-4-6'`，`CLAUDE_SONNET_4_6_CONFIG.firstParty = 'claude-sonnet-4-6'`。

**模型字符串解析** — `src/utils/model/modelStrings.ts` 的 `getModelStrings()` 根据 provider 从 `ALL_MODEL_CONFIGS` 提取对应的 ID 字符串。`getBuiltinModelStrings(provider)` 遍历所有 key，`applyModelOverrides()` 叠加用户 `settings.json` 中的 `modelOverrides`。

**别名解析** — `src/utils/model/aliases.ts` 定义 `MODEL_ALIASES = ['sonnet', 'opus', 'haiku', 'best', 'sonnet[1m]', 'opus[1m]', 'opusplan']`。`src/utils/model/model.ts` 的 `parseUserSpecifiedModel()` 将别名解析为具体模型 ID：`'opus'` → `getDefaultOpusModel()`，`'sonnet'` → `getDefaultSonnetModel()`，`'haiku'` → `getDefaultHaikuModel()`。

**环境变量覆盖** — `src/utils/model/model.ts` 中，`getDefaultOpusModel()` 优先读取 `ANTHROPIC_DEFAULT_OPUS_MODEL`，`getDefaultSonnetModel()` 优先读取 `ANTHROPIC_DEFAULT_SONNET_MODEL`，`getDefaultHaikuModel()` 优先读取 `ANTHROPIC_DEFAULT_HAIKU_MODEL`。`getUserSpecifiedModelSetting()` 优先读取 `ANTHROPIC_MODEL`。`getSmallFastModel()` 读取 `ANTHROPIC_SMALL_FAST_MODEL`，无设置时回退到 `getDefaultHaikuModel()`。

GLM-5.2 场景下，所有 `ANTHROPIC_DEFAULT_*_MODEL` 均设为 `GLM-5.2`，因此所有别名和默认值都解析为 `GLM-5.2`，跳过整个 Claude 模型 ID 体系。

## 10. 风险、限制与不明确之处

**安全风险**

- `run/.env.glm52` 和 `run/.env.deepseek` 中包含明文 `ANTHROPIC_AUTH_TOKEN`。任何 commit 或分享操作都可能泄露密钥。
- `run-glm52.sh` 中 `OPEN_CLAUDE_RUN_DIR` 原硬编码为绝对路径 `/home/liang/new_data/open-claude-code/run`，不可移植。**已修复**——现在使用脚本位置相对解析，不再依赖外部路径。
- `CLAUDE_CODE_SIMPLE=1`（`run/overlay/src/dev-entry.ts`）跳过 OAuth 预检和信任对话框，在受限网络外使用可能绕过安全门控。

**功能限制**

- `run/shims/` 下的 11 个包全部是空实现（noop 类/空函数）。`color-diff-napi` 的 `ColorDiff.render()` 返回 `null`，`sharp` 无图像处理能力，`audio-capture-napi` 无音频捕获。这意味着语法高亮、图像处理、语音输入等功能不可用。
- `feature()` 函数来自 `bun:bundle` 编译时宏。在 dev 模式下 Bun 将 `feature()` 视为运行时函数，所有 feature gate 默认返回 `false`（外部构建行为），导致 `BRIDGE_MODE`、`DAEMON`、`BG_SESSIONS`、`TEMPLATES`、`COORDINATOR_MODE`、`KAIROS` 等功能被 DCE 移除或运行时禁用。
- 130 个 relative stub 文件用 `Proxy` noop 填充缺失模块，运行时静默返回 `undefined`。若实际代码路径触碰到这些 stub 的返回值上的属性访问或函数调用，不会抛出异常而是继续传播 `undefined`，可能产生难以追踪的运行时错误。

**不明确之处**

- 本地代理 `http://127.0.0.1:8082` 的实现不在本仓库中。无法确认它是 SGLang、LiteLLM、one-api 还是自定义代理。代理如何处理 Anthropic Messages API 的 `system` 字段、`tool_use` / `tool_result` 块、`stream` 语义、`stop_reason` 等均不可知。
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`（`run/.env.glm52`）禁用了非必要流量，但具体禁用了哪些遥测/分析上报不明确。
- `CLAUDE_CODE_EFFORT_LEVEL=max`（`run/.env.glm52`）的完整语义不明确，推测通过 `resolveAppliedEffort()`（`src/utils/effort.ts`）影响模型推理预算。
- `run/work/src/` 是每次启动时重新生成的，手动修改会被下次 `prepare-runtime` 覆盖。是否存在增量生成机制不明确。
- `src/main.tsx` 约 803KB，可能是从打包产物反编译或提取的，部分代码（如 `require()` 调用、`/* eslint-disable */` 注释密度）暗示非原始源码结构。

---

> 以下 Section 3 和 Section 4 为后续补充。原始报告先写了 Section 1-2 和 5-10，这两个章节在逻辑上应位于 Section 2 和 Section 5 之间，现追加到文件末尾以保持已有内容不变。

## 3. run-glm52.sh 如何启动系统

`run-glm52.sh` 是 GLM-5.2 场景的入口脚本，共 35 行，执行以下六个步骤：

1. **确保 Bun 可用** — `export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"` 和 `export PATH="$BUN_INSTALL/bin:$PATH"`，使 `bun` 命令在 PATH 中可用。

2. **确定目录** — `REPO_ROOT` 从脚本位置相对解析，`RUN_DIR` 设为 `$REPO_ROOT/run`（原硬编码为 `/home/liang/new_data/open-claude-code/run`，已修复为可移植路径）。`TARGET_DIR` 通过 `realpath "${1:-$(pwd)}"` 解析第一个参数或当前目录，作为 Claude Code 的工作项目目录。

3. **加载环境变量** — `set -a; source "$OPEN_CLAUDE_RUN_DIR/.env.glm52"; set +a`。`set -a` 使 `.env.glm52` 中所有变量自动 export 到子进程。加载的变量包括 `ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`、`ANTHROPIC_MODEL`、`ANTHROPIC_DEFAULT_OPUS_MODEL`、`ANTHROPIC_DEFAULT_SONNET_MODEL`、`ANTHROPIC_DEFAULT_HAIKU_MODEL`、`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`、`CLAUDE_CODE_EFFORT_LEVEL`。

4. **打印诊断** — 输出 provider 名称、`ANTHROPIC_BASE_URL`、`ANTHROPIC_MODEL`、`ANTHROPIC_AUTH_TOKEN` 是否存在（不输出实际值）、目标项目路径。

5. **准备运行时工作区** — `cd "$OPEN_CLAUDE_RUN_DIR"; bun run prepare-runtime`。这调用 `run/package.json` 中 `scripts.prepare-runtime` 对应的 `node ./scripts/prepare-runtime.mjs`，将 `src/` 复制到 `work/src/` 并生成 markdown loader 和缺失模块 stub（详见 Section 7）。

6. **启动 Claude Code** — `cd "$TARGET_DIR"; bun "$OPEN_CLAUDE_RUN_DIR/work/src/dev-entry.ts"`。切换到目标项目目录后，用 Bun 直接执行生成的 `dev-entry.ts`，后者设置 `MACRO` 常量和 `CLAUDE_CODE_SIMPLE=1`，再导入 `cli.tsx` 进入完整 CLI 启动流程（详见 Section 2）。

与 `run-deepseek.sh` 对比：结构完全一致，仅 `RUN_DIR` 路径和 `.env` 文件不同。两个脚本现在都使用脚本位置相对解析路径，可在不同机器间直接使用。

## 4. ANTHROPIC_BASE_URL / ANTHROPIC_MODEL / ANTHROPIC_AUTH_TOKEN 的加载链路

三个环境变量从 `.env.glm52` 文件出发，经过 shell 注入、SDK 读取、Claude Code 内部消费三个阶段：

**ANTHROPIC_BASE_URL**

- 注入：`run-glm52.sh` 的 `source .env.glm52` 将 `ANTHROPIC_BASE_URL=http://127.0.0.1:8082` 写入进程环境。
- SDK 读取：`@anthropic-ai/sdk` 的 `src/client.ts` 第 382 行，`Anthropic` 构造函数参数 `baseURL` 默认值为 `readEnv('ANTHROPIC_BASE_URL')`，即 `process.env['ANTHROPIC_BASE_URL']`。该值成为 SDK 所有 HTTP 请求的基础 URL。
- Claude Code 消费：`src/utils/model/providers.ts` 的 `isFirstPartyAnthropicBaseUrl()` 读取 `process.env.ANTHROPIC_BASE_URL`，用 `new URL(baseUrl).host` 解析主机名，与 `['api.anthropic.com']` 比对。`http://127.0.0.1:8082` 不匹配，返回 `false`，导致 `src/services/api/client.ts` 的 `buildFetch()` 跳过 `x-client-request-id` header 注入。

**ANTHROPIC_MODEL**

- 注入：`ANTHROPIC_MODEL=GLM-5.2` 写入进程环境。
- Claude Code 消费：`src/utils/model/model.ts` 的 `getUserSpecifiedModelSetting()` 第 69 行：`specifiedModel = process.env.ANTHROPIC_MODEL || settings.model || undefined`。环境变量优先于 `settings.json` 中的 `model` 字段。返回值 `'GLM-5.2'` 不是 `MODEL_ALIASES` 成员（`src/utils/model/aliases.ts`），因此 `parseUserSpecifiedModel()` 原样返回。`getMainLoopModel()` 调用 `getUserSpecifiedModelSetting()` 获取 `'GLM-5.2'`，直接作为 API 请求的 `model` 参数。
- 注意：`isModelAllowed()`（`src/utils/model/modelAllowlist.ts`）会检查模型是否在 allowlist 中。若 allowlist 存在且不包含 `GLM-5.2`，`getUserSpecifiedModelSetting()` 返回 `undefined`，回退到 `getDefaultMainLoopModel()`。

**ANTHROPIC_AUTH_TOKEN**

- 注入：`ANTHROPIC_AUTH_TOKEN=sk-...` 写入进程环境。
- Claude Code 消费（auth 判定）：`src/utils/auth.ts` 的 `isAnthropicAuthEnabled()` 第 124-125 行检查 `process.env.ANTHROPIC_AUTH_TOKEN`，若存在且非 managed OAuth context（`isManagedOAuthContext()` 返回 `false`），则 `hasExternalAuthToken = true`，导致 `shouldDisableAuth = true`，函数返回 `false`。这意味着 Claude Code 不走 OAuth 路径。
- Claude Code 消费（header 注入）：`src/services/api/client.ts` 的 `configureApiKeyHeaders()` 第 322-323 行：`const token = process.env.ANTHROPIC_AUTH_TOKEN || (await getApiKeyFromApiKeyHelper(...))`，将 token 以 `Authorization: Bearer ${token}` 写入 `defaultHeaders`。
- SDK 读取：`@anthropic-ai/sdk` 的 `src/client.ts` 第 384 行，`authToken` 参数默认值为 `readEnv('ANTHROPIC_AUTH_TOKEN')`。SDK 在 `authHeaders()` 中生成 `Authorization: Bearer` header。但 Claude Code 的 `getAnthropicClient()` 在构造 `Anthropic` 实例时传入的 `ARGS` 中不含 `apiKey` 和 `authToken` 字段（第 301-313 行），因此 SDK 会回退到读取 `process.env`。

三个变量均通过 `run-glm52.sh` 的 `set -a; source` 机制注入，无需 Claude Code 代码做任何特殊加载逻辑——标准 `process.env` 读取即可获取。
