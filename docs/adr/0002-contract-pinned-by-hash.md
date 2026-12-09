# 契约：spec 不入库，只钉 SHA，CI 只读校验

ONP-backend 的 `openapi.yaml` 是前端类型的唯一来源，但它不进入本仓库。仓库只提交生成产物
（`packages/api-types/src/generated.ts`）与 `contract.lock`：锁里记录源仓库、后端 commit、spec 的 sha256、
生成器名与版本、产物 sha256。CI 只重算产物哈希并与锁比对，**永不 fetch spec、永不访问网络**。

必须把这条方案的边界写明：CI 能证明「产物是由锁里那份 spec 生成的，且没有被手改」，
**不能**证明「这份 spec 等于后端今天的样子」。后者只由「同步契约」那次显式提交保证——它应当是独立 PR，
评审时能直接看见 `contract.lock` 的 diff。

## Considered Options

- spec 快照入库：可复现性最强，CI 能真重新生成，代价是同一份契约在两个仓库各存一份。
- 生成时从后端 raw URL 拉取：省掉同步动作，代价是构建依赖网络与后端默认分支，且「类型变了但没人看过 spec」成为常态。

## Consequences

契约漂移不会自动报警，只有人主动同步时才暴露。因此需要一个触发规则（例如后端里程碑发布时同步一次），
写进 `docs/agents/frontend-conventions.md` 的契约条目。
