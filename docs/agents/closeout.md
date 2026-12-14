# 波次收口清单

收口票（`chore(closeout)`）按这份清单走。每一项要么改，要么在收口票的「落地记录」里写「无变化」；不要只凭记忆。

## 1. 代码与门禁

- `pnpm gate` 全绿；失败时先看摘要，完整输出在 `.scratch/gate/`。`pnpm contract:coverage` 的覆盖率与账本一致。
- 收口时跑 `pnpm deadcode`；`knip.json` 白名单有新增时写理由。
- 两轴评审：先 `pnpm review:prepare <base>` 生成冻结的 diff 与提交清单，再分别派标准轴与规格轴代理（见「评审」一节）。
- 在收口票里记下可复算的数字：测试数、覆盖率、构建产物体积与 gzip、已知人工项。

## 2. 文档

- `README.md`：当前状态句、核心能力表、已知限制、文档导航、`docs/adr/` 的范围。
- `AGENTS.md`：阶段句、关键文件、导航指针（新增目录或命令时同批更新）。
- `docs/agents/frontend-conventions.md`：第 13 条（网格与 Yjs）与被本次改动影响的主条；第 14 条只留真正未决的事。
- `docs/adr/`：新决策或重写旧 ADR，并在 ADR 末尾补「落地结果」段；README 的 ADR 范围随编号更新。
- `docs/backend-gaps.md`：协议或后端已经回答的条目改状态并写结论，不要继续挂「待确认」——过期的缺口会被评审当成事实。
- 验收文档：本波的人工步骤、期望结果与「待人工」列；性能观察项单独列，不混进功能验收。
- `docs/pitfalls.md`：本轮真实踩到的坑；只写结论与指针。
- `GLOSSARY.md`：出现新的领域术语时补一条。

## 3. 人工项

- 不能在仓库里验证的（双客户端、窄屏、中文 IME、真实剪贴板、性能分位、50 订阅者帧率）逐条写「待人工」，不要写成「已验证」。

## 4. 评审

- 提交后再评审：工作区必须干净，评审以 `HEAD` 为准。
- 标准轴：diff + 仓库约定 + 代码坏味道基线；规格轴：diff + spec + 票面。
- 两名代理的结论原样并列，不合并、不重排；修复项与「记录未修」都写进收口票。

## 5. 过程文档

- 按 `docs/agents/issue-tracker.md` 的生命周期，实现结束后清空 `.scratch/<feature>/`；只保留已经沉淀到 README、ADR、约定与术语表的内容。
## 6. 历史

- 里程碑收尾时把 `git log --graph --oneline` 的并行轨道压到 ≤3 列。
- 步骤：备份 `pre-flatten/<date>` tag 与 `history/pre-flatten-<date>` 分支 → 镜像 clone 演练 → 在 clone 里跑 `ONP-backend/scripts/flatten-history.sh` → 校验 tree 一致、非 merge 提交身份集合无差异、列数 ≤3 → 回写 `main` → 把里程碑与评审批次分支移到新 tip → 写 `docs/retro/<date>-*.md`。
- 不 squash、不改非 merge 提交的 message / author / date；被消除的同步 merge 与重建的 merge 逐条写进 retro。
- 压平会改变全部 hash：引用旧 hash 的文档、评审材料与 CI 记录要按备份 ref 同步。
