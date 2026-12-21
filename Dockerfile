FROM node:24-alpine

WORKDIR /app

# Install dependencies first for better layer caching
COPY package*.json ./
RUN npm ci

# Copy application source and official dataset
COPY tsconfig*.json vite.config.ts ./
COPY src ./src
COPY twiggy_genie_v1 ./twiggy_genie_v1
COPY scripts ./scripts
COPY evals ./evals

# Build frontend (Vite -> dist/web) and server (tsc -> dist/server)
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
ENV DATABASE_PATH=/app/data/twiggy.db
ENV ENABLE_ORDER_SIMULATOR=true

RUN mkdir -p /app/data

EXPOSE 3001

CMD ["node", "dist/server/index.js"]
