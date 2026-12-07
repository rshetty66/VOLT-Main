# VOLT Console: API + built React app in one image.
# Build from the repository root (the console reads plugins/volt at run time):
#   docker build -f apps/volt-console/Dockerfile -t volt-console .
FROM node:22-slim

# The agentic finance skill uses Python's standard-library decimal engine.
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY plugins/volt ./plugins/volt
COPY apps/volt-console ./apps/volt-console
# The design artefacts served at /design (apps/volt-console/server/designDocs.ts) resolve to <repo>/docs/design.
COPY docs/design ./docs/design

WORKDIR /app/apps/volt-console
RUN npm ci --ignore-scripts && npm run build && npm prune --omit=dev --ignore-scripts

# The finance views read this file and answer 503 without it. Fail the build here, where it is obvious,
# rather than deploying a service whose Finance tab is permanently empty.
RUN test -s server/knowledge/finance/finance.json

ENV NODE_ENV=production \
    PORT=8787 \
    VOLT_HOST=0.0.0.0

# Uploaded templates and source documents live here; mount a volume to keep them across restarts.
RUN mkdir -p data
VOLUME ["/app/apps/volt-console/data"]

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Runs as root so a mounted disk (Render, Fly) is writable. VOLT_ACCESS_TOKEN is required: the server refuses to
# listen on 0.0.0.0 without it.
CMD ["node_modules/.bin/tsx", "server/index.ts"]
