# ONP-frontend

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面，网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格；最终以 `docker compose` 交付。**脚手架与工具链已就位，业务功能未开始。**

## Agent skills

### Issue tracker

issues/tickets 以本地 Markdown 存放在 `.scratch/<feature>/`，只留本地、不推送云端。详见 `docs/agents/issue-tracker.md`。

### Triage labels

沿用五个默认标签：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。详见 `docs/agents/triage-labels.md`。

### Domain docs

single-context：根目录 `GLOSSARY.md` + `docs/adr/`。详见 `docs/agents/domain.md`。

### Backend gaps

前端被后端能力挡住的地方集中记在 `docs/backend-gaps.md`（G1–G10），要向后端提问或提需求前先读它。

### Frontend conventions

12 条通用前端工程约定（数据访问分层、视觉 token、文案、窄屏与打印、注释、测试、提交、工具链、类型契约、目录命名、依赖纪律、文档体系），按 React + 自研网格适配。详见 `docs/agents/frontend-conventions.md`。

## 项目定位

- 后端：`ONP-backend`（Go + PostgreSQL；维枢表格的数据、权限、审计与协同通道都在那边）。
- 本仓库：该后端的对应前端，负责表格编辑、协同、视图与权限的**展示层**。
- 网格：自研（TanStack Table + TanStack Virtual），不依赖电子表格库；见 `docs/adr/0006`。
- 交付：`docker compose` 起一整套（静态资源 + 反向代理，含协同 WebSocket 升级）。当前未实现。

## 当前阶段

脚手架、守门脚本、CI 与契约链路已就位；首屏业务功能（表格内核）还没开始。推进顺序：网格内核 PoC → 首屏功能 → 协同（第二里程碑）。

不要顺手做这些事：引入新依赖或新工具链、引入全局状态库、绕过守门脚本、改本文件里的约定。

## 工程约定（摘要）

1. 数据源只经 `src/hooks/**` 与传输层 `src/lib/api.ts`；组件不 `fetch`、不建连接、不读写浏览器存储。
2. 样式只有一套来源：`src/styles/tokens.css` 的三层 token；不写裸色值、调色板类或任意值。
3. 文案克制：标题下不挂小字说明，空态不写句子，破坏性操作必须写后果。
4. 窄屏与打印是验收项，不是加分项。
5. 注释用中文解释「为什么」；不知道设计动机就先问，不要编造。
6. 测试覆盖纯逻辑与组件契约；不做 E2E、不开浏览器（当次明确要求除外）。
7. 提交用中文 conventional commits，一个逻辑单元一个提交，不写 body 列表。
8. 工具链：oxlint + oxfmt + `tsc --noEmit`；CI 与本地跑同一条命令，参数只定义一处。
9. 请求/响应类型由后端 OpenAPI 生成；禁止手写类型、禁止手改生成物。
10. 目录与命名稳定：组件 PascalCase，`@/` 别名在 `tsconfig` 与 `vite.config.ts` 成对维护。
11. 依赖钉版本；带 postinstall 的依赖要显式放行，并说明为什么需要它。
12. 文档是权威：实现与文档冲突先改文档；踩坑集中到 `docs/pitfalls.md`。

## 写代码前的三个检查

- **有工单吗？** 没有就先去 `.scratch/<feature>/issues/NN-*.md` 建一张，模板见 `docs/agents/issue-tracker.md`。
- **改的是展示层还是数据层？** 数据访问只能在 `hooks/` 与传输层；组件只消费 hook 的状态与方法（约定第 1 条）。
- **需要新依赖吗？** 先看约定第 11 条与 README 的「已知限制」，再问用户；不要以「顺便」为理由引入。

## 常用命令

```bash
pnpm install
pnpm dev          # 5173；/v1 与 /v1/collab 代理到后端 8080
pnpm lint         # tsc + oxlint + oxfmt --check + 两个守门脚本
pnpm test         # Vitest
pnpm build
pnpm contract:sync --from ../ONP-backend   # 重新生成契约类型并更新 contract.lock
pnpm contract:check  # 只读校验：产物与 lock 一致，不访问网络
pnpm gate         # lint + test + build + contract:check，合并前必须全绿
docker compose up -d --build   # 需要 Docker daemon；API_UPSTREAM 指向后端
```

CI 与本地跑同一条命令，参数只定义在 package.json 里。
