# 网协维枢前端（ONP-frontend）

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面，网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格；最终以 `docker compose` 交付。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Yjs](https://img.shields.io/badge/Yjs-CRDT-1F2937)](https://yjs.dev)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

**当前状态：第二里程碑 W3「协同」已交付。** 同一张表可以由两个浏览器同时编辑：单元格提交走协同 op 并等待确认，断线后按序号补齐，在线成员与光标可见，长文本走 Yjs 增量，视图配置实时同步；连接不可用时自动退回 REST 并标明「非实时」。W1/W2 的建表、字段、导入粘贴与四类视图都保留。`pnpm install / lint / test / build / gate / contract:check / contract:coverage` 都能跑；契约覆盖 28/168 个操作有消费点。分期与降级路径见 [ADR-0012](docs/adr/0012-collaboration-wave-and-degradation.md)。

## 为什么（Why）

维枢表格的前端不是「把 API 结果画成表格」：编辑要实时、协同要收敛、权限要跟着数据走、样式要能长期维护。ONP 在前端上的取舍：

| 维度 | 本仓库的做法 | 典型 SaaS 表格产品前端 |
|---|---|---|
| 编辑 | 自研 DOM 虚拟网格承载编辑；长文本单元格以 Yjs 文档为准 | 厂商闭源实现 |
| 协同 | 单表 WebSocket；连接、序号与补齐封装在 hook 里，组件不直接持连接；REST 仍是降级路径 | 厂商实现 |
| 权限 | 只做展示与交互降级，判定结果以服务端返回为准 | 通常也回落到服务端 |
| 契约 | 请求/响应类型由后端 OpenAPI 生成，契约漂移在类型检查时报错 | 视厂商 |
| 交付 | `docker compose` 起静态前端与反向代理，配置走环境变量 | 厂商托管 |
| 一致性 | 数据访问、样式、文案、提交、测试各只有一套约定，且有守门脚本 | 视团队 |

**它不是什么**：不是后端（数据、权限、审计都在 `ONP-backend`），不是设计系统仓库，也不是多端产品（暂不做移动端原生与离线优先）。

## 核心能力（W3 已交付）

本表写的是当前分支**已交付**的界面能力；没有交付的项在「已知限制」里逐条列出，阶段划分见 [ADR-0011](docs/adr/0011-milestone-phasing-and-view-model.md)。

| 能力域 | 现在能做什么 |
|---|---|
| 字段 | 22 类字段的只读呈现（未知类型走兜底，不崩不丢值）；8 类可编辑：文本、数字、单选、多选、日期、复选框、电话、网址；其余类型标出只读原因 |
| 记录 | 分页（游标 / offset 互斥）、新建、删除（写清 30 天内可恢复）、单格编辑（PATCH + version）、批量粘贴（矩阵解析、≤200 行切块、`batchCreate` 全或无 / `batchUpdate` 逐条、部分成功面板、429 退避一次） |
| 视图 | 四类视图：表格、看板（按选项分列）、日历（月网格）、甘特（起止日期成条）；新建（按类型选配置字段）、切换、复制、重命名、删除；服务端视图配置驱动的列序、显隐、宽度、行高、筛选、排序与分组（分组维度在表格工具栏配置）；分组表格带组头、条数与单字段求和（只读）；表单视图不在范围 |
| 协同 | 单表 WebSocket：单元格 op 提交与确认、断线按序号补齐（超窗口转快照后整页重取）、在线成员与网格光标、长文本 Yjs 增量、视图配置实时同步；连接未就绪或同步中退回 REST，界面标「非实时 / 同步中」 |
| 结构 | 建应用（后端在同一事务里建默认表）、建表（可带初始字段）、字段新增 / 改属性 / 选项 / 排序 / 删除 / 恢复（含删除后的视图降级提示） |
| 数据访问 | 唯一入口 hooks + `lib/api.ts`：统一前缀、Bearer、401 单次刷新、错误信封；422 / 409 / 403 / 429 各有文案与后果 |
| 权限 | 以服务端下发的 `can_write` 与 `fields_writable` 为准；旧后端缺这两个键时乐观编辑 + 403 整表降级（`docs/adr/0010`） |
| 界面层 | 应用外壳与面包屑、加载 / 错误 / 空三态、工具栏与写入 Toast、行高按视图配置映射到两档密度、首列冻结与行号、列宽拖拽与键盘调宽、窄屏抽屉与单元格底部弹层；视觉按飞书风格换肤（灰底页面 + 白色面板、飞书蓝主色、视图标签条与图标工具栏）；组件底座为 Radix + 十一件生成物（`docs/adr/0009`） |
| 契约 | 请求 / 响应类型由后端 OpenAPI 生成，生成物不手改；覆盖账本见 [contract-coverage.md](docs/agents/contract-coverage.md) |
| 交付 | `docker compose` 单机形态：静态资源 + 反向代理（含协同 WebSocket 升级） |

## 快速开始

前置条件：Node 24 与 pnpm 12（`corepack enable` 即可）。

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5173，/v1 与 /v1/collab 代理到后端 127.0.0.1:8080
pnpm gate       # lint + test + build + 契约校验与覆盖账本，合并前必须全绿
```

确认脚手架正常：

```bash
pnpm test
```

容器形态（需要 Docker daemon；后端按自己的 compose 部署）：

```bash
cp .env.example .env
docker compose up -d --build
curl -s http://127.0.0.1:8088/_health
# ok
```

`API_UPSTREAM` 指向后端（compose 内可用 `http://api:8080`），反代路径见 `docs/adr/0005`。

接口类型来自后端 OpenAPI，但 spec 不进这个仓库（`docs/adr/0002`）。有后端检出时：

```bash
pnpm contract:sync --from ../ONP-backend   # 生成 packages/api-types 并写 contract.lock
pnpm contract:check                        # 只读校验，已并入 pnpm gate（CI 跑的就是它）
```

PoC 页面：`pnpm dev` 后打开 `http://127.0.0.1:5173/poc/grid`——10000 行只读数据、双击或 Enter 编辑、滚动时采样帧延迟；只读行与只读列不会进入编辑。

开工前先读 `AGENTS.md`、`docs/agents/frontend-conventions.md` 与 `docs/agents/issue-tracker.md`。

### 本地调试：一键起前后端（不用 docker）

调试阶段不跑容器：`pnpm dev:all` 按 `.env.local` 确认/拉起本机 PostgreSQL、起后端（`go run ./cmd/onp`）、起前端 Vite，Ctrl+C 一起收。

```bash
pnpm dev:all
```

首次运行会生成 `.env.local`（已被 `.gitignore` 忽略，含随机密钥）并退出，先看一眼再跑第二次。后端按 `ONP_BACKEND_DIR`（默认 `../ONP-backend`）定位；库按 `DATABASE_URL` 的 host/port 探活，没起时用 `ONP_PG_DATA`（默认 `../.local-pg`）的数据目录拉起，二进制从 `ONP_PG_BIN` 或该目录的 `postmaster.opts` 推断。

只想起前端仍是 `pnpm dev`；后端仓库自己的 compose 仍用于非调试场景。

## 配置

运行期配置见 [.env.example](.env.example)：`API_UPSTREAM`（后端地址，含协同 WS）与 `WEB_PORT`（本机映射端口，默认 8088）。构建产物不含任何环境值；契约来源身份记录在仓库根的 `contract.lock`（见 `docs/adr/0002`）。

<details>
<summary>技术栈与目录结构</summary>

| 层 | 技术 |
|---|---|
| 界面 | React + TypeScript |
| 表格 | 自研网格（DOM 虚拟化 + TanStack Virtual 滚动；不接 TanStack Table） |
| 协同 | WebSocket + Yjs（仅长文本单元格；后端单实例广播） |
| 构建 | Vite + pnpm workspace |
| 质量 | oxlint + oxfmt + `tsc --noEmit` + Vitest + 五个守门脚本（文档、数据访问、分层、视觉 token、依赖技能） |
| 交付 | Docker Compose（静态资源 + 反向代理） |

```text
apps/web/src/
  app/           应用外壳与路由
  features/      按领域切分的页面与域内私有件
  components/    跨域复用的展示组件（ui/ 为生成物）
  grid/          网格模块：渲染内核、选区、编辑会话、字段格式化、帧延迟分位与数据适配
  hooks/         唯一的数据源入口：请求、状态、连接生命周期
  lib/           纯函数与传输层（api 封装、会话令牌、Query 键、契约别名）
  styles/        视觉 token 的唯一来源
packages/
  api-types/     由后端 OpenAPI 生成的类型（只由 pnpm contract:sync 改写）
  collab-client/ 协同帧、会话状态机、Yjs 文档与桥（连接与 UI 在 apps/web 的 hooks）
scripts/         守门脚本（文档、数据访问、分层、视觉 token、依赖技能）与契约工具
docs/            工程约定、ADR、后端缺口
nginx/           反代模板（容器启动时注入 API_UPSTREAM）
```

目录已随脚手架落地；本段与 `docs/agents/frontend-conventions.md` 第 10 条的路径必须一致。

</details>

## 已知限制与现在不做什么

- **W3「协同」已交付，边界仍是单实例**：表格 / 看板 / 日历 / 甘特都能建与切，看板、日历、甘特与分组表格只读呈现；表单视图、评论与历史、导入导出、全表搜索、视图共享与视图级权限、平台管理面仍没有；分期见 `docs/adr/0011`，协同的降级与重开条件见 `docs/adr/0012`。
- **字段类型**：22 类里只有 8 类可编辑；人员、关联、查找引用、公式、附件、位置、阶段、按钮以及系统字段（创建人 / 创建时间 / 更新人 / 更新时间 / 自动编号）只读，各自说明原因（`apps/web/src/grid/fields/registry.tsx`）。人员字段显示用户 ID 尾段——`/users` 是租户管理接口，普通成员可能换不到姓名，需要显示姓名时先补一条后端缺口。未知类型走兜底注册：显示原值并标只读，不崩不丢值。
- **视图**：四类视图（表格 / 看板 / 日历 / 甘特）可建可切；列表里没有表格视图时，默认回落到第一个渲染器已就位的视图，不引入 `is_default`。看板按分组字段的选项分列（横向滚动，不拖卡片，列头只报已加载条数）；日历只做月网格、切月不重新取数（页脚写明「仅显示已加载 N 条」）；甘特只有月 / 周两档刻度，时间窗口只覆盖已加载页；分组表格只读（组头可折叠、可求和，组头写摘要总数并注明本页条数），编辑请切回未分组视图。配置只写回已实现的小节（`filter`、`sort`、`group`、`fields`）：筛选排序在四类视图顶部都有入口（窄屏收进「视图配置」抽屉），分组在表格工具栏配置、最多两个可枚举字段；`row_height` 只读，用来映射密度档位，界面上还没有改行高的入口；表单视图与视图级权限不在范围内。按视图取数返回的 `warnings[]`（字段被删、配置降级）在四类视图里都以一条 `role=status` 提示呈现，与加载错误分开。
- **筛选与排序**：在服务端执行，前端只构造 DSL；算子按字段类型白名单给出，服务端 422 兜底。排序最多 3 个键；多选、复选框与关联 / 查找引用字段没有有意义的存储顺序，不可排序。分页按视图能力退化：响应给了 `next_cursor` 用游标，否则用 offset（分组视图只支持 offset，见 G4）。
- **列宽与列序写进视图配置**：拖宽、隐藏列、左右移动都 PATCH 到当前视图的 `config.fields`（整节替换），刷新或换设备后保持；可拖范围 40–1000 与服务端一致，服务端存下的宽度原样生效。表还没有表格视图时列宽只活在本页会话里，写回失败会恢复上一次设置并提示。
- **批量粘贴**：按行切块（每请求 ≤200 行）串行发送；`batchCreate` 是单事务全或无，`batchUpdate` 逐条独立，部分成功的面板分开呈现这两种语义；429 退避重试一次，`limit.batch_size_exceeded` 按服务端上限再切。没有撤销，失败行要对准「第几行、哪一列」重贴。
- **删除是归档**：30 天内可恢复，但界面只写后果，没有回收站与恢复入口（字段恢复只在删除后的同一次会话里给）。
- **可写性主路径是服务端下发**：记录读响应带 `can_write` 与 `fields_writable`（后端 ADR-0017）；旧后端缺这两个键时退回乐观编辑 + 403 降级，误触会产生一次失败请求（`docs/adr/0010` 的代价段）。
- **403 降级只活在本页内存**：降级按 `tableId` 记在前端会话内存里，切表不串、刷新即忘；被拒一次后整张表转只读，直到刷新或权限恢复。
- **不接 TanStack Table**：排序、筛选、分组在服务端，列交互（宽度、冻结、显隐）自研；依赖已从 `apps/web/package.json` 移除，取舍见 `docs/adr/0011`。
- **协同是单实例、尽力而为**：后端广播是进程内单实例，多实例部署时跨实例不实时（靠 `resume` 补齐）；视图帧可丢且不重放，客户端用 `GET /views/{id}` 快照对齐；长文本字符级合并只覆盖网格行内编辑，窄屏弹层仍按普通文本提交；成员列表包含自己，光标只显示他人；窄屏不画光标、不显示成员列表。单实例替换为 Redis/NATS 才重开水平扩展（`docs/adr/0012`）。
- **入口包随协同变大**：Yjs 与协同客户端进主包后构建产物约 830 KB（gzip 约 258 KB）；需要首屏更轻时按路由拆包，但不要为此拆掉「数据访问只在 hooks」的边界。
- **窄屏只到「能看、能改单格」**：<480px 保留网格，主字段冻结、横向滚动，单元格点按开底部弹层，视图配置进抽屉；看板与日历横向滚动，甘特左侧记录列粘住、时间轴横滚，分组表头 sticky，顶部控件换行而不隐藏。跨行对照会很难受（`docs/adr/0008`）。四类视图都不做浏览器打印，出口是服务端导出（导出界面还没做）。
- **网格内核只做表格视图**：DOM 虚拟化承载单元格渲染与编辑；1 万行滚动的 p95 与中文输入法表现仍要人工实测，测试只覆盖纯逻辑与组件契约（`docs/adr/0006`）。
- **记录页地址带应用前缀**：`/apps/:appId/tables/:tableId`（外壳要从地址里知道当前应用）；旧链接会 404，暂不做重定向。
- **组件底座是 Radix + 十一件生成物**：只生成 `button`、`dialog`、`dropdown-menu`、`popover`、`select`、`tooltip`、`checkbox`、`label`、`sonner`、`tabs`、`badge`，没有 `input`、`table`、`command` 等；缺的件要重新生成或自己包一层。体积与升级代价见 `docs/adr/0009`。
- **生成物整目录豁免且不手改**：`apps/web/src/components/ui/**` 不参与视觉 token、格式与 lint 三条门禁（只限这一个目录），手改会在下次重新生成时丢掉。
- **暗色只走 class 策略**：由 `.dark` 类触发，不跟随系统偏好，也没有切换开关；只做到「暗色下仍可用」，对比度靠人工确认。
- **权限判断以服务端为准**：前端按钮的可用状态只是交互提示，不能当作安全边界。
- 暂不做：移动端原生外壳、离线优先（无 IndexedDB 持久化）、i18n 框架、SSR、端到端自动化测试。
- **没有许可证**：见文末 License。

## 文档导航

| 层级 | 文档 | 读者 |
|---|---|---|
| L1 入口 | `README.md` | 首次到访者、评估者 |
| L1 约定 | `AGENTS.md` | 代理与贡献者 |
| L2 工程约定 | `docs/agents/frontend-conventions.md` | 贡献者 |
| L2 流程 | `docs/agents/issue-tracker.md` · `docs/agents/triage-labels.md` | 代理、维护者 |
| L2 领域 | `docs/agents/domain.md` · `GLOSSARY.md` | 所有人 |
| L2 决策 | `docs/adr/`（0001–0012） | 维护者、审计者 |
| L2 后端对齐 | `docs/backend-gaps.md` | 前端与后端维护者 |
| L2 验收 | `docs/agents/collab-acceptance.md` | 验收人、维护者 |
| L3 踩坑 | `docs/pitfalls.md` | 贡献者 |

`docs/pitfalls.md` 已记下工具链、网格与组件底座三批踩坑，新踩到的坑继续往里加；`GLOSSARY.md` 与 `docs/adr/` 已随第一批决策建立。

## License

当前仓库尚未附带 `LICENSE` 文件，即未选择开源许可证（在补充许可证前按「保留所有权利」处理）。若计划开源，请在发布前添加 `LICENSE` 并同步本节的说明。
