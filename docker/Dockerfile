# syntax=docker/dockerfile:1
# Static image of mailcowui-ng (research R29): a non-root, read-only nginx serving the build under
# /ng/. Build from the repository root: docker build -f docker/Dockerfile .

FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
ARG BUILDARCH
RUN --mount=type=cache,id=ui-npm-${BUILDARCH},target=/root/.npm npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig*.json ./
COPY src/ src/
COPY public/ public/
COPY docker/nginx/security-headers.conf docker/nginx/security-headers.conf
ARG VITE_MODERN_UI_VERSION
RUN npm run build

# Export the same dist used by browser tests and both native container builds in CI.
FROM scratch AS build-output
COPY --from=build /app/dist/ /

FROM nginxinc/nginx-unprivileged:1.30-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime
USER root
# Apply available Alpine security fixes even when the upstream image tag has not been rebuilt.
# Explicit floors also invalidate an older cached upgrade layer when security fixes land.
ARG LIBEXPAT_MIN_VERSION=2.11.0-r0
ARG LIBXSLT_MIN_VERSION=1.1.43-r4
ARG LIBXML2_MIN_VERSION=2.13.9-r5
ARG NGINX_MIN_VERSION=1.30.7-r0
# Alpine's arm64 repository still serves busybox 1.37.0-r32 (see security/trivy-ignore.yaml);
# amd64 gets 1.37.0-r35 from the upgrade below. Raise this to r35 once arm64 has it.
ARG BUSYBOX_MIN_VERSION=1.37.0-r32
ARG OPENSSL_MIN_VERSION=3.5.10-r0
# The upstream image pins these optional modules to its nginx patch version.
# The static UI uses none of them. Keep its unprivileged nginx configuration.
RUN apk del nginx-module-geoip nginx-module-image-filter nginx-module-njs nginx-module-xslt \
    && apk upgrade --no-cache \
    && apk add --no-cache "libexpat>=${LIBEXPAT_MIN_VERSION}" "libxslt>=${LIBXSLT_MIN_VERSION}" \
        "libxml2>=${LIBXML2_MIN_VERSION}" "nginx>=${NGINX_MIN_VERSION}" \
        "busybox>=${BUSYBOX_MIN_VERSION}" "libcrypto3>=${OPENSSL_MIN_VERSION}" "libssl3>=${OPENSSL_MIN_VERSION}" \
    && nginx -v 2>&1 | grep -q 'nginx/1\.30\.'
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/security-headers.conf
EXPOSE 8080

# CI downloads dist from the build job; neither platform recompiles the frontend.
FROM runtime AS prebuilt
# A read-only build mount keeps source maps out of every shipping image layer.
RUN --mount=type=bind,source=dist,target=/tmp/dist \
    mkdir -p /usr/share/nginx/html/ng \
    && cp -a /tmp/dist/. /usr/share/nginx/html/ng/ \
    && chmod -R u=rwX,go=rX /usr/share/nginx/html/ng \
    && find /usr/share/nginx/html/ng -name '*.map' -delete
USER 101

# Default target retains the standalone build-from-source interface.
FROM runtime AS production
RUN --mount=type=bind,from=build,source=/app/dist,target=/tmp/dist \
    mkdir -p /usr/share/nginx/html/ng \
    && cp -a /tmp/dist/. /usr/share/nginx/html/ng/ \
    && chmod -R u=rwX,go=rX /usr/share/nginx/html/ng \
    && find /usr/share/nginx/html/ng -name '*.map' -delete
USER 101
