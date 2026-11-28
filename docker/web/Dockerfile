# Builds the Angular app and serves it with nginx, which also proxies
# /api to the Django API and /auth to Keycloak (one origin for the browser).
FROM node:26-bookworm AS ui-build
WORKDIR /app/ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build-prod

FROM nginx:1.30-alpine
# The official image runs envsubst on /etc/nginx/templates/*.template at start-up.
COPY docker/web/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=ui-build /app/ui/dist/rollerderbypro-ui/ /usr/share/nginx/html/
