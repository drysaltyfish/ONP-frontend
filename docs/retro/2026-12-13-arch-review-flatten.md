# 2026-12-13 W3 评审收口后的历史压平

本次收口把「第二里程碑 W3 协同」及其后的架构评审（候选 1–9）合入 `main`，并按 `ONP-backend/docs/agents/git-history.md` 把 `git log --graph` 的并行轨道压到 ≤3 列。

## 结果

- 做法：镜像 clone 演练后，用 `ONP-backend/scripts/flatten-history.sh` 重放非 merge 提交、重建 first-parent merge。
- 备份：tag `pre-flatten/2026-12-13` 与分支 `history/pre-flatten-2026-12-13`（原 tip `11d7d84`）。
- 压平 tip 的提交数 264 → 230；merge 39 → 5；被消除的 34 个是同步型 / 集成型 merge（清单见下）。本 retro 在这之后单独一条提交（231）。
- tree 一致：压平 tip `88bd709` 与备份 `pre-flatten/2026-12-13` 的 tree 都是 `a2305a135fe8f5dd86a515d980c5da34150d4d11`。
- 非 merge 提交 225 个，`作者|邮箱|作者日期|标题` 多重集差异为 0；message、author、date 未改。
- `git log --graph --oneline` 最大并行轨道 5 → 2（上限 3）。
- `pnpm gate` 在压平后重跑通过（web 818 用例、collab-client 46 用例）。

## 重建的 merge（旧 → 新）

| 旧 hash | 新 hash | 标题 |
|---|---|---|
| `11d7d84` | `88bd709` | merge: W3 评审后的架构收口（候选 1–9） |
| `094faff` | `c9a60b9` | merge: 第二里程碑 W3 协同（票 18–24） |
| `6f0528c` | `871144f` | merge: 第二里程碑 W2 多视图（票 12–17 + 评审修复） |
| `1ce5886` | `ead18e9` | merge: 第二里程碑 W1 可用（票 01–11 + 评审修复） |
| `5638f74` | `a23d3ce` | merge: 界面落地、真机反馈修正与可写性接线 |

## 被消除的 merge

这些提交的 merge 结果已由重建后的 first-parent merge 用记录 tree 钉住，非 merge 提交全部保留；旧 hash 仍可从备份 ref 取得。

| 旧 hash | 标题 |
|---|---|
| `daedddb` | merge: W2 两轴评审修复 |
| `16efde8` | merge: 多视图收口（票 17） |
| `0eee63d` | Merge branch 'feat/m2-w2' into m2-17-w2-closeout |
| `50649b5` | merge: 分组与聚合（票 16） |
| `3073979` | merge: 甘特视图（票 15） |
| `ae620bc` | merge: 日历视图（票 14） |
| `6829900` | merge: 同步 feat/m2-w2（看板分组候选纳入多选） |
| `0d22960` | merge: 看板分组候选纳入多选（票 13 收尾） |
| `5c45168` | Merge branch 'feat/m2-w2' into m2-13-kanban |
| `aa7dae6` | merge: 看板视图（票 13） |
| `632c9df` | merge: 视图类型注册表与创建配置（票 12） |
| `54352ca` | merge: 代码评审修复（两轴） |
| `b8aad67` | merge: 可用收口（票 11） |
| `8b6c6a0` | merge: 批量粘贴与批量写入（票 05） |
| `2c16464` | merge: 列显隐、列宽写回与游标重置（票 08） |
| `31cb2ea` | Merge branch 'feat/m2-w1' into m2-08-column-config |
| `96aeba5` | merge: 字段与选项的创建维护（票 10） |
| `8f088b0` | Merge branch 'feat/m2-w1' into m2-10-table-authoring-fields |
| `cedde6c` | merge: 记录新建与删除（票 04） |
| `d78a15e` | Merge branch 'feat/m2-w1' into m2-04-record-create-delete |
| `f04d176` | Merge branch 'feat/m2-w1' into m2-10-table-authoring-fields |
| `4f3d055` | merge: 筛选算子矩阵归位注册表（票 07 收尾） |
| `9b6c65d` | Merge branch 'feat/m2-w1' into m2-07-filter-sort |
| `a975c60` | merge: 筛选与排序（票 07） |
| `34409dd` | Merge branch 'feat/m2-w1' into m2-07-filter-sort |
| `b35f893` | merge: 常见字段编辑与 422 逐字段错误（票 03） |
| `c2751ef` | Merge branch 'feat/m2-w1' into m2-03-field-editing |
| `6dd2ed6` | merge: 应用与表的创建（票 09） |
| `f6212c7` | Merge branch 'feat/m2-w1' into m2-09-table-authoring |
| `5795871` | merge: 视图模型与视图切换（票 06） |
| `d54bcea` | merge: 集成分支（票 02 只读渲染）合入视图模型 |
| `e3fa891` | merge: 22 类字段只读渲染与单选取值修复（票 02） |
| `5316cbb` | merge: 字段注册表与值模型（票 01） |
| `c71581e` | merge: 网格密度与列宽（票 07、08） |

## 校验命令与输出

```text
git rev-parse '88bd709^{tree}' 'pre-flatten/2026-12-13^{tree}' # 同一个 tree
Compare-Object (git log --no-merges .. pre-flatten/2026-12-13) # 0
git rev-list --count HEAD                                    # 230（备份 264）
git rev-list --count --merges HEAD                           # 5（备份 39）
git log --graph --oneline | 最大管道数                        # columns=2
pnpm gate                                                    # 通过
```

## 分支归位

- `main` 已指向压平后的 tip；`review/m2-w3-arch` 与 `feat/m2-w3` 一并移到新 tip。
- 更早的 topic 分支与 `history/pre-flatten` 仍指向压平前的历史；备份 tag/branch 保留，未推送。
- 所有 hash 已改变：引用旧 hash 的文档、评审材料与 CI 记录需要按备份 ref 对齐。
