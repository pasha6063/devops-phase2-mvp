# Installs the RentIQ observability stack into the current Kubernetes cluster
# (Windows PowerShell). Requires: kubectl and helm on PATH.
#
#   powershell -ExecutionPolicy Bypass -File monitoring\install.ps1
#
# Prometheus : http://localhost:30090
# Grafana    : http://localhost:30300   (user "admin", password printed below)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts --force-update | Out-Null
helm repo add grafana https://grafana.github.io/helm-charts --force-update | Out-Null
helm repo update | Out-Null

kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -

# Grafana admin password: random, stored only in the cluster (never in git).
kubectl -n monitoring get secret grafana-admin *> $null
if ($LASTEXITCODE -ne 0) {
    $bytes = New-Object byte[] 18
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pw = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
    kubectl -n monitoring create secret generic grafana-admin `
        --from-literal=admin-user=admin --from-literal=admin-password=$pw | Out-Null
}

Write-Host "Installing Prometheus + Grafana (kube-prometheus-stack)..."
helm upgrade --install kps prometheus-community/kube-prometheus-stack -n monitoring `
    -f "$here\kube-prometheus-stack-values.yaml" --wait --timeout 15m
if ($LASTEXITCODE -ne 0) { throw "kube-prometheus-stack install failed" }

Write-Host "Installing Loki..."
helm upgrade --install loki grafana/loki -n monitoring -f "$here\loki-values.yaml" --wait --timeout 10m
if ($LASTEXITCODE -ne 0) { throw "Loki install failed" }

Write-Host "Installing Promtail..."
helm upgrade --install promtail grafana/promtail -n monitoring -f "$here\promtail-values.yaml" --wait --timeout 10m
if ($LASTEXITCODE -ne 0) { throw "Promtail install failed" }

kubectl apply -f "$here\servicemonitor.yaml" -f "$here\alert-rules.yaml"
kubectl -n monitoring create configmap rentiq-dashboard --from-file="$here\grafana-dashboard.json" `
    --dry-run=client -o yaml | kubectl apply -f -
kubectl -n monitoring label configmap rentiq-dashboard grafana_dashboard=1 --overwrite | Out-Null

$enc = kubectl -n monitoring get secret grafana-admin -o jsonpath="{.data.admin-password}"
$pass = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($enc))
Write-Host ""
Write-Host "Done."
Write-Host "  Grafana    : http://localhost:30300  (user: admin, password: $pass)"
Write-Host "  Dashboard  : Dashboards -> 'RentIQ - Application Overview'"
Write-Host "  Prometheus : http://localhost:30090  (Status -> Targets, Alerts)"
