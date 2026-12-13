> 后续：本文「协同放到第二里程碑」的前提已被 [ADR-0011](0011-milestone-phasing-and-view-model.md) 取代——第二里程碑先做可用与多视图，协同排第三波；W3 的落地范围、降级路径与重开条件见 [ADR-0012](0012-collaboration-wave-and-degradation.md)。本文其余内容仍是第一里程碑的决策记录。

# 协同分期：第一里程碑只做 REST 与乐观锁

第一里程碑不接协同 WebSocket：写入走 REST，携带记录 `version`，冲突返回 409；长文本按普通文本提交。
`/v1/collab`（op / resume / text_state / 快照）与 `packages/collab-client` 放到第二里程碑。

理由：行与字段的可写性还没有下发（`docs/backend-gaps.md` G1），此时接协同会让只读格与「403 回滚」的问题成倍放大；
而协同协议已经固定，晚一步实现不会返工——它是一个可独立验证的包，不阻塞首屏。

## Consequences

第一里程碑的编辑体验是「提交后重取」，没有实时同步、没有他人光标；
第二里程碑接入时，渲染层不应改动：协同只改变「本地状态如何被确认」，不改变单元格组件的接口。
