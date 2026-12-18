#!/usr/bin/env bash
# Installs the RentIQ observability stack into the current Kubernetes cluster
# (Linux/macOS, also used by CI). Requires: kubectl and helm on PATH.
#   bash monitoring/install.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts --force-update >/dev/null
helm repo add grafana https://grafana.github.io/helm-charts --force-update >/dev/null
helm repo update >/dev/null

kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -

# Grafana admin password: random, stored only in the cluster (never in git).
if ! kubectl -n monitoring get secret grafana-admin >/dev/null 2>&1; then
  kubectl -n monitoring create secret generic grafana-admin \
    --from-literal=admin-user=admin \
    --from-literal=admin-password="$(head -c 24 /dev/urandom | base64 | tr -d '+/=')" >/dev/null
fi

echo "Installing Prometheus + Grafana (kube-prometheus-stack)..."
helm upgrade --install kps prometheus-community/kube-prometheus-stack -n monitoring \
  -f "$HERE/kube-prometheus-stack-values.yaml" --wait --timeout 15m
echo "Installing Loki..."
helm upgrade --install loki grafana/loki -n monitoring -f "$HERE/loki-values.yaml" --wait --timeout 10m
echo "Installing Promtail..."
helm upgrade --install promtail grafana/promtail -n monitoring -f "$HERE/promtail-values.yaml" --wait --timeout 10m

kubectl apply -f "$HERE/servicemonitor.yaml" -f "$HERE/alert-rules.yaml"
kubectl -n monitoring create configmap rentiq-dashboard --from-file="$HERE/grafana-dashboard.json" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n monitoring label configmap rentiq-dashboard grafana_dashboard=1 --overwrite >/dev/null

echo
echo "Done."
echo "  Grafana    : http://localhost:30300  (user: admin; password: kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d)"
echo "  Prometheus : http://localhost:30090"
