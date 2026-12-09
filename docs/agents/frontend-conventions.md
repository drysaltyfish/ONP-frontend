# 前端工程约定

本文件是长期约定：写代码、拆模块、评审、派单都以它为准。它与 `AGENTS.md` 的 12 条摘要一一对应——摘要是索引，细节在这里。

## 来源与适配

- 来源：`D:\Projects\BITNP\bunko`（Vue 3 的在线协作文档系统）里跑过一轮真实项目的工程约定。
- 只搬**与框架无关**的部分：数据访问分层、视觉 token、文案、窄屏与打印、注释、测试、提交、工具链、类型契约、目录命名、依赖纪律、文档体系。
- **不搬**：Vue 语法约定（`<script setup>`、`withDefaults`、composable 命名）、reka-ui / shadcn-vue 的具体坑、Milkdown / ProseMirror 的编辑器约束。它们在 bunko 的 `docs/pitfalls.md` 与 `docs/design/13-frontend.md` 里，需要时去读原文，不要凭记忆复述。
- 适配目标：React + TypeScript + Univer + Yjs，`docker compose` 交付。
- 状态标记：**计划** ＝ 脚手架落地后用脚本或 CI 强制；**人工** ＝ 评审与派单时核对；**待验证** ＝ 还没在 Univer / Yjs 上实测，落地时按实测结果改写本条。

## 0. 一条元规则

约定要么可执行，要么写清由谁在什么时机核对。**没有强制机制的约定会在一轮迭代内退化成愿望**——bunko 的两个守门脚本就是这么来的：数据访问与视觉 token 都曾各自被绕过，靠自觉没守住。因此新增约定时必须同时写清「怎么检查」与「在哪一步失败」。

## 1. 分层与数据访问

规则：

- 三层：`views/`（路由级页面，只做编排）→ `components/`（纯展示，props 进、事件出，不发请求）→ `hooks/`（**唯一数据源**：请求、加载与错误状态、协同连接生命周期、变更后重载）。
- 纯函数放 `lib/`；传输层只有 `lib/api.ts` 一个请求入口，统一加前缀、凭据、Bearer 与 401 单次刷新。
- 组件里禁止：`fetch(`、`new WebSocket(`、`new EventSource(`、`localStorage` / `sessionStorage` / `indexedDB` / `document.cookie`、直接 `import` `yjs` 或协同 provider。
- 组件可以从 `lib/api` **只**导入 `ApiError`（取 `message` 渲染）。想新增可从组件直接导入的导出，先判断它是不是数据访问——是就放进 hook。
- 组件允许给 hook 暴露的错误位赋值（预置写回同一个渲染位），但数据层不需要知道 UI 的前置条件。

为什么：同一份数据会被多个入口消费；错误文案、加载态、竞态与刷新时机集中在一处；组件的 props 就是它的数据契约，能被类型检查住。bunko 的回收站、版本面板、附件面板、文档页都曾各自发请求，最后靠脚本才收住。

React 下怎么落：hook 返回 `{ data, loading, error, reload, mutate }`；跨路由共享的状态用模块级 store（`useSyncExternalStore` 或轻量自建），不层层透传 Context；每篇文档的协同实例由组件作用域 hook 创建，不进全局单例。

强制机制（计划）：`scripts/check-data-access.mjs` 扫描 `src/**/*.{ts,tsx}`，只放行 `hooks/**` 与 `lib/api.ts`；并入 `pnpm lint`。

反例：页面里 `useEffect(() => { fetch(url) }, [])`；表格组件自己建 WebSocket；组件直接读 `localStorage` 取令牌。

## 2. 视觉 token 单一来源

规则：

- 三层：L1 原语（只出现在 `src/styles/tokens.css`）→ L2 语义（亮/暗成对）→ L3 组件用法。
- 界面代码禁止裸色值（`#hex`、`rgb()`、`hsl()`、`oklch()`、`color-mix()`）、调色板类（`bg-slate-500`）、任意值（`text-[13px]`、`[#fff]`）、裸层级（`z-10`）、裸时长（`duration-200`）、`ease-linear`、非刻度圆角。
- 确属第三方库硬约束时，在那一行或上面三行内写 `design-token-exception: <理由>` 放行，理由必须能经受评审。
- 新增 token 必须同时更新本文档与 token 表格；没有消费者的 token 不加。

为什么：界面样式散落是最难回收的技术债；token 也是暗色模式、打印样式与对比度的唯一入口。

React 下怎么落：`tokens.css` 在入口 `import` 一次；Univer 的主题通过 CSS 变量映射到同一套 token（**待验证**：Univer 的样式注入顺序、是否走 Shadow DOM 会影响映射方式）；若引入生成式组件库，`components/ui/**` 视为豁免但不得手改。

强制机制（计划）：`scripts/check-design-tokens.mjs`，并入 `pnpm lint`。

反例：`style={{ color: "#2563eb" }}`；表格斑马纹写 `bg-gray-100`。

## 3. 文案

规则：

- 标题下不挂小字说明（页头、对话框、分区标题下的灰字说明一律不加）；信息并进标题，例如「在「X」中新建文档」「重置「X」的密码」。
- 空态不写句子：「还没有…」一律删除；列表为空就是空的。表格类页面需要一块看得见的空态时，只写标题 + 操作入口，不写说明。
- 必须写后果：删除、彻底删除、停用、覆盖、批量操作。
- 必须保留：错误提示、降级提示、只读/无权限的状态标记。
- 不受限：数据本身（时间戳、计数、用户名、角色、大小）、字段标签、行内状态标记、`-` 占位。

为什么：说明性小字只会越加越多，最终没人读；而后果与错误是用户真正需要的信息。

React 下怎么落：长句集中放文案模块（如 `lib/labels.ts`），组件不内联整句；确认类对话框外壳接收「后果」插槽。

强制机制（人工）：评审看标题下有没有小字、空态有没有句子。

## 4. 窄屏与打印

规则：

- 窄屏按实测宽度分档（bunko 用 480px 一档），宽度小于 400px 的设备必须可用；不依赖 hover 的操作要能在触屏完成。
- 打印只印正文：收起外壳、浮层与侧栏，展开滚动容器；表格表头每页重复，代码块/引用/图片不跨页断开，正文链接回归正文色。
- 窄屏与打印是**验收项**：改布局的票必须在「验收」里写这两项怎么验证。

为什么：文档与表格类产品会在手机与打印场景被真实使用。bunko 的 480px 断点、以及「隐藏浮层必须用 `visibility: hidden` 而不是 `display: none`」（否则浮层测量得到 0×0）都是踩出来的。

React 下怎么落：断点集中定义（CSS 变量或工具类常量）；打印样式集中在一个 `@media print` 段，不散落到组件里。

强制机制（人工 + 待验证）：Univer 的虚拟滚动与打印的兼容性尚未验证；落地时补一条实测结论，再决定是否需要打印专用的只读渲染。

## 5. 注释与文档语言

规则：

- 注释、文档、UI 文案一律中文；标识符与代码英文。
- 注释解释**为什么**、业务背景、数据来源与字段约定，并交叉引用 `docs/`；显而易见的代码不写注释。
- 不写辩解尾巴（「而非…」「不是…」这类）。
- **不知道设计原因时先向用户提问确认，禁止编造动机**。
- 踩坑与底层机制集中到 `docs/pitfalls.md`，源码注释只留结论与指针。

为什么：注释是给未来的人和 agent 读的；编造出来的动机比没有注释更糟。

强制机制（人工）：评审与自查；派单模板要求「不确定就提问」。

## 6. 测试策略

规则：

- Vitest 覆盖纯逻辑（`lib/`）与组件契约（props、事件、关键交互）；没有组件渲染框架时不要假装有。
- **除非用户在该次对话中明确要求，不做端到端验证，也不使用浏览器**（不启动整套服务跑真实链路，不打开或驱动浏览器）。
- 无法自动确认的部分（布局、视觉、真实交互、时序）必须在回复里明确列出并交给用户确认，**不得声称已验证**。
- 修 bug 先写一条会失败的用例（红证据）。
- 不允许删除测试或放宽断言去让门禁变绿。

为什么：bunko 把这条写成硬约束，因为「我验证过了」在布局与协同类改动上最容易失真。

React 下怎么落：引入组件测试时用 Testing Library；协同逻辑抽成纯函数与 hook 测试，用 fake provider，不连真服务端。

强制机制（计划）：CI 的 `pnpm test`；「不做 E2E」由评审核对。

## 7. 提交规范

规则：

- 格式：`type(scope): 一行中文说明`；`type` 取 `feat` / `fix` / `refactor` / `docs` / `chore` / `test`，`scope` 为模块名（`table`、`collab`、`hooks`…），跨模块不带 scope。
- 一个逻辑单元一个提交；不把重构与行为变更塞进同一条；不写 body 列表。
- 不 push 到集成分支；不替别人 squash。
- 提交后工作树干净，不「顺手」把该提交的文件加进 `.gitignore`。

为什么：中文 conventional 让 `git log` 能直接当变更日志；小提交让 review 与回滚可操作。

强制机制（人工，可后补）：`commitlint` 或 `git log` 检查脚本（计划）。

## 8. 工具链与 CI

规则：

- lint = `oxlint` + `oxfmt --check` + `tsc --noEmit`；格式化 = `oxfmt`。**不引入** ESLint / Prettier / Biome。
- 参数只定义一处：CI 调用 `pnpm lint` / `pnpm test` / `pnpm build`，不把 flag 复制进 workflow。
- 版本钉住：`packageManager` 固定 pnpm，Node 版本只在 CI 与 Dockerfile 各写一处并保持字面一致。
- CI 在每个分支的 push 与 PR 上跑，不只跑 main。

为什么：bunko 明确写下「本地与 CI 跑同一条命令」，因为分叉的 flag 会造成本地绿、远端红；只跑 main 则让集成分支成为没人检查的地方（ONP-backend 的 CI 注释里记过这一课）。

强制机制（计划）：脚手架落地时建 `.github/workflows/ci.yml`。

## 9. 类型契约

规则：

- 请求/响应类型由 `ONP-backend` 的 OpenAPI 生成；**禁止手写**、**禁止手改生成物**（生成物文件头写清这一点）。
- spec 源文件不入库，只钉 SHA：仓库提交生成产物与 `contract.lock`，CI 只重算产物哈希（见 `docs/adr/0002`）。
- 同步契约是一次显式 PR（`pnpm contract:sync --from <backend 路径>`），评审看 `contract.lock` 的 diff。
- 后端契约变更导致前端类型检查失败是**预期行为**，这是契约漂移的探测器；不要改生成物绕过。

为什么：手写类型一定会漂移；把失败当成信号，比当成噪音好。

React 下怎么落：生成物放独立位置（如 `src/lib/api/generated.ts` 或独立 workspace 包），`lib/api.ts` 与 hooks 引用它，组件不直接引用生成的 DTO。

强制机制（计划）：CI 的 `git diff --exit-code` 步骤。

## 10. 目录与命名

规则：

- 组件文件 PascalCase，hook 文件 `useXxx.ts`，纯函数 camelCase。
- `@/` 别名在 `tsconfig.json` 的 `paths` 与 `vite.config.ts` 的 `resolve.alias` **成对维护**：只加一边，另一方会静默失败。
- 类型导入用 `import type`（`verbatimModuleSyntax`）。
- 若采用生成式组件库，`components/ui/**` 不手改，需要变更就重新生成。
- `app/` 只放路由与外壳；业务编排进 `views/` 或 `features/`。

强制机制（计划）：`tsc` 与评审；别名成对性可写一条脚本检查（计划）。

## 11. 依赖纪律

规则：

- 新增依赖要回答三问：现有依赖能不能做、长期维护成本多少、牵进来的体积/许可/安全风险是否可接受。
- 版本钉住，lockfile 入库；带 postinstall 的依赖必须在 workspace 配置里显式放行，并说明为什么需要它。
- 不在同一提交里既升级依赖又改行为。
- 协同相关库（`yjs`、provider、Univer 的协同插件）升级前先读 `docs/pitfalls.md` 与 ONP-backend 的 `docs/crdt.md`。

强制机制（人工）：评审看三问；CI 用 `pnpm install --frozen-lockfile` 保证 lockfile 一致。

## 12. 文档体系

沿用 ONP-backend 的文档金字塔，按前端裁剪：

- L1 `README.md`：是什么、为什么、快速开始、已知限制、文档导航、License（**必须最后**）。
- L1 `AGENTS.md`：代理与贡献者的入口，只放摘要与指针。
- L2 `docs/agents/*.md`：工程约定（本文件、`issue-tracker.md`、`domain.md`、`triage-labels.md`）。
- L2 `docs/pitfalls.md`：踩坑与底层机制（第一次真正踩到时创建，不预建空文件）。
- L3 `docs/adr/`：难以回退的设计决策。
- L4 `GLOSSARY.md`：领域术语（由 `/domain-modeling` 懒创建）。
- 文档是权威：实现与文档冲突时先改文档，或按文档修正实现；不要「代码对了，文档以后再说」。
- 目录、命令、路径变化时，同一提交内更新引用它们的文档。

强制机制（计划）：链接检查脚本（README 与 `docs/` 的相对链接必须可解析）。

## 13. Univer + Yjs 下的追加约束（待验证）

这几条还没有实测结论，先按「倾向」记录，落地时用实测改写：

1. **协同实例的生命周期在 hook 里**：`Y.Doc`、provider、awareness 由同一个 hook 创建与销毁；Univer 实例必须先于 provider 销毁（bunko 在 y-prosemirror 上踩过「延迟 `setMeta` 打向已销毁视图」，Yjs 系库普遍是这个形态）。卸载顺序用显式的 teardown 闸门，不靠 effect 的隐式顺序。
2. **Univer 实例不进 React 状态**：用 `useRef` 持有实例，避免每次渲染重建；主题、只读态、选区等通过命令式 API 更新，而不是改 props 触发重建。
3. **服务端权威不因 CRDT 改变**：权限、字段校验、唯一性、序号仍以后端为准；客户端 CRDT 只负责编辑收敛，不做权限判断，也不把本地推断当成已保存。

## 14. 还没有决定的事（不要假装已经定了）

- 全局状态方案（是否引入状态库）、路由方案、组件库（是否用生成式组件库）、是否引入组件渲染测试框架。
- 这些在本仓库出现第一批代码时决定，并记为 ADR；在那之前，任何实现都不得以「约定已经这么写了」为由替它们定案。
