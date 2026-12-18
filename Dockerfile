# syntax=docker/dockerfile:1

# ============================================================================
# Этап 1: Сборка клиентского SPA-приложения на Node.js 20
# ============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Переменные времени сборки Vite (передаются через build args)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_APP_URL

ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY} \
    VITE_APP_URL=${VITE_APP_URL}

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps --no-audit --no-fund; else npm install --legacy-peer-deps --no-audit --no-fund; fi

COPY . .
RUN npm run build

# ============================================================================
# Этап 2: Продакшен-раздача статики через Nginx 1.27
# ============================================================================
FROM nginx:1.27-alpine AS runner

RUN rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
