# syntax=docker/dockerfile:1
FROM node:26-alpine AS build
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json /app/tsconfig.json
COPY libs /app/libs
COPY apps/web ./
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist/web/browser /srv
COPY --from=build /app/apps/web/dist/web/3rdpartylicenses.txt /srv/3rdpartylicenses.txt
