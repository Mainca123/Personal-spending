#!/bin/sh
set -e

echo "[backend] Running database migrations..."
node dist/db/migrate.js

echo "[backend] Running database seed..."
node dist/db/seed.js

echo "[backend] Starting Fastify server..."
exec node dist/server.js
