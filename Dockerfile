# ParimiPractice in Docker (Section 11): the same Worker + D1 code, run locally by wrangler (workerd + local SQLite).
# docker compose up --build   →  http://localhost:8787  (health: /api/health)
FROM node:22-bookworm-slim
WORKDIR /app
ENV CI=1 WRANGLER_SEND_METRICS=false
COPY package.json package-lock.json ./
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
    && npm ci --no-audit --no-fund && npm i -g wrangler@4 --no-audit --no-fund
COPY . .
RUN npm run build
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=20 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD wrangler dev --config wrangler.docker.toml --local --ip 0.0.0.0 --port 8787 --persist-to /data \
    --var JWT_SECRET:${JWT_SECRET:-docker-local-training-secret} --var PARIMIPRACTICE_TOTP_SECRET:${PARIMIPRACTICE_TOTP_SECRET:-PARIMIPRACTICETOTPDEMO22}
