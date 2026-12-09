# 部署：单 nginx 镜像反代，compose 只含前端

后端不托管静态资源、也没有 CORS，因此前端必须与后端同源。交付形态是一个多阶段构建的 nginx 镜像：
静态产物 + 反代 `/v1`（REST）、`/v1/collab`（WebSocket 升级）、`/healthz`、`/readyz`。
`docker-compose.yml` 只有 `web` 一个服务，后端地址由 `API_UPSTREAM` 注入；前后端用 external network 互通，
不在前端 compose 里跨仓库 build 后端。

## Considered Options

- `web` + `api` 双服务、跨仓库 `build: ../ONP-backend`：一套 compose 起全栈，代价是前端仓库的构建依赖另一个仓库的路径。
- 只发静态产物、路径路由交给外部网关：最轻，前提是外部网关存在，而现在没有。

## Consequences

TLS 终止与域名由外部网关负责；nginx 必须为协同路径关闭读超时（后端不设 `ReadTimeout`，反代也不能设）。
静态资源 `immutable` 长缓存 + `index.html` 不缓存，是前端侧唯一需要定义的缓存策略（后端无 ETag）。
