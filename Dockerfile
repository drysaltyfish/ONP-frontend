# 多阶段：Node 构建静态产物 -> nginx 运行（ADR-0005）。
FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
# prepare 会跑 scripts/setup-hooks.mjs；它没有 .git 时安静退出，但文件必须先就位。
COPY scripts/setup-hooks.mjs scripts/
COPY apps/web/package.json apps/web/
COPY packages/api-types/package.json packages/api-types/
COPY packages/collab-client/package.json packages/collab-client/
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json .oxfmtrc.json .oxlintrc.json ./
COPY scripts/ scripts/
COPY apps/web/ apps/web/
COPY packages/ packages/
RUN pnpm --filter @onp/web build

FROM nginx:alpine AS runtime
COPY --from=build /repo/apps/web/dist/ /usr/share/nginx/html/
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 80
