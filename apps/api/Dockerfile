# syntax=docker/dockerfile:1
# The API, the worker and the migrate-and-seed job share this image. Node runs the TypeScript
# sources directly (type stripping), so there is no compile step.

FROM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev --ignore-scripts --workspace @followtide/api && npm cache clean --force
COPY packages/shared/src packages/shared/src
COPY apps/api/src apps/api/src
COPY apps/api/drizzle apps/api/drizzle

FROM node:26.15.1-alpine
ENV NODE_ENV=production
# Files stay owned by root, so the app cannot modify its own code.
COPY --from=build /app /app
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "src/server.ts"]
