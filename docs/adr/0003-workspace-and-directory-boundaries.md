# pnpm workspace 三包与「混合」目录边界

仓库是 pnpm workspace，含三个包：`apps/web`（应用）、`packages/api-types`（生成的类型与契约锁）、
`packages/collab-client`（协同帧编解码与 provider，带协议契约测试）。
`apps/web/src` 采用混合目录：`app`（路由与外壳）、`features/<domain>/`（页面与域内私有件）、
`components`（跨域展示）、`hooks`（跨域数据与连接）、`lib`（纯函数与传输层）、`styles`（视觉 token 唯一来源）。
判定规则：只有被两个以上 feature 使用的代码才允许上升到 `components`/`hooks`/`lib`；
feature 之间不得互相 import，共享逻辑必须走共享层或独立包。

## Consequences

「上升」有成本（先证明第二个消费者），这是刻意的：它挡住「什么都放 shared」的惯性；
同时意味着早期会出现少量看起来重复的代码，评审时不应把它们提前合并。
