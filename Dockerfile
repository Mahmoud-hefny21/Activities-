# MIU Activities: one Node container that serves the pages and the API.
# The React pages are already built and committed (build/, public/assets/react/), so the image
# only installs the runtime dependencies. Build: docker build --build-arg APP_VERSION=<commit> .
FROM node:22-alpine

WORKDIR /app

# Extra CAs the RUNNING app must trust (e.g. the MIU internal CA for the SQL Server certificate,
# or a network proxy that inspects the cluster's HTTPS). PEM files in docker/certs/*.crt; npm and
# the app (SQL, Google, OneSignal, Cloudinary, SMTP) then trust them. With no file, nothing changes.
COPY docker/certs/ /tmp/certs/
RUN cat /tmp/certs/*.crt > /usr/local/share/extra-ca.pem 2>/dev/null || true; rm -rf /tmp/certs
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/extra-ca.pem

COPY package.json package-lock.json ./
# Build machines whose antivirus re-signs HTTPS (Kaspersky on the DevOps agent and on our PCs) need
# that CA for npm. The pipeline exports it to docker/build-certs/; it is mounted for this step only,
# so it is neither stored in the image nor trusted by the running app.
RUN --mount=type=bind,source=docker/build-certs,target=/tmp/build-certs     cat /tmp/build-certs/*.crt > /tmp/build-ca.pem 2>/dev/null;     NODE_EXTRA_CA_CERTS=/tmp/build-ca.pem npm ci --omit=dev --no-audit --no-fund  && npm cache clean --force && rm -f /tmp/build-ca.pem

COPY . .

# APP_VERSION tells installed apps a new version is live, and names the service worker cache.
ARG APP_VERSION=dev
RUN rm -rf /app/docker/build-certs \
 && VERCEL_GIT_COMMIT_SHA="$APP_VERSION" node scripts/stamp-sw.cjs \
 && mkdir -p /app/state && chown node:node /app/state

ENV NODE_ENV=production \
    PORT=8080 \
    APP_VERSION=$APP_VERSION \
    LOCAL_DATA_DIRECTORY=/app/state

USER node
EXPOSE 8080
# Updates an older database first, when this login may (the pipeline has normally done it). The site opens in any case.
CMD ["sh", "-c", "node 'changed database script/deploy-database.cjs' --start; exec node server.js"]
