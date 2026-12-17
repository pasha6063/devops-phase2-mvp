# syntax=docker/dockerfile:1
#
# RentIQ backend: FastAPI + Uvicorn on Python 3.13 (Debian slim), non-root.
#
# Build from the REPOSITORY ROOT:
#   docker build -f docker/backend.Dockerfile -t rentiq-backend .
# Only the files allowed by docker/backend.Dockerfile.dockerignore are sent.

ARG PYTHON_VERSION=3.13

# ---------------------------------------------------------------- build stage
FROM python:${PYTHON_VERSION}-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

# Dependencies first, so this layer is cached until requirements.txt changes.
# All pinned packages ship as prebuilt manylinux wheels (verified for 3.13),
# so no compilers are needed; --only-binary makes that a hard guarantee.
COPY src/backend/requirements.txt /tmp/requirements.txt
RUN pip install --only-binary=:all: -r /tmp/requirements.txt

# ---------------------------------------------------------------- runtime stage
FROM python:${PYTHON_VERSION}-slim AS runtime

LABEL org.opencontainers.image.title="rentiq-backend" \
      org.opencontainers.image.description="RentIQ - AI-Based Rental and Hosting System (API)" \
      org.opencontainers.image.source="https://github.com/pasha6063/devops-phase2-mvp"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:${PATH}"

# Dedicated unprivileged user (fixed UID/GID, no login shell).
RUN groupadd --system --gid 10001 rentiq \
 && useradd --system --uid 10001 --gid rentiq --home-dir /app --no-create-home \
            --shell /usr/sbin/nologin rentiq

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv

# Application code and the trained ML model are owned by root and read-only
# for the app user. The training script and dataset are NOT included.
COPY src/backend/app ./app
COPY src/backend/migrations ./migrations
COPY src/backend/ml_models/filter_ranker.pkl ./ml_models/filter_ranker.pkl

# The only writable path: uploaded images (mounted as a volume at runtime).
RUN mkdir -p /app/static/uploads \
 && chown -R rentiq:rentiq /app/static

USER 10001:10001

EXPOSE 8000

# Readiness: the API answers AND can reach the database (see app/main.py).
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"]

# One worker: the ML model is loaded into memory per process.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
