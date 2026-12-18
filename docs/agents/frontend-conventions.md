# 前端工程约定

本文件是长期约定：写代码、拆模块、评审、派单都以它为准。它与 `AGENTS.md` 的摘要一一对应——摘要是索引，细节在这里。全文 0–14 共 15 节：1–12 是主条，13 是网格与 Yjs 的追加约束，14 是明确还没决定的事。

## 来源与适配

- 来源：`D:\Projects\BITNP\bunko`（Vue 3 的在线协作文档系统）里跑过一轮真实项目的工程约定。
- 只搬**与框架无关**的部分：数据访问分层、视觉 token、文案、窄屏与打印、注释、测试、提交、工具链、类型契约、目录命名、依赖纪律、文档体系。
- **不搬**：Vue 语法约定（`<script setup>`、`withDefaults`、composable 命名）、reka-ui / shadcn-vue 的具体坑、Milkdown / ProseMirror 的编辑器约束。它们在 bunko 的 `docs/pitfalls.md` 与 `docs/design/13-frontend.md` 里，需要时去读原文，不要凭记忆复述。
- 适配目标：React + TypeScript + 自研网格（DOM 虚拟化）+ Yjs（仅长文本单元格），`docker compose` 交付。
- 状态标记：**计划** ＝ 脚手架落地后用脚本或 CI 强制；**人工** ＝ 评审与派单时核对；**待验证** ＝ 还没在真实数据规模与中文输入法下实测，落地时按实测结果改写本条。

## 0. 一条元规则

约定要么可执行，要么写清由谁在什么时机核对。**没有强制机制的约定会在一轮迭代内退化成愿望**——bunko 的两个守门脚本就是这么来的：数据访问与视觉 token 都曾各自被绕过，靠自觉没守住。因此新增约定时必须同时写清「怎么检查」与「在哪一步失败」。

## 1. 分层与数据访问

规则：

- 三层：`views/`（路由级页面，只做编排）→ `components/`（纯展示，props 进、事件出，不发请求）→ `hooks/`（**唯一数据源**：请求、加载与错误状态、协同连接生命周期、变更后重载）。
- 纯函数的目录归属按 [ADR-0003](../adr/0003-workspace-and-directory-boundaries.md)：域内私有纯函数留在 `features/<domain>/`（例如记录页的 `kanban.ts`、`calendar.ts`、`gantt.ts`、`grouping.ts`、`recordTitle.ts`），被两个以上 feature 消费、或属于数据访问与传输层的才进 `lib/`。传输层只有 `lib/api.ts` 一个请求入口，统一加前缀、凭据、Bearer 与 401 单次刷新。
- 组件里禁止：`fetch(`、`new WebSocket(`、`new EventSource(`、`localStorage` / `sessionStorage` / `indexedDB` / `document.cookie`、直接 `import` `yjs` 或 `@onp/collab-client`。
- 组件可以从 `lib/api` **只**导入 `ApiError`（取 `message` 渲染）。想新增可从组件直接导入的导出，先判断它是不是数据访问——是就放进 hook。
- 组件允许给 hook 暴露的错误位赋值（预置写回同一个渲染位），但数据层不需要知道 UI 的前置条件。

为什么：同一份数据会被多个入口消费；错误文案、加载态、竞态与刷新时机集中在一处；组件的 props 就是它的数据契约，能被类型检查住。bunko 的回收站、版本面板、附件面板、文档页都曾各自发请求，最后靠脚本才收住。

React 下怎么落：hook 返回 `{ data, loading, error, reload, mutate }`；跨路由共享的状态用模块级 store（`useSyncExternalStore` 或轻量自建），不层层透传 Context；每篇文档的协同实例由组件作用域 hook 创建，不进全局单例。

本条的目录归属按 [ADR-0003](../adr/0003-workspace-and-directory-boundaries.md) 的裁决：`hooks/` 与 `lib/` 是数据访问层，天然跨域共享，「两个消费者」规则只约束 `components/`。

强制机制（已强制）：`scripts/check-data-access.mjs` 扫描 `apps/web/src/**/*.{ts,tsx}`，放行 `hooks/**`（唯一数据源）；
`lib/api.ts` 只豁免「不要自己发请求」一条规则，浏览器存储另放行 `lib/session.ts`（会话令牌，`docs/adr/0004`）；
组件从 `lib/api` 只允许导入 `ApiError`，并且不得导入 `yjs` 与 `@onp/collab-client`。并入 `pnpm lint`。

反例：页面里 `useEffect(() => { fetch(url) }, [])`；表格组件自己建 WebSocket；组件直接读 `localStorage` 取令牌。

## 2. 视觉 token 单一来源

规则：

- 三层：L1 原语（只出现在 `src/styles/tokens.css`）→ L2 语义（亮/暗成对）→ L3 组件用法。
- 界面代码禁止裸色值（`#hex`、`rgb()`、`hsl()`、`oklch()`、`color-mix()`）、调色板类（`bg-slate-500`）、任意值（`text-[13px]`、`[#fff]`）、裸层级（`z-10`）、裸时长（`duration-200`）、`ease-linear`、非刻度圆角。层级用 `z-panel` / `z-toast`，时长用 `duration-fast` / `duration-base`，缓动用 `ease-standard`。
- 确属第三方库硬约束时，在那一行或上面三行内写 `design-token-exception: <理由>` 放行，理由必须能经受评审。
- 新增 token 必须同时更新本文档与 token 表格；没有消费者的 token 不加。

为什么：界面样式散落是最难回收的技术债；token 也是暗色模式、打印样式与对比度的唯一入口。

React 下怎么落：`tokens.css` 在入口 `import` 一次；第三方组件自带主题时通过 CSS 变量映射到同一套 token，不允许在组件里覆盖色值；若引入生成式组件库，`components/ui/**` 视为豁免但不得手改。

L2 别名（引入组件底座时新增，取舍见 [ADR-0009](../adr/0009-ui-component-base.md)）：`--background`→`--surface`、`--card`/`--popover`→`--panel`、`--secondary`/`--muted`→`--surface-muted`、`--input`→`--border`。别名只写一处、值指向既有语义，不允许另立取值——两套名字各写一份取值，迟早在某次生成里分叉。

表格与外壳的语义 token（票 ui-foundation-07/09，名字以 `tokens.css` 为准）：密度两档用 `--row-height-compact` / `--row-height-comfortable` 与 `--cell-font-size-compact` / `--cell-font-size-comfortable`，由 `grid-density` 工具类落到 `--row-height` / `--cell-font-size`；行悬停用 `--row-hover`（由 accent 混入前景派生，可写格与已知只读格同底色，悬停都可见）；粘列右缘阴影用 `--sticky-shadow-width` / `--sticky-shadow-from`，消费方是 `shadow-sticky` 工具类。中间变量（`--row-height`、`--cell-font-size`）只在工具类里赋值，界面代码不直接写。

飞书风格换肤引入的语义 token（波次 ui-improve-01，名字以 `tokens.css` 为准）：`--page`（页面底，灰）与 `--surface`（面板，白）分开，层级靠「灰底页面 + 白色面板 + 细边框」表达；`--border-subtle` 是行线与列表分隔，比 `--border` 更弱；`--tertiary-foreground` 给行号、计数、时间戳这类「有值但不抢眼」的位置；`--primary-soft` 与 `--destructive-soft` 是选中项与提示条的浅底；`--table-header` 与 `--grid-selected` 由网格与分组表格共用；阴影只有两档 `--shadow-card` / `--shadow-popover`，消费方是 `shadow-card` / `shadow-popover` 工具类，只给「离开页面」的东西用。面包屑层级分隔走 `crumb-item` 工具类的伪元素，不进 DOM——列表项的文本内容要只有层名。

圆角按上游刻度展开：`lg` 等于基准、`md` 为基准 × 0.8；基准取 0.625rem，使现有 `rounded-md` 仍是 0.5rem。按钮的 6px 圆角不靠改基准（生成件的圆角刻度由契约用例钉住），而是 `components/common/AppButton.tsx` 在生成件外面统一收一次（约定第 10 条：不手改 `components/ui/**`）。字体走 `--app-font-sans`（含 `Noto Sans SC` 回退）并映射为 `font-sans`。

弹层圆角 12px 也落在刻度上：`xl` 从上游的 ×1.4 压到 ×1.2，生成件的弹层直接用 `rounded-xl` 就吃到这一档；卡片用 `md`（8px），控件用 `sm`（6px）。不在包装层另起一个自定义圆角类——它与圆角工具类不在同一组，`cn` 合并时不会消解，谁生效取决于 CSS 生成顺序。

暗色只重指一遍 L2 语义名，取值全部来自同一份 L1：`gray-750/800/850/950`、`blue-400/950`、`red-400/950` 是暗侧刻度，只被 `.dark` 引用，亮色的 L2 不碰它们。

按钮的交互底色单独两档：`--surface-hover` 与 `--surface-pressed` 只从 `--surface` 与 `--foreground` 派生（暗色自动翻转），消费方是 `components/common/AppButton.tsx` 对中性档的统一补丁。生成件的 hover 走 `--muted`（等于 `--surface-muted`），在同样灰的页面底上看不出变化，所以仓库自己的按钮一律走这两档，别在业务组件里各写一遍 `hover:bg-…`。

语义变量块**只允许**出现在 `tokens.css`：`styles/index.css` 里出现 `:root` 变量块视为违规，因为生成工具的默认写法会覆盖主题。

强制机制（已强制）：`scripts/check-design-tokens.mjs`，并入 `pnpm lint`。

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

- 窄屏（<480px）保留网格：主字段冻结 + 横向滚动，单元格点按 → 底部弹层（编辑、评论、长文本）；筛选/排序/分组/视图切换合并进「视图配置」抽屉；只读原因用点按后的提示条说明，不依赖 hover（见 `docs/adr/0008`）。
- W2 起四类视图共用同一条窄屏口径：看板与日历横向滚动，甘特左侧记录列粘住、时间轴横滚，分组表头 sticky；视图选择与筛选排序在窄屏收进「视图配置」抽屉，入口按钮常驻（见 `docs/adr/0008` 的 W2 增补段）。
- 表格视图不做浏览器打印，出口是服务端导出（xlsx/csv 异步任务）；记录详情页尚未实现，落地时再决定是否保留 `@media print`。
- 看板、日历、甘特与分组表格同样不做浏览器打印；四类视图都不为打印保留第二套布局。
- 窄屏与打印是**验收项**：改布局的票必须在「验收」里写这两项怎么验证。

为什么：文档与表格类产品会在手机与打印场景被真实使用。bunko 的 480px 断点、以及「隐藏浮层必须用 `visibility: hidden` 而不是 `display: none`」（否则浮层测量得到 0×0）都是踩出来的。

React 下怎么落：断点集中定义（CSS 变量或工具类常量）；打印样式集中在一个 `@media print` 段，不散落到组件里。

强制机制（人工 + 待验证）：虚拟滚动与打印的兼容性（展开全部行还是只打当前页）尚未定，见约定第 14 条；落地时补一条实测结论。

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

React 下怎么落：引入组件测试时用 Testing Library；协同逻辑抽成纯函数与 hook 测试，用 fake socket 与 fake transport，不连真服务端。

强制机制（已强制）：`pnpm test`（CI 的 verify job 也跑它）；「不做 E2E」由评审核对。

## 7. 提交规范

规则：

- 格式：`type(scope): 一行中文说明`；`type` 取 `feat` / `fix` / `refactor` / `docs` / `chore` / `test` / `ci`，`scope` 为模块名（`grid`、`collab`、`hooks`、`contract`…），跨模块不带 scope。
- 批量合入用 `merge: <范围>`：一条提交把已评审的一批提交并回当前分支，消息写明是哪一批；不 squash、不改写被合并的提交，合入者不替别人改历史。
- 一个逻辑单元一个提交；不把重构与行为变更塞进同一条；不写 body 列表。
- 不 push 到集成分支；不替别人 squash。
- 提交后工作树干净，不「顺手」把该提交的文件加进 `.gitignore`。

为什么：中文 conventional 让 `git log` 能直接当变更日志；小提交让 review 与回滚可操作。

强制机制（人工，可后补）：`commitlint` 或 `git log` 检查脚本（计划）。

## 8. 工具链与 CI

规则：

- lint = `oxlint` + `oxfmt --check` + `tsc --noEmit` + 五个守门脚本（文档、数据访问、分层、视觉 token、依赖技能）；格式化 = `oxfmt`。**不引入** ESLint / Prettier / Biome。
- 跨文件死代码 = `pnpm deadcode`（knip）：报未使用的文件、导出与依赖；收口时跑，不进 `gate`。白名单（生成物、生成器别名、CLI 与 CSS 依赖）只放在 `knip.json`，新增条目要写理由。
- 参数只定义一处：CI 的 verify job 只调用 `pnpm gate`（它串起 lint / test / build / contract:check / contract:coverage），不把 flag 或脚本名复制进 workflow；`scripts/ci-parity.test.mjs` 守这条。
- 版本钉住：`packageManager` 固定 pnpm，Node 版本只在 CI 与 Dockerfile 各写一处并保持字面一致。
- CI 在每个分支的 push 与 PR 上跑，不只跑 main。

为什么：bunko 明确写下「本地与 CI 跑同一条命令」，因为分叉的 flag 会造成本地绿、远端红；只跑 main 则让集成分支成为没人检查的地方（ONP-backend 的 CI 注释里记过这一课）。

强制机制（已强制）：`.github/workflows/ci.yml` 的 `verify` 与 `image` 两个 job。

## 9. 类型契约

规则：

- 请求/响应类型由 `ONP-backend` 的 OpenAPI 生成；**禁止手写**、**禁止手改生成物**（生成物文件头写清这一点）。
- spec 源文件不入库，只钉 SHA：仓库提交生成产物与 `contract.lock`（源仓库、commit、spec sha256、生成器版本、产物 sha256），CI 只重算产物哈希（见 `docs/adr/0002`）。
- 同步契约是一次显式 PR（`pnpm contract:sync --from <backend 路径>`），评审看 `contract.lock` 的 diff。
- 后端契约变更导致前端类型检查失败是**预期行为**，这是契约漂移的探测器；不要改生成物绕过。
- 覆盖账本：哪些操作已有消费点见 [contract-coverage.md](contract-coverage.md)；契约同步 PR 必须同时更新 `contract-coverage.json`。

为什么：手写类型一定会漂移；把失败当成信号，比当成噪音好。

React 下怎么落：生成物放独立位置（如 `src/lib/api/generated.ts` 或独立 workspace 包），`lib/api.ts` 与 hooks 引用它，组件不直接引用生成的 DTO。

强制机制（已强制）：`pnpm contract:check`（本地 gate 与 CI verify job 都跑），校验生成物 sha256 与 lock 一致；生成物本身由 `pnpm lint` 的 `tsc -p packages/api-types` 类型检查兜住。

## 10. 目录与命名

规则：

- 组件文件 PascalCase，hook 文件 `useXxx.ts`，纯函数 camelCase。
- `@/` 别名在**三处成对维护**：`tsconfig.json` 的 `paths`、`vite.config.ts` 与 `vitest.config.ts` 的 `resolve.alias`，三处必须指向同一目录；只加一边，另一方会静默失败。
- 类型导入用 `import type`（`verbatimModuleSyntax`）。
- `components/ui/**` 是生成式组件库的产物（shadcn 分发方式，Radix 底座，当前十一件）：**不手改**，需要不同行为就在它外面包一层自己的组件，或者重新生成后 `--diff` 比对。重新生成用 `add --diff`，不手抄；生成物被告警的 a11y 问题同样靠「要改就重新生成」，不就地修。
- 三条门禁按目录整棵豁免这一个目录：视觉 token 原本就跳过 `ui`，`oxfmt` 与 `oxlint` 在配置里用 `**/components/ui/**` 忽略。豁免不扩大到 `components/` 其余部分，使用处（`features/**`）仍受全部规则约束（[ADR-0009](../adr/0009-ui-component-base.md)）。
- `app/` 只放路由与外壳；业务编排进 `features/<domain>/`（见 `docs/adr/0003`）。

强制机制（已强制）：`tsc` 与评审；`scripts/check-docs.mjs` 比对三处别名指向同一目录，不一致即 `pnpm lint` 失败。

## 11. 依赖纪律

规则：

- 新增依赖要回答三问：现有依赖能不能做、长期维护成本多少、牵进来的体积/许可/安全风险是否可接受。
- 版本钉住，lockfile 入库；带 postinstall 的依赖必须在 workspace 配置里显式放行，并说明为什么需要它。
- 不在同一提交里既升级依赖又改行为。
- 协同相关库（`yjs` 与 `packages/collab-client` 依赖的编解码库）升级前先读 `docs/pitfalls.md` 与 ONP-backend 的 `docs/crdt.md`。
- 依赖自带的 agent skills 一律不批准：新增带 `skills/` 的依赖要说明为什么需要它，并在 `pnpm-workspace.yaml` 的 `permissions.<pkg>.skills: false` 显式拒绝。批准等于把第三方写的提示词放进每个会话的上下文（见 AGENTS.md 的环境事实）。

强制机制（人工 + 已强制）：评审看三问；CI 用 `pnpm install --frozen-lockfile` 保证 lockfile 一致；`pnpm skills:check`（并入 `pnpm lint`）核对每一个带 `skills/` 的依赖都有显式拒绝。

## 12. 文档体系

沿用 ONP-backend 的文档金字塔，按前端裁剪：

- L1 `README.md`：是什么、为什么、快速开始、已知限制、文档导航、License（**必须最后**）。
- L1 `AGENTS.md`：代理与贡献者的入口，只放摘要与指针。
- L2 `docs/agents/*.md`：工程约定（本文件、`issue-tracker.md`、`domain.md`、`triage-labels.md`、`contract-coverage.md`）。
- L2 `docs/pitfalls.md`：踩坑与底层机制（第一次真正踩到时创建，不预建空文件）。
- L3 `docs/adr/`：难以回退的设计决策。
- L4 `GLOSSARY.md`：领域术语（由 `/domain-modeling` 懒创建）。
- 文档是权威：实现与文档冲突时先改文档，或按文档修正实现；不要「代码对了，文档以后再说」。
- 目录、命令、路径变化时，同一提交内更新引用它们的文档。

强制机制（已强制）：`scripts/check-docs.mjs`——README 与 `docs/` 的相对链接必须可解析，点名的 `pnpm` 命令必须在根 `package.json` 里存在，ADR 编号连续且文档写的范围与目录一致。

## 13. 自研网格与 Yjs 的追加约束

1. **只读是数据，不是样式，未知不置灰**：可写性由服务端决定——记录读响应里的 `can_write` 与 `fields_writable` 是主路径（`docs/adr/0010` 的后续段），行不可写整行只读、字段不在集合里该格只读。旧后端缺这两个键时回到**未知按可写**（乐观编辑），被服务端拒绝（403）后整表降级只读，并在工具栏留一行 `role="status"` 说明原因。置灰只留给「已知的只读」：字段类型还没有编辑形态（`formula`、`attachment`、`location`、`stage`、`button`、`lookup`）与 403 之后的整表降级；形态是弱化文字，不是整块灰底。判定只走 `grid/access.ts` 一个入口，解释性文案走带延迟的 tooltip，不与操作并列。取舍与代价见 [ADR-0010](../adr/0010-unknown-writability-optimistic.md)。
2. **单元格编辑会话有显式生命周期**：草稿、提交与失败回滚、只读终态和焦点去向由 `grid/editSession.ts` 的编辑会话持有，行内、桌面选项下拉与窄屏弹层共用同一个模块。草稿型失败保留草稿可重试，即时控件失败回滚到已确认值；服务端判定字段只读是终态。行内普通 Enter 提交成功后进入下一行同列编辑，下一行不可写或已在最后一行则退出编辑并停在原格；输入法组合中的 Enter 不提交。
3. **Yjs 只覆盖长文本单元格**：`Y.Doc` 的创建与销毁跟编辑会话绑定（网格的 `onEditBegin/onEditEnd` → 数据层的 `beginText/endText`），不进全局 store；W3 起文本提交带 `text_update` 走字符级合并，连接不可用时退回普通值（[ADR-0012](../adr/0012-collaboration-wave-and-degradation.md)），窄屏弹层里的长文本仍按普通文本提交。
   会话令牌（access 驻内存、refresh 进 `sessionStorage`）另存在 `lib/session.ts`，它属于数据访问层的存储豁免，不是组件违规，见第 1 条与 `docs/adr/0004`。
4. **服务端权威不因 CRDT 改变**：权限、字段校验、唯一性、序号仍以后端为准；客户端只负责编辑收敛，不做权限判断，也不把本地推断当成已保存。
5. **虚拟滚动要为打印与测试留出口**：滚动容器必须能「展开全部行」用于打印与视觉回归，否则打印与快照测试都无从谈起。

## 14. 还没有决定的事（不要假装已经定了）

- 网格渲染内核已按 `docs/adr/0006` 落地（DOM 虚拟化 + 自研单元格交互）；1 万行滚动、中文 IME 与 p95 仍是人工实测项，实测结论回写这条与 README 的已知限制。
- M3 表单视图与公开提交的公开面（谁可见、匿名入口、限流与反滥用）尚未定；届时先补 ADR，不在 W3 的实现里预埋。
- 这些在本仓库出现第一批代码时决定，并记为 ADR；在那之前，任何实现都不得以「约定已经这么写了」为由替它们定案。
