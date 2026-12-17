# syntax=docker/dockerfile:1
#
# RentIQ frontend: React (Create React App) built with Node, served by an
# unprivileged NGINX (non-root, port 8080), which also forwards /api/ and
# /static/uploads/ to the backend so the browser uses a single origin.
#
# Build from the REPOSITORY ROOT:
#   docker build -f docker/frontend.Dockerfile -t rentiq-frontend .
# Only the files allowed by docker/frontend.Dockerfile.dockerignore are sent.

ARG NODE_VERSION=22

# ---------------------------------------------------------------- build stage
FROM node:${NODE_VERSION}-alpine AS build

WORKDIR /app

# Dependencies first (cached until the lock file changes).
COPY src/frontend/package.json src/frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY src/frontend/public ./public
COPY src/frontend/src ./src
COPY src/frontend/tailwind.config.js src/frontend/postcss.config.js ./

# Backend root URL baked into the bundle at build time (CRA behaviour).
# Empty (default) = same origin: the app calls /api/v1/... on this server and
# NGINX forwards it to the backend. Set a full URL only for a separate API host.
ARG REACT_APP_API_BASE_URL=""
ENV REACT_APP_API_BASE_URL=${REACT_APP_API_BASE_URL} \
    GENERATE_SOURCEMAP=false

RUN npm run build

# ---------------------------------------------------------------- runtime stage
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

LABEL org.opencontainers.image.title="rentiq-frontend" \
      org.opencontainers.image.description="RentIQ - AI-Based Rental and Hosting System (web UI)" \
      org.opencontainers.image.source="https://github.com/pasha6063/devops-phase2-mvp"

COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/build /usr/share/nginx/html

# The base image already runs as the unprivileged "nginx" user (UID 101).
USER 101

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
