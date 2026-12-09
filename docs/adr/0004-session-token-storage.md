# 会话令牌：access 只驻内存，refresh 放 sessionStorage

后端只支持 `Authorization: Bearer`（没有 cookie），access 15 分钟、refresh 7 天且单次轮换、重放即吊销整族。
前端把 access 放内存、refresh 放 `sessionStorage`：刷新页面仍在，关标签页即失效；跨标签页不共享，
每个标签页各自刷新——在轮换语义下这是必须的，不能让两个标签页共用一个 refresh。
不选 `localStorage`（续航最久，但一次 XSS 就能带走 7 天会话），也不选「都放内存」（刷新即掉登录，对表格产品不可接受）。
配套硬约束：严格 CSP（`script-src 'self'`，表格引擎需要的 worker 另开 `worker-src 'self' blob:`）、
不引入第三方脚本；refresh 轮换失败即整页登出，不做静默重试。

## Considered Options

- BFF（Node 侧持 refresh，浏览器只拿 httpOnly cookie）：最安全，但要在单容器里再加一个进程并处理 CSRF。
- 全部放 `localStorage`：实现最省事，等于把会话交给任何一个 XSS。

## Consequences

如果安全评审要求提升，升级路径是加 BFF 层——这是一次可逆升级，不需要重写前端。
