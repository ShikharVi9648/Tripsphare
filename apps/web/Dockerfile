FROM node:20-alpine
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile
COPY apps/web apps/web
RUN pnpm --filter @tripsphere/web build
WORKDIR /workspace/apps/web
ENV NODE_ENV=production WEB_PORT=3000
EXPOSE 3000
CMD ["pnpm", "exec", "next", "start", "-p", "3000"]
