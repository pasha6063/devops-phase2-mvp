# devops-phase2-mvp

DevOps Phase 2 MVP Implementation using Docker, Kubernetes, GitHub Actions and Observability.

**Project:** RentIQ – AI-Based Rental and Hosting System

University DevOps Course – Project Phase 2 (MVP Implementation & CI/CD Pipeline).

[![CI/CD](https://github.com/pasha6063/devops-phase2-mvp/actions/workflows/cicd.yml/badge.svg)](https://github.com/pasha6063/devops-phase2-mvp/actions/workflows/cicd.yml)

RentIQ lets hosts list rental properties and guests search, book and review them. Search results are ranked by a trained scikit-learn model (TF-IDF + gradient boosting) bundled with the backend.

---

## Contents
1. [Architecture](#1-architecture)
2. [Technology stack](#2-technology-stack)
3. [Repository structure](#3-repository-structure)
4. [Run locally with Docker Compose](#4-run-locally-with-docker-compose)
5. [Deploy to Kubernetes](#5-deploy-to-kubernetes)
6. [CI/CD pipeline](#6-cicd-pipeline)
7. [Live CI/CD verification (demo protocol)](#7-live-cicd-verification-demo-protocol)
8. [Observability: Prometheus, Grafana, Loki](#8-observability-prometheus-grafana-loki)
9. [API documentation](#9-api-documentation)
10. [Security](#10-security)
11. [Team & contributions](#11-team--contributions)

---

## 1. Architecture

```mermaid
flowchart LR
    dev["Developer<br/>feature branch + PR"] -->|merge to main| gh["GitHub repo<br/>(protected main)"]
    gh -->|push event| ci

    subgraph ci["GitHub Actions - cicd.yml"]
        direction LR
        lint[Lint<br/>ruff, ESLint] --> test[Test<br/>pytest, npm build]
        test --> build[Build<br/>Docker images] --> scan[Scan<br/>Trivy] --> kind[K8s smoke test<br/>Kind] --> push[Push]
    end

    push -->|latest + sha tags| ghcr[("GHCR<br/>ghcr.io/pasha6063/rentiq-*")]
    push --> deploy["Deploy job<br/>self-hosted runner"]
    deploy -->|kubectl apply -k<br/>rolling update| k8s

    subgraph k8s["Kubernetes cluster - namespace rentiq"]
        direction TB
        fe["frontend x2<br/>NGINX + React<br/>NodePort 30080"] -->|/api/, /static/uploads/| be["backend x2<br/>FastAPI + ML model<br/>/metrics"]
        be --> db[("MySQL 8.4<br/>StatefulSet + PVC")]
        be --> up[("uploads PVC")]
    end

    ghcr -->|image pull| k8s
    user(("User /<br/>evaluator")) -->|HTTP| fe

    subgraph mon["namespace monitoring"]
        prom[Prometheus<br/>+ alert rules] --> graf[Grafana<br/>dashboard]
        loki[Loki] --> graf
        promtail[Promtail] --> loki
    end
    be -.->|scrape /metrics| prom
    k8s -.->|pod & node metrics| prom
    k8s -.->|container logs| promtail
```

- The browser only talks to the **frontend** (NGINX). NGINX serves the React app and forwards `/api/` and `/static/uploads/` to the **backend** Service, so the app uses a single origin (no CORS) and the backend and database are never exposed directly.
- Deployments use **rolling updates** (`maxUnavailable: 0`) with readiness probes, so new versions go live **without downtime**.

## 2. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19 (Create React App), Tailwind CSS, served by the official `nginx:1.30-alpine` image (non-root) |
| Backend | Python 3.13, FastAPI, SQLAlchemy, JWT auth (python-jose, bcrypt) |
| ML | scikit-learn 1.9.1 search ranker (`src/backend/ml_models/filter_ranker.pkl`) |
| Database | MySQL 8.4 LTS |
| Containers | Docker multi-stage builds, non-root, Docker Compose |
| Orchestration | Kubernetes (Docker Desktop / Minikube / Kind / K3s), Kustomize |
| CI/CD | GitHub Actions, GitHub Container Registry, Trivy |
| Observability | Prometheus, Grafana, Loki, Promtail (Helm charts) |

## 3. Repository structure

```
devops-phase2-mvp/
├── src/
│   ├── frontend/          React app (src/config/version.js = App Version)
│   └── backend/           FastAPI app, ML model, tests, migrations
├── docker/                Dockerfiles, NGINX config, docker-compose.yml, .env.example
├── k8s/                   Kubernetes manifests (kubectl apply -k k8s/)
├── .github/workflows/     cicd.yml (pipeline), monitoring-check.yml
├── monitoring/            Helm values, alert rules, Grafana dashboard, install scripts
├── README.md
└── .gitignore
```

## 4. Run locally with Docker Compose

Requirements: Docker Desktop (Linux containers).

```powershell
Copy-Item docker/.env.example docker/.env      # Linux/macOS: cp docker/.env.example docker/.env
notepad docker/.env                            # replace every placeholder with strong values
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml ps # db, backend, frontend -> healthy
```

Open **http://localhost:8080**. Data (MySQL) and uploaded photos are kept in Docker volumes across restarts (`docker compose down` keeps them; `down -v` deletes them).

Create the first administrator (admins cannot sign up publicly):

```powershell
docker compose -f docker/docker-compose.yml exec backend python -m app.cli create-admin --email admin@example.com --name "Admin"
```

## 5. Deploy to Kubernetes

Tested target: **Docker Desktop's built-in Kubernetes** (Settings → Kubernetes → Enable). Any single-node cluster (Minikube, Kind, K3s) works too.

```powershell
kubectl create namespace rentiq
kubectl -n rentiq create secret generic rentiq-secrets `
  --from-literal=MYSQL_ROOT_PASSWORD='<strong-random>' `
  --from-literal=MYSQL_PASSWORD='<strong-random>' `
  --from-literal=SECRET_KEY='<long-random>'
kubectl apply -k k8s/
kubectl -n rentiq get pods          # mysql-0, backend x2, frontend x2 -> Running / Ready
```

Open **http://localhost:30080** (NodePort). Create an admin:

```powershell
kubectl -n rentiq exec -it deploy/backend -- python -m app.cli create-admin --email admin@example.com --name "Admin"
```

| Manifest | Contents |
|---|---|
| `namespace.yaml` | `rentiq` namespace |
| `configmap.yaml` | non-secret settings (DB host/name/user, JWT algorithm, CORS) |
| `secret.example.yaml` | keys of the `rentiq-secrets` Secret (example only; real values come from GitHub Secrets) |
| `mysql.yaml` | MySQL StatefulSet + 2 Gi PVC, ClusterIP Service `db`, readiness/liveness probes |
| `backend.yaml` | Deployment (2 replicas, probes on `/health` and `/health/live`, non-root, read-only root FS), ClusterIP Service, uploads PVC |
| `frontend.yaml` | Deployment (2 replicas, probes on `/healthz`), **NodePort 30080** Service |
| `ingress.example.yaml` | optional Ingress for clusters with an NGINX Ingress controller |
| `kustomization.yaml` | ties it together; images `ghcr.io/pasha6063/rentiq-backend` / `-frontend` |

**Public URL for evaluators:** expose the NodePort with a free Cloudflare quick tunnel on the machine running the cluster:

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:30080     # prints https://<random>.trycloudflare.com
```

## 6. CI/CD pipeline

`.github/workflows/cicd.yml` runs on every pull request to `main` and on every push / merged PR to `main`:

| Stage | Job | What it does |
|---|---|---|
| Lint | `Lint` | `ruff` (backend), ESLint `react-app` rules (frontend) |
| Test | `Test` | 160+ backend unit tests (`pytest`), frontend production build |
| Build | `Build, scan & push images` | multi-stage Docker builds of backend and frontend (cached) |
| Scan | ″ | **Trivy** vulnerability scan; fails on fixable CRITICAL vulnerabilities |
| K8s test | ″ | creates a Kind cluster, deploys `k8s/` with the new images, smoke-tests the live app |
| Push | ″ | (main only) pushes to **GHCR** with tags `latest` and `sha-<short SHA>` |
| Deploy | `Deploy to Kubernetes` | (main only) rolling update of the live cluster to the new `sha-` images |

### Continuous deployment setup (one time)

The deploy job runs on a **self-hosted GitHub Actions runner** on the machine that hosts the cluster, so no cluster credentials ever leave that machine.

1. **Repository secrets** (Settings → Secrets and variables → Actions → *Secrets*):
   `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `JWT_SECRET_KEY` – strong random values. The deploy job turns them into the `rentiq-secrets` Kubernetes Secret. Set them **before the first deploy** (MySQL only reads its passwords when the database is first created).
2. **Runner** (Settings → Actions → Runners → *New self-hosted runner* → Windows): follow GitHub's download/config commands, and when `config.cmd` asks for labels, enter `rentiq`. Then start it with `run.cmd` (or install it as a service). The machine needs `kubectl` pointing at the cluster.
3. **Repository variables** (… → *Variables*): `DEPLOY_ENABLED` = `true`, and optionally `APP_URL` = your public URL.
4. **GHCR images public** (one time, after the first pipeline run on main): GitHub profile → *Packages* → `rentiq-backend` / `rentiq-frontend` → *Package settings* → *Change visibility* → **Public**, so the cluster can pull them without credentials.

Until `DEPLOY_ENABLED` is `true` the deploy job is skipped and the rest of the pipeline still runs.

## 7. Live CI/CD verification (demo protocol)

The site footer shows **`App Version: v1.0.0`**. It comes from one line in
[`src/frontend/src/config/version.js`](src/frontend/src/config/version.js).

1. Open the live URL; note `App Version: v1.0.0` in the footer.
2. On GitHub, edit `src/frontend/src/config/version.js` → `export const APP_VERSION = "v1.0.1 - Live Change Verified";` and commit (via a PR into `main`).
3. Watch **Actions → CI/CD**: Lint → Test → Build/Scan/Push → Deploy.
4. When *Deploy to Kubernetes* finishes, refresh the live URL: the footer shows the new version. Pods were replaced by a rolling update – no cluster restart and no downtime.

## 8. Observability: Prometheus, Grafana, Loki

The backend exposes Prometheus metrics at **`GET /metrics`** (`http_requests_total{method,path,status}`, `http_request_duration_seconds` histogram, `http_requests_in_progress`).

Install the stack (requires [Helm](https://helm.sh): `winget install Helm.Helm`):

```powershell
powershell -ExecutionPolicy Bypass -File monitoring\install.ps1     # Linux/macOS: bash monitoring/install.sh
```

| Component | Access | Purpose |
|---|---|---|
| Prometheus | http://localhost:30090 | scrapes the backend (`ServiceMonitor`), pods (cAdvisor) and nodes (node-exporter) |
| Grafana | http://localhost:30300 (user `admin`, password printed by the script) | dashboard **"RentIQ - Application Overview"** |
| Loki + Promtail | Grafana → Explore → Loki | central logs of all pods (stdout/stderr) |

Dashboard panels (`monitoring/grafana-dashboard.json`): (a) HTTP request rate and P95/P99 latency, (b) 5xx error rate and responses by status, (c) pod and node CPU & memory, (d) live Loki log stream with a search box.

Alert rules (`monitoring/alert-rules.yaml`): **`RentIQHighErrorRate`** – 5xx responses above **5% for 2 minutes**; `RentIQBackendDown` – a backend pod not scraped for 1 minute.

`Actions → Monitoring check → Run workflow` verifies the whole stack end-to-end in a temporary Kind cluster.

## 9. API documentation

Interactive docs (Swagger UI) are served by the backend at `/docs`, e.g. `kubectl -n rentiq port-forward svc/backend 8000:8000` → http://localhost:8000/docs.
"Auth" = `Authorization: Bearer <token>` from `/api/v1/auth/login`.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/register` | – | Sign up as `guest` or `host` (hosts need admin approval) |
| POST | `/api/v1/auth/login` | – | Returns a JWT access token |
| POST | `/api/v1/auth/change-password` | yes | Change password (signs out other sessions, returns a new token) |
| GET | `/api/v1/properties/` | – | Search/list properties (ML-ranked when a search text is given) |
| GET | `/api/v1/properties/{property_id}` | – | Property details |
| POST | `/api/v1/properties/` | host/admin | Create a property (multipart, JPG/PNG/WebP photos ≤ 5 MB) |
| PUT | `/api/v1/properties/{property_id}` | owner | Update a property |
| DELETE | `/api/v1/properties/{property_id}` | owner | Delete (409 if it has bookings or reviews; deactivate instead) |
| GET | `/api/v1/properties/my-properties` | yes | The current host's properties |
| GET | `/api/v1/properties/{property_id}/reviews` | – | Reviews of a property |
| POST | `/api/v1/properties/{property_id}/reviews` | yes | Add a review |
| DELETE | `/api/v1/properties/reviews/{review_id}` | yes | Delete a review |
| GET | `/api/v1/properties/host/reviews` | host | Reviews of the host's properties |
| POST | `/api/v1/bookings/` | optional | Create a booking (linked to the account only when logged in) |
| GET | `/api/v1/bookings/my` | yes | The current guest's bookings |
| GET | `/api/v1/bookings/host` | host/admin | Bookings for the host's properties |
| PATCH | `/api/v1/bookings/{booking_id}/status` | owning host/admin | Confirm / complete / cancel |
| POST | `/api/v1/bookings/{booking_id}/confirm` | owning host/admin | Confirm a booking |
| GET | `/api/v1/notifications/` | yes | The user's notifications |
| PATCH | `/api/v1/notifications/{notification_id}/read` | yes | Mark a notification as read |
| GET | `/api/v1/admin/pending-hosts` | admin | Hosts waiting for approval |
| PUT | `/api/v1/admin/approve-host/{user_id}` | admin | Approve a host |
| GET | `/health`, `/health/live` | – | Readiness (DB check) / liveness |
| GET | `/metrics` | – | Prometheus metrics (cluster-internal) |

## 10. Security

- **No secrets in the repository.** Local: `docker/.env` (git-ignored). Kubernetes: the `rentiq-secrets` Secret, created by the pipeline from **GitHub repository secrets**. Grafana's admin password is generated inside the cluster.
- `main` is protected: changes go through pull requests; force-push and deletion are blocked.
- Containers run as non-root with read-only root filesystems and no Linux capabilities.
- Pipeline: third-party actions pinned to commit SHAs; Trivy image scanning; minimal `GITHUB_TOKEN` permissions.
- Application: bcrypt passwords, JWT token versions (password change revokes old sessions), role and ownership checks, content-checked image uploads, no internal error details in responses.
- Existing (pre-Phase 2) databases need `src/backend/migrations/001_add_token_version.sql`; new databases are created automatically.

## 11. Team & contributions

| Member | GitHub | Role | Contributions |
|---|---|---|---|
| Ghazanfar Pasha | [@pasha6063](https://github.com/pasha6063) | Team lead, repository owner | RentIQ application (frontend, backend, ML search ranker); Phase 2 security fixes; Docker images and Compose; Kubernetes manifests; GitHub Actions CI/CD pipeline; monitoring setup |
| Ahmed Tariq | [@Ahmad-Tariq-1](https://github.com/Ahmad-Tariq-1) | Quality assurance & reviews | Pull request reviews and approvals; testing of authentication, property and booking flows; Kubernetes deployment testing on the local cluster; README and API documentation review |
| Hafiz Muhammad Hamza Hashmi | [@fax9](https://github.com/fax9) | Observability & demo | Grafana dashboard and Loki log verification; alert rule testing (5xx error rate); live CI/CD verification and demo video; architecture diagram |

Hamza Hashmi
Ahmad Tariq
