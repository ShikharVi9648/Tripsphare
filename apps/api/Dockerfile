FROM node:20-alpine
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile
COPY apps/api apps/api
COPY infra/db/migrations infra/db/migrations
COPY infra/db/seed infra/db/seed
RUN pnpm --filter @tripsphere/api build
WORKDIR /workspace/apps/api
ENV NODE_ENV=production API_PORT=4000
EXPOSE 4000
CMD ["node", "dist/server.js"]
