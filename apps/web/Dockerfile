# syntax=docker/dockerfile:1
# Builds the web app and serves it with nginx, which also proxies the API.

FROM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --ignore-scripts --workspace @followtide/web
COPY packages/shared/src packages/shared/src
COPY apps/web apps/web
RUN npm run build --workspace @followtide/web

# Runs as the unprivileged nginx user and listens on 8080.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
