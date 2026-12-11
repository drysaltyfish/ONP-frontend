# 2026-12-11 架构深化收尾与历史线性化

本次收尾对应「架构候选落成工单」这一批：8 张工单（grid-kernel 2 / data-seam 2 / collab-bridge 1 / contract-identity 2 / doc-gates 1）全部合入，并按 `ONP-backend` 的 `docs/agents/git-history.md` 做历史线性化。

## 线性化结果

- 做法：`git rebase main` 重放非 merge 提交。不 squash、不改提交消息、不改作者与日期。
- 备份：tag `pre-flatten/2026-12-11` 与分支 `history/pre-flatten`（tip `dcc6d84`）。
- 提交数 63 → 55，减少 8，等于被消除的 merge 数。
- tree 一致：重写前后 `HEAD^{tree}` 与备份逐字节相同。
- 非 merge 提交的 `作者|作者日期|标题` 多重集无差异（`Compare-Object` 计数为 0）。
- `git log --graph` 并行轨道 1 列。
- `pnpm gate` 在重写后重跑通过；测试 175 个（web 78 / collab 52 / scripts 45）。

## 被消除的 merge

| hash | 作者 | 日期 | 标题 |
|---|---|---|---|
| `f6ebbe6` | drysaltyfish | 2026-12-11 | Merge branch 'arch/deepening' into doc-01 |
| `097b33c` | drysaltyfish | 2026-12-11 | Merge branch 'arch/deepening' into collab-01 |
| `81bc1a8` | drysaltyfish | 2026-12-11 | Merge branch 'arch/deepening' into data-02 |
| `bfa99fe` | drysaltyfish | 2026-12-11 | merge: grid-02 编辑会话与只读判定 |
| `2d67f74` | drysaltyfish | 2026-12-11 | merge: grid-01 网格模块与视图模型接缝 |
| `37535bf` | drysaltyfish | 2026-12-11 | Merge branch 'arch/deepening' into grid-01 |
| `c3afcea` | drysaltyfish | 2026-12-11 | merge: contract-02 覆盖账本与对账文件 |
| `a5de4ef` | drysaltyfish | 2026-12-11 | Merge branch 'arch/deepening' into data-01 |

## 被重新锚定的提交

- `apps/web/src/features/records/RecordsView.tsx` 与 `apps/web/tests/components/records-view.test.tsx`：原本由带冲突解决的同步 merge `81bc1a8` 适配到新网格 API（`CellViewField` / `onCellCommit`）。线性化后这段适配折进 `feat(records): 记录分页与只读网格` 的 patch —— 内容不变，patch hunk 变了。
- `apps/web/src/app/router.tsx`：grid-01 的「PoC 仅开发态挂载」与 data-02 新增的 `/apps/:appId/tables`、`/tables/:tableId` 在同一文件冲突；重放时按线性化前的最终内容合并。

## 校验命令与输出

```text
git rev-parse --verify 'HEAD^{tree}'                 # 与 pre-flatten/2026-12-11^{tree} 相同
git rev-list --count HEAD                            # 55（备份 63）
git rev-list --count --merges main..pre-flatten/2026-12-11   # 8
Compare-Object (git log --no-merges ... --format='%an|%ad|%s') # 0
git log --graph --oneline | 最大管道数                 # columns=1
pnpm gate                                            # 通过
```

## 分支归位

- `main` 与 `arch/deepening` 都指向线性化后的 tip；备份 ref 保留，未推送（推送属团队决定）。
- 实现者的 worktree 与分支已全部清理，只留 `main` 与备份引用。

## 遗留

- 账本仍是合成键：`168` 个操作里已实现 `9` 个；`operationId` 缺失记在 `docs/backend-gaps.md` G11，后端答复后替换。
- 窄屏与打印布局（ADR-0008）未实现；真实后端链路与浏览器时序未人工验证。
