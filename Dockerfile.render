# ==============================================================================
# All-in-One Dockerfile cho Render (1 Web Service duy nhất: Frontend + Backend)
# - Không lỗi CORS, Cookie HttpOnly SameSite=Lax hoạt động mượt trên iOS Safari
# - Chỉ 1 lần cold-start, nhẹ RAM (~80-100MB, chạy thoải mái trên Render Free 512MB)
# ==============================================================================

# ---- Stage 1: Build Frontend ----
FROM node:22-slim AS fe-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_APP_NAME="Quản Lý Chi Tiêu"
ARG VITE_DEFAULT_TIMEZONE=Asia/Ho_Chi_Minh
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_APP_NAME=$VITE_APP_NAME
ENV VITE_DEFAULT_TIMEZONE=$VITE_DEFAULT_TIMEZONE

RUN npm run build

# ---- Stage 2: Build Backend ----
FROM node:22-slim AS be-builder
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# ---- Stage 3: Backend Production Deps ----
FROM node:22-slim AS be-deps
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# ---- Stage 4: Combined Runtime (Node 22 + Nginx) ----
FROM node:22-slim AS runner
WORKDIR /app/backend

RUN apt-get update \
  && apt-get install -y --no-install-recommends nginx gettext-base \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /etc/nginx/templates /usr/share/nginx/html

ENV NODE_ENV=production

COPY --from=be-deps /app/backend/node_modules /app/backend/node_modules
COPY --from=be-builder /app/backend/package.json /app/backend/package.json
COPY --from=be-builder /app/backend/dist /app/backend/dist
COPY --from=be-builder /app/backend/src/db/migrations /app/backend/src/db/migrations
COPY --from=fe-builder /app/frontend/dist /usr/share/nginx/html

COPY deploy/render/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/render/entrypoint.sh /app/render-entrypoint.sh

RUN sed -i 's/\r$//' /app/render-entrypoint.sh && chmod +x /app/render-entrypoint.sh

EXPOSE 10000

ENTRYPOINT ["/app/render-entrypoint.sh"]
