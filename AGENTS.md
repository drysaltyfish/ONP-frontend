# ONP-frontend

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面；网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格。
第二里程碑 W3「协同」已交付：建应用 / 建表 / 加字段 / 录数据 / 粘贴 / 筛选排序 / 列配置，表格、看板、日历、甘特与分组视图，以及双客户端实时写入、断线补齐、在线光标、长文本 Yjs 与视图配置同步都能在界面上走完。阶段与已知限制以 README 为准，取舍见 `docs/adr/0011` 与 `docs/adr/0012`；波次收口按 [`docs/agents/closeout.md`](docs/agents/closeout.md) 的清单同步文档、验收与评审。

## 非目标（不要「顺手」实现）

移动端原生外壳、离线优先（无 IndexedDB 持久化）、i18n 框架、SSR、端到端自动化测试、表单视图（公开提交属后端 M3）、
评论与历史、导入导出、全表搜索、视图共享与视图级权限。权威清单与取舍见 `docs/adr/0011` 与 README 的「已知限制」；
多视图（表格 / 看板 / 日历 / 甘特与分组）已在 W2 交付，不再是待办；表单视图留给 M3。

## Agent skills

### Issue tracker

工单与 spec 以本地 Markdown 存放在 `.scratch/<feature>/`，只留本地。详见 `docs/agents/issue-tracker.md`。

### Triage labels

五个默认标签。详见 `docs/agents/triage-labels.md`。

### Domain docs

single-context：`GLOSSARY.md` + `docs/adr/`。详见 `docs/agents/domain.md`。

### Backend gaps

被后端能力挡住的地方在 `docs/backend-gaps.md`（G1–G11）；向后端提需求前先读它。

### Frontend conventions

约定 0–14 共 15 节（1–12 为主条，13 是网格与 Yjs 的追加约束，14 是明确未决的事）与强制机制（5 个守门脚本、提交钩子、CI）。详见 `docs/agents/frontend-conventions.md`。

## 写代码前的三个检查

- **有工单吗？** 没有就建 `.scratch/<feature>/issues/NN-*.md`。
- **改的是展示层还是数据层？** 数据访问只在 `hooks/` 与 `lib/api.ts`。
- **需要新依赖吗？** 先看约定第 11 条与 README 的已知限制，再问用户。

## 环境事实

- 原生命令成败看 `$LASTEXITCODE`；PowerShell 会把 git/pnpm 写进 stderr 的进度记成 error record，`NativeCommandError` 不代表失败。
- 提交钩子由 `pnpm install` 的 `prepare` 设置 `core.hooksPath=.githooks`；它只检查暂存文件，全量门禁是 `pnpm gate`。
- 依赖自带的 agent skills 一律不批准：新增带 `skills/` 的依赖要说明为什么需要它，并在 `pnpm-workspace.yaml` 的 `permissions.<pkg>.skills: false` 显式拒绝；`pnpm skills:check`（并入 `pnpm lint`）核对每一个。技能放 `~/.dsh/skills`。
- 批量改完先 `pnpm format`，再 `pnpm gate`；提交钩子只格式化暂存文件，不能替整棵树补格式。
- 跨文件死代码用 `pnpm deadcode`（knip，配置在 `knip.json`）；它是收口检查，不在 `pnpm gate` 里（生成物、CLI 与 CSS 导入会误报，白名单新增要写理由）。

## 去哪找

| 路径 | 用途 |
|---|---|
| `apps/web/src/app/` | 路由与应用外壳，只做编排 |
| `apps/web/src/features/<domain>/` | 按领域切分的页面与域内私有件（`auth` / `grid` / `records` / `workspace`） |
| `apps/web/src/components/` | 跨域展示组件；`ui/` 是生成物，不手改 |
| `apps/web/src/grid/` | 网格内核：渲染、选区、编辑会话、字段注册表、可写性判定 |
| `apps/web/src/hooks/` | 唯一数据源：请求、加载与错误状态、协同连接生命周期 |
| `apps/web/src/lib/` | 纯函数与传输层（`api.ts`、`session.ts`、契约别名） |
| `apps/web/src/styles/` | 视觉 token 的唯一来源（`tokens.css`） |
| `packages/api-types/` | 后端 OpenAPI 生成的类型与契约锁，不手改 |
| `packages/collab-client/` | 协同帧、会话状态机、Yjs 文档与桥（连接与 UI 在 `apps/web` 的 hooks） |
| `scripts/` | 5 个守门脚本与它们的自测、契约工具 |
| `docs/` | 约定（`agents/`）、决策（`adr/`）、后端缺口、踩坑 |
| `ONP-backend/docs/`（只读） | 后端事实来源：`api/collab-protocol.md`、`views.md`、`m2-acceptance.md`；前端 ADR 不复制这些内容 |

关键文件：

- `apps/web/src/lib/api.ts`：唯一请求入口（前缀、Bearer、401 单次刷新、错误信封）。
- `apps/web/src/hooks/useRecords.ts` / `useCellWrite.ts`：记录读取与单格写入（协同就绪走 op，否则退回 REST；结算在 `hooks/collab/cellChannel.ts`）。
- `apps/web/src/hooks/useCollabConnection.ts` / `hooks/collab/store.ts`：一张表的连接生命周期、写入能力（`writeMode`）与窄端口；出站队列在 `hooks/collab/socket.ts`。
- `apps/web/src/grid/access.ts`：可写性判定的唯一入口（`docs/adr/0010`）。
- `apps/web/src/styles/tokens.css`：L1 原语与 L2 语义 token。
- `packages/api-types/src/generated.ts` 与 `contract.lock`：契约身份，只由 `pnpm contract:sync` 改写。
- 命令与本地开发：README 的「快速开始」；脚本真源是根 `package.json`。
- 决策：`docs/adr/`；术语：`GLOSSARY.md`；踩坑：`docs/pitfalls.md`。
- 当前阶段与已知限制：README。
