# buzines-web for Coolify: Angular build served by nginx, which also proxies
# /api/ and /socket.io/ to the backend service on the same domain.
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci || npm install
COPY . .
# environment.production.ts uses the relative /api/v1, so no API_URL patching.
RUN npx ng build --configuration production

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist/frontend/browser /usr/share/nginx/html
EXPOSE 80
