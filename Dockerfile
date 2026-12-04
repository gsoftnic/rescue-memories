# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- deps: install all dependencies (prisma CLI and tsx are needed at runtime) ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build ----
FROM deps AS build
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholder only so build-time module loading does not fail. Not kept in the image env.
RUN DATABASE_URL="mysql://build:build@localhost:3306/build" npx prisma generate \
  && DATABASE_URL="mysql://build:build@localhost:3306/build" npm run build

# ---- runtime ----
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/next.config.ts /app/tsconfig.json ./
RUN mkdir -p public && chown node:node public

USER node
EXPOSE 3000

# Apply migrations, optionally seed demo data, then start. Secrets come from the environment.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_DEMO_DATA\" = \"true\" ]; then npm run db:seed; fi && exec npm run start"]
