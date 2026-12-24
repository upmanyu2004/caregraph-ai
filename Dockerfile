FROM node:24-alpine AS build
WORKDIR /srv
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
COPY packages/ai/package.json ./packages/ai/
COPY packages/auth/package.json ./packages/auth/
COPY packages/config/package.json ./packages/config/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/fhir/package.json ./packages/fhir/
COPY packages/ui/package.json ./packages/ui/
COPY packages/workflows/package.json ./packages/workflows/
RUN npm ci --no-fund --no-audit
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit
FROM node:24-alpine
WORKDIR /srv
ENV NODE_ENV=production
COPY --from=build --chown=node:node /srv/node_modules ./node_modules
COPY --from=build --chown=node:node /srv/package.json ./
COPY --from=build --chown=node:node /srv/apps/api ./apps/api
COPY --from=build --chown=node:node /srv/apps/worker ./apps/worker
COPY --from=build --chown=node:node /srv/apps/web/dist ./apps/web/dist
COPY --from=build --chown=node:node /srv/packages ./packages
COPY --from=build --chown=node:node /srv/infrastructure ./infrastructure
USER node
EXPOSE 4430
CMD ["node","apps/api/main.ts"]
