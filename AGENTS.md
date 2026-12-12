# ONP-frontend

ONP-backend 的对应前端：React + TypeScript 的维枢表格界面；网格内核自研（DOM 虚拟化），Yjs 只用于长文本单元格。
第二里程碑 W1「可用」已交付：建应用 / 建表 / 加字段 / 录数据 / 粘贴 / 筛选排序 / 列配置都能在界面上走完；多视图与协同排后续两波。阶段与已知限制以 README 为准，取舍见 `docs/adr/0011`。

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

12 条工程约定与强制机制（守门脚本、钩子、CI）。详见 `docs/agents/frontend-conventions.md`。

## 写代码前的三个检查

- **有工单吗？** 没有就建 `.scratch/<feature>/issues/NN-*.md`。
- **改的是展示层还是数据层？** 数据访问只在 `hooks/` 与 `lib/api.ts`。
- **需要新依赖吗？** 先看约定第 11 条与 README 的已知限制，再问用户。

## 环境事实

- 原生命令成败看 `$LASTEXITCODE`；PowerShell 会把 git/pnpm 写进 stderr 的进度记成 error record，`NativeCommandError` 不代表失败。
- 提交钩子由 `pnpm install` 的 `prepare` 设置 `core.hooksPath=.githooks`；它只检查暂存文件，全量门禁是 `pnpm gate`。
- 依赖自带的 agent skills 一律不批准（`pnpm-workspace.yaml` 的 `permissions`）；技能放 `~/.dsh/skills`。

## 去哪找

- 命令与本地开发：README 的「快速开始」；脚本真源是根 `package.json`。
- 决策：`docs/adr/`；术语：`GLOSSARY.md`；踩坑：`docs/pitfalls.md`。
- 当前阶段与已知限制：README。
