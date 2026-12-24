
# RentIQ – AI-Based Rental and Hosting System

> **University DevOps Course – Phase 2 (MVP Implementation & CI/CD Pipeline)**  
> A containerized rental and hosting platform deployed on Kubernetes with automated image delivery and an observability stack.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Architecture](#3-architecture)
4. [Prerequisites](#4-prerequisites)
5. [Repository Structure](#5-repository-structure)
6. [First-Time Setup](#6-first-time-setup)
7. [Starting After Laptop Shutdown](#7-starting-after-laptop-shutdown)
8. [Application URLs](#8-application-urls)
9. [Deployment Verification](#9-deployment-verification)
10. [Testing Metrics](#10-testing-metrics)
11. [Viewing Logs in Loki](#11-viewing-logs-in-loki)
12. [Stopping the Project](#12-stopping-the-project)
13. [Restarting Components](#13-restarting-components)
14. [CI/CD Pipeline](#14-cicd-pipeline)
15. [Troubleshooting](#15-troubleshooting)
16. [Estimated Time](#16-estimated-time)
17. [Security and Data Persistence](#17-security-and-data-persistence)

---

## 1. Project Overview

**RentIQ** is an AI-based rental and hosting system developed as a university DevOps project.

Phase 2 focuses on containerization, Kubernetes deployment, CI/CD automation, and application observability.

The application runs locally using Docker and Minikube. Prometheus collects application metrics, Grafana provides monitoring dashboards, and Grafana Alloy with Loki collects and displays application logs.

### Project Objectives

- Containerize the application using Docker.
- Deploy application services using Kubernetes.
- Manage configurations using ConfigMaps and Secrets.
- Persist MySQL data using PersistentVolumeClaims.
- Build and publish Docker images to GitHub Container Registry.
- Automate CI/CD workflows using GitHub Actions.
- Monitor application metrics using Prometheus.
- Visualize metrics using Grafana.
- Collect and analyze logs using Loki and Grafana Alloy.

## 2. Technology Stack

| Category | Technology |
|---|---|
| Backend | Python, FastAPI |
| Frontend | React |
| Web Server | Nginx |
| Database | MySQL 8.4 |
| Containerization | Docker |
| Orchestration | Kubernetes |
| Local Cluster | Minikube |
| Kubernetes Package Manager | Helm |
| Container Registry | GitHub Container Registry (GHCR) |
| CI/CD | GitHub Actions |
| Metrics Collection | Prometheus |
| Monitoring Dashboard | Grafana |
| Log Aggregation | Loki |
| Log Collection | Grafana Alloy |

## 3. Architecture

```text
                    Developer
                        |
                 GitHub Repository
                        |
                 GitHub Actions
                        |
                Build Docker Images
                        |
              GitHub Container Registry
                        |
                        v
               Minikube Kubernetes
                  namespace: rentiq
                        |
             +----------+----------+
             |          |          |
          Frontend   Backend     MySQL
           Nginx     FastAPI    Database
             |          |          |
             +----------+----------+
                        |
                  /metrics
                        |
                        v
                    Prometheus
                        |
                        v
                     Grafana
                        |
               RentIQ Monitoring
                    Dashboard


       Kubernetes Application Logs
                    |
                    v
                Grafana Alloy
                    |
                    v
                    Loki
                    |
                    v
              Grafana Explore
```

### Kubernetes Namespaces

| Namespace | Purpose |
|---|---|
| `rentiq` | Application workloads and database |
| `monitoring` | Prometheus, Grafana, Loki and Alloy |

### Important Kubernetes Resources

| Resource | Name |
|---|---|
| Backend Deployment | backend |
| Backend Service | backend |
| Frontend Service | frontend |
| MySQL Deployment | mysql |
| Backend Metrics | /metrics |
| Backend Health | /health |
| ServiceMonitor | rentiq-backend |
| Grafana Dashboard | RentIQ Backend Monitoring |

## 4. Prerequisites

Install these tools on Windows 11:

1. Docker Desktop
2. Minikube
3. kubectl
4. Helm
5. Git
6. PowerShell

Verify installations:

```powershell
docker --version
minikube version
kubectl version --client
helm version
git --version
```

**Important:** Docker Desktop must be running before starting Minikube.

## 5. Repository Structure

The following is a simplified representation of the project:

```text
devops-phase2-mvp/
│
├── backend/
│   ├── app/
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/
│   └── Dockerfile
│
├── monitoring/
│   ├── alloy-values.yaml
│   ├── loki-values.yaml
│   └── backend-servicemonitor.yaml
│
├── kubernetes/
│   └── Kubernetes manifests (if present)
│
├── docker-compose.yml
│
└── README.md
```

Actual folders may differ depending on the repository contents.

## 6. First-Time Setup

This section is for a fresh setup or a machine where the project has not yet been configured.

### 6.1 Clone the Repository

```powershell
git clone https://github.com/pasha6063/devops-phase2-mvp.git

cd devops-phase2-mvp
```

If you already cloned the repository, open PowerShell inside the existing project directory.

### 6.2 Start Docker Desktop

1. Open Docker Desktop.
2. Wait until the Docker engine is running.
3. Verify Docker:

```powershell
docker info
```

### 6.3 Start Minikube

```powershell
minikube start --driver=docker
```

Verify:

```powershell
minikube status

kubectl get nodes
```

The Minikube node should show `Ready`.

### 6.4 Check Namespaces

```powershell
kubectl get namespaces
```

Expected namespaces include:

- rentiq
- monitoring

**Note:** On a completely new Minikube cluster, starting Minikube does not automatically install the application or monitoring stack. You must deploy the Kubernetes manifests and Helm releases using the original project installation configuration.

### 6.5 Check Helm Releases

```powershell
helm list -A
```

The existing monitoring setup should include:

- `monitoring` in namespace `monitoring`
- `loki` in namespace `monitoring`

Do not reinstall existing releases unnecessarily.

## 7. Starting After Laptop Shutdown

This is the most important section for everyday use.

After a normal laptop shutdown, you do not need to rebuild Docker images or reinstall Kubernetes resources.

### Step 1: Start Docker Desktop

1. Turn on your laptop.
2. Open Docker Desktop.
3. Wait until the Docker engine is running.

Verify:

```powershell
docker info
```

### Step 2: Start Minikube

Open PowerShell:

```powershell
minikube start --driver=docker
```

Wait until Minikube starts successfully.

Verify:

```powershell
minikube status

kubectl get nodes
```

### Step 3: Check RentIQ Application Pods

```powershell
kubectl get pods -n rentiq
```

Wait until the backend, frontend and MySQL pods are ready.

Check services:

```powershell
kubectl get services -n rentiq
```

### Step 4: Check Monitoring Pods

```powershell
kubectl get pods -n monitoring
```

Wait for the monitoring components to become ready.

Check Helm releases:

```powershell
helm list -n monitoring
```

### Step 5: Start Frontend

Open a separate PowerShell terminal:

```powershell
kubectl port-forward service/frontend 8080:80 -n rentiq
```

Keep this terminal open.

Open your browser:

**http://localhost:8080**

### Step 6: Start Backend

Open another PowerShell terminal:

```powershell
kubectl port-forward service/backend 8001:8000 -n rentiq
```

Keep this terminal open.

Test backend health:

```powershell
Invoke-RestMethod -UseBasicParsing http://localhost:8001/health
```

Expected response:

```json
{
  "status": "ok",
  "database": "ok",
  "ml_model": "loaded"
}
```

Check metrics:

```powershell
(Invoke-WebRequest -UseBasicParsing http://localhost:8001/metrics).Content
```

You should see Prometheus metrics.

### Step 7: Start Grafana

Open another PowerShell terminal:

```powershell
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring
```

Keep this terminal open.

Open:

**http://localhost:3000**

Login:

- Username: `admin`
- Password: Your configured Grafana admin password.

To retrieve your existing Grafana password:

```powershell
$b64 = kubectl get secret monitoring-grafana -n monitoring -o jsonpath='{.data.admin-password}'

[Text.Encoding]::UTF8.GetString(
    [Convert]::FromBase64String($b64)
)
```

Keep this password private.

### Step 8: Start Prometheus (Optional)

Open another PowerShell terminal:

```powershell
kubectl port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 -n monitoring
```

Open:

**http://localhost:9090**

### Step 9: Verify Loki Logs

Open Grafana:

1. Navigate to Explore.
2. Select Loki.
3. Select Code mode.
4. Enter:

```logql
{namespace="rentiq"}
```

Click Run query.

Backend-only logs:

```logql
{namespace="rentiq", container="backend"}
```

The backend query depends on the container label being available.

## 8. Application URLs

| Component | URL |
|---|---|
| RentIQ Frontend | http://localhost:8080 |
| Backend Health | http://localhost:8001/health |
| Backend Metrics | http://localhost:8001/metrics |
| Grafana | http://localhost:3000 |
| Prometheus | http://localhost:9090 |

### Port-forward Commands

Run each command in a separate PowerShell terminal.

**Frontend:**

```powershell
kubectl port-forward service/frontend 8080:80 -n rentiq
```

**Backend:**

```powershell
kubectl port-forward service/backend 8001:8000 -n rentiq
```

**Grafana:**

```powershell
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring
```

**Prometheus:**

```powershell
kubectl port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 -n monitoring
```

Keep these terminals open while accessing the services.

## 9. Deployment Verification

Use these commands to verify that everything is running.

### Minikube Status

```powershell
minikube status
```

### Kubernetes Nodes

```powershell
kubectl get nodes
```

### Application Pods

```powershell
kubectl get pods -n rentiq
```

### Application Services

```powershell
kubectl get services -n rentiq
```

### Application Deployments

```powershell
kubectl get deployments -n rentiq
```

### Persistent Volume Claims

```powershell
kubectl get pvc -n rentiq
```

### Monitoring Pods

```powershell
kubectl get pods -n monitoring
```

### Monitoring Services

```powershell
kubectl get services -n monitoring
```

### Helm Releases

```powershell
helm list -n monitoring
```

### ServiceMonitor

```powershell
kubectl get servicemonitor -n monitoring

kubectl describe servicemonitor rentiq-backend -n monitoring
```

### Backend Health

```powershell
Invoke-RestMethod -UseBasicParsing http://localhost:8001/health
```

### Backend Metrics

```powershell
(Invoke-WebRequest -UseBasicParsing http://localhost:8001/metrics).Content
```

### Prometheus Target

Open Prometheus:

http://localhost:9090

Navigate to:

**Status → Targets**

Check that the backend target is healthy.

You can also run:

```promql
up{namespace="rentiq", job="backend"}
```

A value of `1` means Prometheus successfully scraped the backend.

A value of `0` means the scrape failed.

## 10. Testing Metrics

Make sure the backend port-forward is running.

Generate 20 health requests:

```powershell
1..20 | ForEach-Object {
    Invoke-RestMethod -UseBasicParsing http://localhost:8001/health
}
```

Wait approximately 30–60 seconds.

Open Grafana:

**Dashboards → RentIQ Backend Monitoring**

Set the dashboard time range to Last 15 minutes and refresh.

### Grafana Dashboard Panels

The dashboard contains four panels.

#### 1. Backend Availability

```promql
min(up{namespace="rentiq", job="backend"})
```

- `1` = Backend is UP.
- `0` = At least one backend target is DOWN.

#### 2. Backend Requests Per Second

```promql
sum(rate(http_requests_total{namespace="rentiq"}[5m]))
```

Displays the HTTP request rate.

#### 3. HTTP Request Status Codes

```promql
sum by (status) (
  rate(http_requests_total{namespace="rentiq"}[5m])
)
```

Displays request rates grouped by HTTP response status.

#### 4. Backend Request Latency (p95)

```promql
histogram_quantile(
  0.95,
  sum by (le) (
    rate(http_request_duration_seconds_bucket{namespace="rentiq"}[5m])
  )
)
```

Displays the 95th percentile HTTP response time.

## 11. Viewing Logs in Loki

Open Grafana:

**Explore → Loki**

### All RentIQ Application Logs

```logql
{namespace="rentiq"}
```

### Backend Logs

```logql
{namespace="rentiq", container="backend"}
```

### Search for Error Messages

```logql
{namespace="rentiq"} |= "error"
```

### Check Alloy Pods

```powershell
kubectl get pods -n monitoring
```

If logs are not appearing, check Alloy logs:

```powershell
kubectl get pods -n monitoring --show-labels
```

Then use the actual Alloy pod name:

```powershell
kubectl logs POD_NAME -n monitoring --tail=100
```

Replace `POD_NAME` with the actual pod name.

## 12. Stopping the Project

There are two ways to stop the project.

### Option A: Stop Only Port-Forward Connections

In each PowerShell terminal running a port-forward command, press:

```text
Ctrl + C
```

This closes the local connection but does not stop Kubernetes workloads.

### Option B: Stop the Complete Project

This is recommended before shutting down your laptop.

**Step 1:** Stop all port-forward terminals using `Ctrl + C`.

**Step 2:** Stop Minikube:

```powershell
minikube stop
```

**Step 3:** Wait until Minikube stops.

You can now close Docker Desktop or shut down Windows.

### Important: Do Not Delete Your Cluster

For normal shutdown, never use:

```powershell
minikube delete
```

Also avoid deleting namespaces or persistent volumes:

```powershell
kubectl delete namespace rentiq

kubectl delete namespace monitoring
```

These commands delete resources and may cause data loss.

Use `minikube stop` for normal shutdown.

## 13. Restarting Individual Components

If one component stops working, restart only that component.

### Restart Backend

```powershell
kubectl rollout restart deployment/backend -n rentiq

kubectl rollout status deployment/backend -n rentiq
```

### Restart Frontend

```powershell
kubectl rollout restart deployment/frontend -n rentiq

kubectl rollout status deployment/frontend -n rentiq
```

### Restart MySQL

Only if MySQL is unhealthy:

```powershell
kubectl rollout restart deployment/mysql -n rentiq

kubectl rollout status deployment/mysql -n rentiq
```

Check its logs before restarting.

### Backend Logs

```powershell
kubectl logs deployment/backend -n rentiq --tail=100
```

Follow logs:

```powershell
kubectl logs -f deployment/backend -n rentiq
```

Press `Ctrl + C` to stop following logs.

### MySQL Logs

```powershell
kubectl logs deployment/mysql -n rentiq --tail=100
```

### Grafana Logs

```powershell
kubectl logs deployment/monitoring-grafana -n monitoring --tail=100
```

## 14. CI/CD Pipeline

The project uses GitHub Actions for CI/CD and GitHub Container Registry (GHCR) for Docker image storage.

### Backend Docker Image

The metrics-enabled backend image deployed in Kubernetes is:

```text
ghcr.io/pasha6063/rentiq-backend:metrics-v1
```

### Check Deployed Backend Image

```powershell
kubectl get deployment backend -n rentiq -o=jsonpath='{.spec.template.spec.containers[0].image}'
```

### Check Deployment Rollout

```powershell
kubectl rollout status deployment/backend -n rentiq
```

### View GitHub Actions

1. Open the GitHub repository.
2. Navigate to the Actions tab.
3. Select the latest workflow run.
4. Review the build and publishing results.

Repository:

https://github.com/pasha6063/devops-phase2-mvp

### Deploy a New Backend Image

When a new image has been successfully published to GHCR, update the Kubernetes deployment using its actual image tag.

Example:

```powershell
kubectl set image deployment/backend backend=ghcr.io/pasha6063/rentiq-backend:NEW_TAG -n rentiq

kubectl rollout status deployment/backend -n rentiq
```

Replace `NEW_TAG` with the real published image tag.

Do not copy the placeholder literally.

## 15. Troubleshooting

### Problem 1: Docker Is Not Running

**Symptoms:**

- Docker commands fail.
- Minikube cannot start.
- Docker engine connection errors.

**Solution:**

1. Open Docker Desktop.
2. Wait until the engine starts.
3. Run:

```powershell
docker info
```

Then:

```powershell
minikube start --driver=docker
```

### Problem 2: Minikube Is Stopped

Check:

```powershell
minikube status
```

Start:

```powershell
minikube start --driver=docker
```

### Problem 3: Pods Are Not Running

Check:

```powershell
kubectl get pods -n rentiq

kubectl get pods -n monitoring
```

Inspect the pod:

```powershell
kubectl describe pod POD_NAME -n rentiq
```

Check logs:

```powershell
kubectl logs POD_NAME -n rentiq --tail=100
```

### Problem 4: Port-Forward Is Not Working

Check services:

```powershell
kubectl get services -n rentiq

kubectl get services -n monitoring
```

Stop old port-forward terminals using `Ctrl + C`.

If a local port is already occupied, use a different local port.

Example:

```powershell
kubectl port-forward service/backend 8002:8000 -n rentiq
```

Now access:

http://localhost:8002/health

### Problem 5: Grafana Dashboard Shows No Data

Check monitoring pods:

```powershell
kubectl get pods -n monitoring
```

Check ServiceMonitor:

```powershell
kubectl get servicemonitor -n monitoring
```

Verify the backend metrics endpoint:

```powershell
(Invoke-WebRequest -UseBasicParsing http://localhost:8001/metrics).Content
```

Check Prometheus target status and query:

```promql
up{namespace="rentiq", job="backend"}
```

### Problem 6: Loki Shows No Logs

Check:

```powershell
kubectl get pods -n monitoring
```

In Grafana Explore, select Loki and widen the time range.

Run:

```logql
{namespace="rentiq"}
```

### Problem 7: Database Connection Is Unhealthy

Check MySQL:

```powershell
kubectl get pods -n rentiq

kubectl logs deployment/mysql -n rentiq --tail=100

kubectl get pvc -n rentiq
```

Check backend logs:

```powershell
kubectl logs deployment/backend -n rentiq --tail=100
```

**Important:** Do not delete the MySQL PVC while troubleshooting. It may contain your database data.

### Problem 8: Image Pull Errors

Inspect the pod:

```powershell
kubectl describe pod POD_NAME -n rentiq
```

Verify:

- Docker image name.
- Image tag.
- GHCR package availability.
- Kubernetes image-pull credentials if the package is private.

## 16. Estimated Time

These are approximate timings. Actual times depend on laptop performance, available RAM, Docker Desktop startup, image availability and Kubernetes readiness.

| Activity | Estimated Time |
|---|---:|
| Start Docker Desktop | 1–3 minutes |
| Start Minikube | 2–5 minutes |
| Application pods startup | 1–3 minutes |
| Monitoring pods startup | 1–5 minutes |
| Start port-forward connections | 1–2 minutes |
| Verify health, metrics and logs | 2–3 minutes |
| **Complete startup** | **5–15 minutes** |
| Stop port-forwards and Minikube | 1–3 minutes |

For a university demonstration, keep **15–20 minutes** available before presenting.

## 17. Security and Data Persistence

### Data Persistence

- A normal laptop shutdown should not require reinstalling the Minikube cluster.
- MySQL data is stored using a Kubernetes PersistentVolumeClaim.
- `minikube stop` preserves cluster configuration and persistent data.
- `minikube delete` removes the cluster and can cause data loss.
- Grafana dashboards and monitoring resources remain in the cluster after a normal stop.

### Protect Credentials

Never commit real credentials to GitHub or this README.

Do not publish:

- Database passwords.
- Kubernetes Secret values.
- GitHub Personal Access Tokens.
- GHCR credentials.
- Grafana admin password.
- Gmail App Passwords or SMTP credentials.

Use Kubernetes Secrets and appropriate environment configuration for sensitive values.

---

## Daily Startup Checklist

Whenever you turn on your laptop, follow these commands:

**1. Start Docker Desktop.**

**2. Start Minikube:**

```powershell
minikube start --driver=docker
```

**3. Check cluster:**

```powershell
minikube status
kubectl get nodes
```

**4. Check RentIQ pods:**

```powershell
kubectl get pods -n rentiq
```

**5. Check monitoring pods:**

```powershell
kubectl get pods -n monitoring
```

**6. Check services:**

```powershell
kubectl get services -n rentiq
kubectl get services -n monitoring
```

**7. Start port-forwards** in separate terminals.

**8. Open RentIQ and Grafana** in your browser.

### Daily Shutdown Checklist

Before shutting down your laptop:

1. Stop all port-forward terminals using `Ctrl + C`.
2. Run:

```powershell
minikube stop
```

3. Wait until Minikube stops.
4. Shut down your laptop.

---

## Project Summary

RentIQ Phase 2 demonstrates a containerized application deployed on Kubernetes with CI/CD and observability.

Docker packages the application, Kubernetes manages the workloads, GitHub Actions automates the delivery workflow, Prometheus collects metrics, Grafana visualizes monitoring data, and Grafana Alloy with Loki provides centralized log collection.

**Normal daily workflow:**

```text
Start Docker Desktop
        |
        v
Start Minikube
        |
        v
Check Kubernetes Pods
        |
        v
Start Port-Forward Connections
        |
        v
Open RentIQ Frontend
        |
        v
Monitor with Grafana
        |
        v
View Logs with Loki
        |
        v
Stop Port-Forwards
        |
        v
minikube stop
```

---

**Project:** RentIQ – AI-Based Rental and Hosting System  
**Course:** University DevOps – Phase 2  
**Repository:** https://github.com/pasha6063/devops-phase2-mvp


Grafana Admin Password = vsvyn1FUfb4VD34jnrQEklVY7m2njh6XDbHJl3L1



## Monitoring Queries and Demo

Open Grafana at http://localhost:3000 or Prometheus at
http://localhost:9090/graph. In Prometheus, paste a query and
click **Execute**.

### 1. Deployment availability

Show available replicas for the backend, frontend, and MySQL:

```promql
kube_deployment_status_replicas_available{namespace="rentiq"}
```

A value of `1` means one replica is available. This measures
Kubernetes availability, not whether MySQL can execute a query.

### 2. Backend availability

```promql
min(up{namespace="rentiq", job="backend"}) or vector(0)
```

- `1`: All discovered backend scrape targets are up.
- `0`: At least one target is down, or no target is found.

### 3. Backend requests per second

```promql
sum(rate(http_requests_total{namespace="rentiq"}[5m]))
```

### 4. HTTP responses by status

```promql
sum by (status) (
  rate(http_requests_total{namespace="rentiq"}[5m])
)
```

### 5. Backend p95 response time

```promql
histogram_quantile(
  0.95,
  sum by (le) (
    rate(http_request_duration_seconds_bucket{namespace="rentiq"}[5m])
  )
)
```

The result is in seconds. Rate and latency queries need recent
traffic and multiple Prometheus scrapes.

### 6. Backend logs in Grafana

In **Explore**, select Loki and run:

```logql
{namespace="rentiq", app="backend"}
```

If no logs appear, check the available labels and select the
backend pod. Label names depend on the Alloy configuration.

### Live demo: traffic, outage, and recovery

With the backend port-forward running on port 8001, generate
traffic in a separate PowerShell terminal:

```powershell
1..30 | ForEach-Object {
    Invoke-RestMethod http://localhost:8001/health
    Start-Sleep -Milliseconds 500
}
```

Show the request-rate and status panels. Then simulate a backend
outage while keeping Grafana and Prometheus running:

```powershell
kubectl scale deployment/backend --replicas=0 -n rentiq
```

Refresh the availability panels after Prometheus updates. The
backend should show DOWN; frontend and MySQL should remain UP.

Restore the backend:

```powershell
kubectl scale deployment/backend --replicas=1 -n rentiq
kubectl rollout status deployment/backend -n rentiq
```

If the backend port-forward closed when the pod stopped, start it
again before generating more traffic:

```powershell
kubectl port-forward service/backend 8001:8000 -n rentiq
```
