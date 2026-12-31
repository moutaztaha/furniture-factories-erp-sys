#!/bin/sh
set -e

cd /app/backend

echo "[entrypoint] Applying Prisma database migrations..."
npx prisma migrate deploy

if [ "${AUTO_SEED:-true}" = "true" ]; then
  echo "[entrypoint] Running idempotent seed script..."
  npx ts-node prisma/seed.ts || echo "[entrypoint] Seed notice (continuing startup)"
fi

echo "[entrypoint] Starting Furniture Factories ERP System backend..."
exec node dist/backend/src/main.js
