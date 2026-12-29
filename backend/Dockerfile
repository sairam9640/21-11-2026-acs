FROM node:22-alpine AS builder

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=768"

COPY package*.json tsconfig.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force

COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app

# Install real network diagnostic utilities (iputils ping, traceroute, bind-tools dig/nslookup)
# and the fonts for Telugu and Hindi names on invoices
RUN apk add --no-cache iputils traceroute bind-tools fontconfig font-noto-telugu font-noto-devanagari && \
    chmod u+s /bin/ping /usr/bin/traceroute 2>/dev/null || true

# Create runtime directories and npm cache with node ownership BEFORE installing node_modules
# (avoids recursive chown copy-up across ~15k files on Docker overlay2)
RUN mkdir -p /app/uploads/firmware /app/uploads/mobile /app/data /home/node/.npm && \
    chown -R node:node /app /home/node/.npm

USER node

COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --chown=node:node --from=builder /app/dist ./dist

EXPOSE 4000 7547
ENV NODE_ENV=production
ENV NODE_OPTIONS="--dns-result-order=ipv4first"

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--dns-result-order=ipv4first", "dist/index.js"]
