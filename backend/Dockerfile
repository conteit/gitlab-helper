# Build stage: compile TypeScript and install all dependencies (including native addons)
FROM node:22-alpine AS build

# Install native build tools required by better-sqlite3 (node-gyp)
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm ci

# Copy source and compile TypeScript
COPY . .
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
RUN npm run build

# Runtime stage: minimal image with only production dependencies
FROM node:22-alpine AS runtime

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# Install native build tools so better-sqlite3 native addon is rebuilt
# for the runtime architecture (avoids copying build-stage binaries)
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Create non-root user for security
RUN addgroup -S app && adduser -S app -G app

# Install production dependencies only (rebuilds native addon for this stage)
COPY package*.json ./
RUN npm ci --omit=dev

# Copy compiled application from build stage
COPY --from=build /app/dist ./dist

# Copy SQL migration files needed at runtime
# (TypeScript compiled to dist, but SQL files must be copied separately)
RUN mkdir -p ./dist/db/migrations
COPY --from=build /app/src/db/migrations ./dist/db/migrations

# Create data directory for SQLite database (overridden by volume in compose)
RUN mkdir -p /app/data && chown -R app:app /app

USER app

EXPOSE 3000

CMD ["node", "dist/index.js"]
