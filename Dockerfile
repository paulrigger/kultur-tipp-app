# Kultur API + PWA. No npm dependencies, so no install step.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY src ./src
COPY public ./public
USER node
EXPOSE 8093
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8093/api/health || exit 1
CMD ["node", "src/server.mjs"]
