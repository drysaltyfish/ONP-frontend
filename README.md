# 网协维枢前端（ONP-frontend）

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面，网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格；最终以 `docker compose` 交付。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Yjs](https://img.shields.io/badge/Yjs-CRDT-1F2937)](https://yjs.dev)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

**当前状态：脚手架、契约链路与网格内核已就位；第一条纵向切片已打通（登录 → 应用与表 → 记录分页 → 单格写入）。** `pnpm install / lint / test / build / gate / contract:check` 都能跑；协同只到桥与协议层，尚未接线。

## 为什么（Why）

维枢表格的前端不是「把 API 结果画成表格」：编辑要实时、协同要收敛、权限要跟着数据走、样式要能长期维护。ONP 在前端上的取舍：

| 维度 | 本仓库的做法 | 典型 SaaS 表格产品前端 |
|---|---|---|
| 编辑 | 自研 DOM 虚拟网格承载编辑；长文本单元格以 Yjs 文档为准 | 厂商闭源实现 |
| 协同 | 第二里程碑接协同通道；连接、序号与重放封装在 hook 里，组件不直接持连接 | 厂商实现 |
| 权限 | 只做展示与交互降级，判定结果以服务端返回为准 | 通常也回落到服务端 |
| 契约 | 请求/响应类型由后端 OpenAPI 生成，契约漂移在类型检查时报错 | 视厂商 |
| 交付 | `docker compose` 起静态前端与反向代理，配置走环境变量 | 厂商托管 |
| 一致性 | 数据访问、样式、文案、提交、测试各只有一套约定，且有守门脚本 | 视团队 |

**它不是什么**：不是后端（数据、权限、审计都在 `ONP-backend`），不是设计系统仓库，也不是多端产品（暂不做移动端原生与离线优先）。

## 核心能力（计划范围）

本表是**计划**，不是已交付能力；每一项都要等对应里程碑的验收证据。标「已落地」的一行是例外：它是当前分支已交付的界面层，验收见 `docs/adr/0009`。

| 能力域 | 计划内容 |
|---|---|
| 表格编辑 | 自研网格：字段渲染、单元格编辑、筛选排序、分组展示 |
| 实时协同 | Yjs 文档 + 服务端协同通道，多人光标与在线状态 |
| 数据访问 | 唯一数据源入口（hooks）+ 传输层，统一鉴权刷新与错误映射 |
| 契约 | 由后端 OpenAPI 生成的请求/响应类型，生成物不入手改 |
| 界面 | 视图切换、字段展示、加载/错误/空态三态，窄屏与打印可用 |
| 界面层现状（已落地） | 应用外壳与面包屑、空态/载入/错误三态、记录工具栏与写入 Toast、网格密度与首列冻结/行号/列宽拖拽、窄屏抽屉与单元格底部弹层，组件底座为 Radix + 十一件生成物 |
| 交付 | `docker compose` 单机形态：静态资源 + 反向代理（含协同 WebSocket 升级） |

## 快速开始

前置条件：Node 24 与 pnpm 12（`corepack enable` 即可）。

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5173，/v1 与 /v1/collab 代理到后端 127.0.0.1:8080
pnpm gate       # lint + test + build，合并前必须全绿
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

## 配置

运行期配置见 [.env.example](.env.example)：`API_UPSTREAM`（后端地址，含协同 WS）与 `WEB_PORT`（本机映射端口，默认 8088）。构建产物不含任何环境值；契约来源身份记录在仓库根的 `contract.lock`（见 `docs/adr/0002`）。

<details>
<summary>技术栈与目录结构</summary>

| 层 | 技术 |
|---|---|
| 界面 | React + TypeScript |
| 表格 | 自研网格（TanStack Virtual；TanStack Table 待视图里程碑接线） |
| 协同 | Yjs（仅长文本单元格；通道在第二里程碑） |
| 构建 | Vite + pnpm workspace |
| 质量 | oxlint + oxfmt + `tsc --noEmit` + Vitest + 四个守门脚本 |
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
  collab-client/ 协同帧、会话状态机、Yjs 文档装配、入站限速与 provider（未接 WebSocket 适配与 UI）
scripts/         守门脚本（文档、数据访问、分层、视觉 token）与契约工具
docs/            工程约定、ADR、后端缺口
nginx/           反代模板（容器启动时注入 API_UPSTREAM）
```

目录已随脚手架落地；本段与 `docs/agents/frontend-conventions.md` 第 10 条的路径必须一致。

</details>

## 已知限制与现在不做什么

- **业务功能只到第一条纵向切片**：登录、应用与表列表、记录分页、单格写入（含 403 权限降级与 409 冲突）；视图、筛选排序、评论、历史、导入导出都还没有。
- **可写性由服务端下发**：记录读响应带 `can_write` 与 `fields_writable`（后端 ADR-0017），网格按「行可写且字段在集合里」判定某格能否编辑，`can_write=false` 整行只读、字段不在集合里该格只读，都不再整表置灰。旧后端缺这两个键时退回乐观编辑 + 403 降级（`docs/adr/0010` 仍是兼容路径）。
- **403 降级只活在本页内存**：它是旧后端（无 `can_write`）与「写时值越界」的兼容路径——降级按 `tableId` 记在前端会话内存里，切表不串、刷新即忘。主路径已改为服务端下发的可写性，见上一条。
- **没有许可证**：见文末 License。
- 暂不做：移动端原生外壳、离线优先（无 IndexedDB 持久化）、i18n 框架、SSR、服务端渲染、端到端自动化测试。
- 网格内核只覆盖文本/单选/日期三种字段、单格编辑与虚拟滚动；排序、分组、筛选、粘贴矩阵与协同都不在里面。浏览器内的 p95 与中文输入法表现需要人工实测，测试只覆盖纯逻辑与组件契约。
- **列宽、列显隐与列序写进视图配置**：拖宽、隐藏列、左右移动都 PATCH 到当前视图的 `config.fields`（整节替换），刷新或换设备后保持；表还没有表格视图时列宽只活在本页会话里。
- **记录页地址带应用前缀**：记录页地址已从 `/tables/:tableId` 改为 `/apps/:appId/tables/:tableId`（外壳要从地址里知道当前应用）；旧链接会 404，暂不做重定向。
- **组件底座是 Radix + 十一件生成物**：只生成 `button`、`dialog`、`dropdown-menu`、`popover`、`select`、`tooltip`、`checkbox`、`label`、`sonner`、`tabs`、`badge`，没有 `input`、`table`、`command` 等；缺的件要重新生成或自己包一层，做不到就另议。体积与升级代价见 `docs/adr/0009`。
- **生成物整目录豁免且不手改**：`apps/web/src/components/ui/**` 不参与视觉 token、格式与 lint 三条门禁（只限这一个目录），手改会在下次重新生成时丢掉。
- **暗色只走 class 策略**：由 `.dark` 类触发，不跟随系统偏好，也没有切换开关；本次只做到「暗色下仍可用」，对比度靠人工确认。
- **TanStack Table 还没有接线**：网格目前只用 TanStack Virtual，表格模型层（排序、分组、筛选）待视图里程碑接线；依赖先保留，未像图标库那样移除。
- 协同客户端已含帧、会话、Yjs 文档装配与入站限速，但还没有 WebSocket 适配层（连接、心跳、重连）与 UI；按 ADR-0007 属第二里程碑。
- 协同按单实例部署设计，与后端保持一致；水平扩展不在当前范围。
- 权限判断以服务端为准：前端按钮的可用状态只是交互提示，不能当作安全边界。

## 文档导航

| 层级 | 文档 | 读者 |
|---|---|---|
| L1 入口 | `README.md` | 首次到访者、评估者 |
| L1 约定 | `AGENTS.md` | 代理与贡献者 |
| L2 工程约定 | `docs/agents/frontend-conventions.md` | 贡献者 |
| L2 流程 | `docs/agents/issue-tracker.md` · `docs/agents/triage-labels.md` | 代理、维护者 |
| L2 领域 | `docs/agents/domain.md` · `GLOSSARY.md` | 所有人 |
| L2 决策 | `docs/adr/`（0001–0010） | 维护者、审计者 |
| L2 后端对齐 | `docs/backend-gaps.md` | 前端与后端维护者 |
| L3 踩坑 | `docs/pitfalls.md` | 贡献者 |

`docs/pitfalls.md` 已记下工具链、网格与组件底座三批踩坑，新踩到的坑继续往里加；`GLOSSARY.md` 与 `docs/adr/` 已随第一批决策建立。

## License

当前仓库尚未附带 `LICENSE` 文件，即未选择开源许可证（在补充许可证前按「保留所有权利」处理）。若计划开源，请在发布前添加 `LICENSE` 并同步本节的说明。
