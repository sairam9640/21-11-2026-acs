# Stage 1: Build frontend
FROM node:22-alpine AS builder

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=768"

COPY package*.json tsconfig.json vite.config.ts tailwind.config.js theme.cjs postcss.config.js index.html ./
RUN npm ci --no-audit --no-fund && npm cache clean --force

COPY i18n ./i18n
COPY public ./public
COPY src ./src
RUN npm run build

# Stage 2: Nginx production server
FROM nginx:alpine AS runner

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
