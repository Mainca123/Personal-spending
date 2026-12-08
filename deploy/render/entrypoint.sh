#!/bin/bash
set -e

RENDER_PORT="${PORT:-10000}"
export PORT="$RENDER_PORT"

# Tự động bổ sung RENDER_EXTERNAL_URL vào FRONTEND_URL để tránh lỗi 403 Origin/CORS trên Render
if [ -n "$RENDER_EXTERNAL_URL" ]; then
  if [ -z "$FRONTEND_URL" ]; then
    export FRONTEND_URL="$RENDER_EXTERNAL_URL"
  else
    case ",$FRONTEND_URL," in
      *",$RENDER_EXTERNAL_URL,"*) ;;
      *) export FRONTEND_URL="$FRONTEND_URL,$RENDER_EXTERNAL_URL" ;;
    esac
  fi
fi

echo "[render] Configuring Nginx on port $RENDER_PORT..."
envsubst '${PORT}' < /etc/nginx/templates/default.conf.template > /etc/nginx/sites-enabled/default
rm -f /etc/nginx/sites-enabled/default.bak

echo "[render] Running database migrations..."
PORT=3000 HOST=127.0.0.1 node /app/backend/dist/db/migrate.js

echo "[render] Running database seed..."
PORT=3000 HOST=127.0.0.1 node /app/backend/dist/db/seed.js

echo "[render] Starting Fastify backend on 127.0.0.1:3000..."
PORT=3000 HOST=127.0.0.1 node /app/backend/dist/server.js &
BACKEND_PID=$!

# Đợi backend sẵn sàng trước khi mở Nginx
i=0
while [ $i -lt 30 ]; do
  if node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"; then
    break
  fi
  i=$((i + 1))
  sleep 1
done

echo "[render] Starting Nginx on 0.0.0.0:$RENDER_PORT..."
nginx -g "daemon off;" &
NGINX_PID=$!

# Nếu 1 trong 2 tiến trình thoát thì dừng container để Render tự restart
wait -n $BACKEND_PID $NGINX_PID
exit $?
