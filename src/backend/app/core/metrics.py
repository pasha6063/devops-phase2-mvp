"""Prometheus metrics for the RentIQ API (exposed at GET /metrics).

- http_requests_total{method, path, status}
- http_request_duration_seconds{method, path}   (histogram -> P95/P99 in Grafana)
- http_requests_in_progress

"path" is the route template (e.g. /api/v1/properties/{property_id}), not the
raw URL, so ids do not create unlimited metric series. Unmatched URLs are
grouped as "unmatched".
"""

import time

from fastapi import FastAPI, Request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest
from starlette.responses import Response

REQUESTS = Counter(
    "http_requests_total", "Total HTTP requests", ["method", "path", "status"]
)
LATENCY = Histogram(
    "http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["method", "path"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)
IN_PROGRESS = Gauge("http_requests_in_progress", "HTTP requests being processed")

# Not counted: scrapes and probes would otherwise dominate the request rate.
_SKIP_PATHS = {"/metrics", "/health", "/health/live"}


def _route_template(request: Request) -> str:
    """Full route template, e.g. /api/v1/properties/{property_id}.

    Built from the real path with each path parameter value replaced by its
    {name}; this works however routers are nested or prefixed.
    """
    if request.scope.get("route") is None:
        return "unmatched"
    segments = request.url.path.split("/")
    for name, value in (request.scope.get("path_params") or {}).items():
        value = str(value)
        for i in range(len(segments) - 1, -1, -1):  # path params are usually last
            if segments[i] == value:
                segments[i] = "{" + name + "}"
                break
    return "/".join(segments)


def setup_metrics(app: FastAPI) -> None:
    @app.middleware("http")
    async def prometheus_middleware(request: Request, call_next):
        if request.url.path in _SKIP_PATHS:
            return await call_next(request)
        start = time.perf_counter()
        IN_PROGRESS.inc()
        status = "500"  # if the app raises, the error handler answers 500
        try:
            response = await call_next(request)
            status = str(response.status_code)
            return response
        finally:
            IN_PROGRESS.dec()
            path = _route_template(request)
            REQUESTS.labels(request.method, path, status).inc()
            LATENCY.labels(request.method, path).observe(time.perf_counter() - start)

    @app.get("/metrics", include_in_schema=False)
    def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
