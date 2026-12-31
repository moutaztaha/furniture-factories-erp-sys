FROM node:20-bookworm-slim AS builder

ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm ci

COPY shared ./shared
COPY frontend ./frontend

RUN npm run build --workspace=shared \
    && npm run build --workspace=frontend

FROM nginx:1.27-alpine

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/frontend/dist /usr/share/nginx/html

EXPOSE 80
