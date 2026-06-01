FROM node:20-alpine AS deps

WORKDIR /app

COPY package*.json ./
RUN npm ci

FROM deps AS build

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3456 \
    HOST=0.0.0.0 \
    PUBLIC_BASE_URL=http://localhost:3456 \
    AUTH_DIR=/app/auth \
    DATA_DIR=/app/data \
    CLIENT_SESSION_TTL_HOURS=12

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY public ./public

RUN mkdir -p /app/auth /app/data && chown -R node:node /app

USER node

EXPOSE 3456

CMD ["node", "dist/server.js"]
