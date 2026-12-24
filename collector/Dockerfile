FROM ghcr.io/astral-sh/uv:0.12.5@sha256:e85be844203885286c60ffad8a858d48afb6c5a5c237ca0e67f12e74b8f174b1 AS uv

FROM python:3.13-slim-trixie@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f AS python

FROM python AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_PYTHON_DOWNLOADS=never UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
# Wheels only: nothing compiles on the Pi (ADR 0006).
RUN uv sync --locked --no-dev --no-install-project --no-build
COPY src src
RUN uv sync --locked --no-dev --no-editable

FROM python
# It renders the logos that are SVGs.
RUN apt-get update && apt-get install -y --no-install-recommends resvg && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/.venv /app/.venv
ARG COMMIT
# HOME holds the SDK's metadata cache, which can go with the container.
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 HOME=/tmp COMMIT=$COMMIT
# host/README.md gives this user the data folders.
USER 10001:10001
CMD ["run-collector", "--data", "/data", "--spool", "/spool", "--record", "/record/requests", \
    "--r2", "/run/secrets/r2", "--taostats-key", "/run/secrets/taostats_key"]
