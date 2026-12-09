# Stage 1: Build Vue 3 + Tailwind static frontend
FROM node:26-bookworm-slim AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Install production Node dependencies for Express server
FROM node:26-bookworm-slim AS server-deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev

# Stage 3: Final runtime (Python 3.12 + Node 26 binary)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    JOBS_DIR=/tmp/jobs \
    ENGINE_PYTHON=python3 \
    MAX_UPLOAD_MB=5 \
    SOLVER_TIME_LIMIT_SEC=60 \
    JOB_TTL_HOURS=24

WORKDIR /app

# The copied Node binary needs libatomic, which python:slim does not ship.
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=web /usr/local/bin/node /usr/local/bin/node

COPY engine/requirements.txt /app/engine/requirements.txt
RUN pip install --no-cache-dir -r /app/engine/requirements.txt

COPY engine /app/engine
COPY server /app/server
COPY --from=server-deps /app/server/node_modules /app/server/node_modules
COPY --from=web /app/web/dist /app/web/dist
COPY data /app/data

RUN useradd --create-home --uid 1000 appuser \
    && mkdir -p /tmp/jobs \
    && chown -R appuser:appuser /app /tmp/jobs

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
