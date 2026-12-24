# Built from the repo root: it holds the web app.
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS web
WORKDIR /repo/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY collector/src/collector/pass.schema.json /repo/collector/src/collector/
COPY web ./
RUN npm run build

FROM tailscale/tailscale:v1.104.7@sha256:72c1e19e0aedca96b8533bbb0b4368564410ff20b17e53b804eb6c1f04a31be4
# `ops` reads the store with sqlite3 and the JSON with jq.
RUN apk add --no-cache jq nginx sqlite su-exec
COPY edge/ops-shell edge/record-log edge/request edge/start /usr/local/bin/
RUN adduser -D -u 10002 -s /usr/local/bin/ops-shell ops
COPY edge/nginx.conf /etc/nginx/nginx.conf
COPY --from=web /repo/web/dist /srv/www
# By default Tailscale drops repeated log lines, and any line that holds "[v1] " or "[v2] ". Both
# would let a command stay out of the record.
ENV TS_DEBUG_LOG_RATE=all TS_LOG_VERBOSITY=2
# The record cannot show what these two carry.
ENV TS_SSH_DISABLE_SFTP=true TS_SSH_DISABLE_FORWARDING=true
# The socket's folder is root only, so `ops` cannot open it.
ENV TS_USERSPACE=true TS_AUTH_ONCE=true TS_HOSTNAME=subnt-dev TS_EXTRA_ARGS=--ssh \
    TS_STATE_DIR=/var/lib/tailscale TS_SOCKET=/run/tailscale/tailscaled.sock
HEALTHCHECK --interval=10s --timeout=5s CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:8080/index.html"]
CMD ["start"]
