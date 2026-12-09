# 网协维枢前端（ONP-frontend）

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面，网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格；最终以 `docker compose` 交付。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Yjs](https://img.shields.io/badge/Yjs-CRDT-1F2937)](https://yjs.dev)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

**当前状态：只有约定文档，没有业务代码。** 脚手架、守门脚本与功能实现按后续计划推进；在此之前本仓库不能安装、不能构建、也不能启动。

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

本表是**计划**，不是已交付能力；每一项都要等对应里程碑的验收证据。

| 能力域 | 计划内容 |
|---|---|
| 表格编辑 | 自研网格：字段渲染、单元格编辑、筛选排序、分组展示 |
| 实时协同 | Yjs 文档 + 服务端协同通道，多人光标与在线状态 |
| 数据访问 | 唯一数据源入口（hooks）+ 传输层，统一鉴权刷新与错误映射 |
| 契约 | 由后端 OpenAPI 生成的请求/响应类型，生成物不入手改 |
| 界面 | 视图切换、字段展示、加载/错误/空态三态，窄屏与打印可用 |
| 交付 | `docker compose` 单机形态：静态资源 + 反向代理（含协同 WebSocket 升级） |

## 快速开始

现在还没有可运行的东西。脚手架落地后，本节会替换成可直接复制的命令（形如 `pnpm install` → `pnpm dev` → `pnpm build` → `docker compose up -d`），并要求每条命令都有可验证输出。

在此之前，请先读：

- `AGENTS.md`：本仓库的协作规则与约定摘要；
- `docs/agents/frontend-conventions.md`：12 条前端工程约定；
- `docs/agents/issue-tracker.md`：工单与 spec 的存放方式。

## 配置

暂无配置文件。脚手架落地后新增 `.env.example`，逐项说明变量与默认值；服务端地址、协同端点与静态资源路径都通过环境变量注入，不写死在构建产物里。

<details>
<summary>技术栈与目录结构（拟定）</summary>

| 层 | 技术 |
|---|---|
| 界面 | React + TypeScript |
| 表格 | 自研网格（TanStack Table + TanStack Virtual） |
| 协同 | Yjs（CRDT 文档 + 连接管理） |
| 构建 | Vite + pnpm |
| 质量 | oxlint + oxfmt + `tsc --noEmit` + Vitest |
| 交付 | Docker Compose（静态资源 + 反向代理） |

```text
src/
  app/           应用外壳与路由
  components/    纯展示组件（props 进、事件出）
  hooks/         唯一的数据源入口：请求、状态、连接生命周期
  lib/           纯函数与传输层（api 封装、格式化、编码）
  styles/        视觉 token 与正文排版的唯一来源
docs/
  agents/        工程约定（代理与贡献者的入口）
```

目录是拟定结构，随脚手架落地确认；确认后本段与 `docs/agents/frontend-conventions.md` 的路径必须一致。

</details>

## 已知限制与现在不做什么

- **没有代码**：没有脚手架、没有 CI、没有依赖清单。任何「跑起来看看」的期望都还不成立。
- **没有许可证**：见文末 License。
- 暂不做：移动端原生外壳、离线优先（无 IndexedDB 持久化）、i18n 框架、SSR、服务端渲染、端到端自动化测试。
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
| L2 决策 | `docs/adr/`（0001–0005） | 维护者、审计者 |
| L2 后端对齐 | `docs/backend-gaps.md` | 前端与后端维护者 |
| L3 踩坑 | `docs/pitfalls.md`（第一次踩到时创建） | 贡献者 |

`docs/pitfalls.md` 在第一次真正踩到时创建（见 `docs/agents/domain.md` 的「懒创建」规则）；`GLOSSARY.md` 与 `docs/adr/` 已随第一批决策建立。

## License

当前仓库尚未附带 `LICENSE` 文件，即未选择开源许可证（在补充许可证前按「保留所有权利」处理）。若计划开源，请在发布前添加 `LICENSE` 并同步本节的说明。
