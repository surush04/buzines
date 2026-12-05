# buzines-api — used by Coolify (docker-compose.yml) and Render (render.yaml).
FROM node:22-alpine AS builder
WORKDIR /app
# Prisma's query engine needs OpenSSL on Alpine.
RUN apk add --no-cache openssl
COPY package*.json ./
RUN npm ci || npm install
COPY prisma ./prisma
RUN DATABASE_URL="postgresql://prisma:generate@localhost:5432/prisma?schema=public" npx prisma generate
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY prisma ./prisma
RUN DATABASE_URL="postgresql://prisma:generate@localhost:5432/prisma?schema=public" npx prisma generate
COPY --from=builder /app/dist ./dist
# start.sh runs `prisma migrate deploy`, then `node dist/src/main.js`.
COPY start.sh ./start.sh
RUN sed -i 's/\r$//' ./start.sh && chmod +x ./start.sh
EXPOSE 3000
CMD ["./start.sh"]
