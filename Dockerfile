# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# Docker Compose uses this stage: hot reload + persistent local data.
FROM dependencies AS development
ENV NODE_ENV=development
COPY --chown=node:node . .
RUN mkdir -p /var/lib/silsilah /app/.next && chown -R node:node /app /var/lib/silsilah
USER node
EXPOSE 3000
CMD ["sh", "scripts/dev-entrypoint.sh"]

FROM dependencies AS builder
COPY . .
RUN npm run build

# Optional production image: docker build --target production -t silsilah .
FROM node:22-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
RUN mkdir -p /app/.data && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node", "server.js"]
