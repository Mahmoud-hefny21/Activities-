# MIU Activities: one Node container that serves the pages and the API.
# The React pages are already built and committed (build/, public/assets/react/), so the image
# only installs the runtime dependencies. Build: docker build --build-arg APP_VERSION=<commit> .
FROM node:22-alpine

WORKDIR /app

# Networks that inspect HTTPS (like the office network) sign traffic with their own CA.
# Put that CA as a PEM file in docker/certs/*.crt; npm (build) and the app (runtime: Azure SQL,
# Google, OneSignal, Cloudinary, SMTP) then trust it. With no file there, nothing changes.
COPY docker/certs/ /tmp/certs/
RUN cat /tmp/certs/*.crt > /usr/local/share/extra-ca.pem 2>/dev/null || true; rm -rf /tmp/certs
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/extra-ca.pem

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .

# APP_VERSION tells installed apps a new version is live, and names the service worker cache.
ARG APP_VERSION=dev
RUN VERCEL_GIT_COMMIT_SHA="$APP_VERSION" node scripts/stamp-sw.cjs \
 && mkdir -p /app/state && chown node:node /app/state

ENV NODE_ENV=production \
    PORT=8080 \
    APP_VERSION=$APP_VERSION \
    LOCAL_DATA_DIRECTORY=/app/state

USER node
EXPOSE 8080
CMD ["node", "server.js"]
