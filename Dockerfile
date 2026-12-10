# Stage 1: Build the React frontend configured for same-origin Directus 11 serving
FROM node:22-alpine AS frontend-builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ENV VITE_USE_MOCK=false
ENV VITE_DIRECTUS_URL=
RUN npm run build

# Stage 2: Official Directus 11 image + built frontend + SB schema/seed automation
FROM directus/directus:11

USER root

COPY --chown=node:node --from=frontend-builder /app/dist /directus/frontend
COPY --chown=node:node directus/extensions/sb-frontend /directus/extensions/sb-frontend
COPY --chown=node:node directus/client.mjs directus/schema.mjs directus/seed-production.mjs directus/seed-dev.mjs directus/apply-indexes.mjs directus/indexes.sqlite.sql directus/indexes.postgres.sql directus/docker-entrypoint.mjs /directus/sb-setup/

RUN mkdir -p /directus/database /directus/uploads && chown -R node:node /directus/database /directus/uploads

EXPOSE 8055
ENTRYPOINT ["node", "/directus/sb-setup/docker-entrypoint.mjs"]
