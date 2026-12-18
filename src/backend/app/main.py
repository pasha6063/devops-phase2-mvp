import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
import os
from app.db.session import engine, Base
from app.models.user import User
from app.models.property import Property
from app.models.review import Review
from app.models.booking import Booking
from app.models.notification import Notification
from app.api.v1.endpoints import (
    auth,
    properties,
    admin,
    reviews,
    bookings,
    notifications,
)

app = FastAPI(title="RentIQ API", version="1.0")

# Prometheus metrics: request count, latency, errors (GET /metrics).
from app.core.metrics import setup_metrics

setup_metrics(app)

# Application logs go to stdout/stderr (collected by Docker/Kubernetes later).
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("rentiq")


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Last-resort handler: log the full error server-side, never send it to the client."""
    logger.error(
        "Unhandled error on %s %s", request.method, request.url.path, exc_info=exc
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again later."},
    )

# CORS origins for the React frontend now come from the CORS_ORIGINS env var
# (defaults keep localhost:3000 and Vite:5173, as before)
from app.core.config import CORS_ORIGINS

allowed_origins = CORS_ORIGINS

# Enable CORS for React Frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure static/uploads directory exists
os.makedirs("static/uploads", exist_ok=True)

# Mount static files directory so images can be served via URL
app.mount("/static", StaticFiles(directory="static"), name="static")


# Health checks (used by Docker HEALTHCHECK and later by Kubernetes probes).
# Responses never include error details; failures are logged server-side.
@app.get("/health/live", tags=["Health"])
def health_live():
    """Liveness: the process is up and answering requests."""
    return {"status": "ok"}


@app.get("/health", tags=["Health"])
def health_ready():
    """Readiness: the app can reach its database (503 if not)."""
    model_status = "loaded" if properties.ranker_bundle is not None else "missing"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        logger.exception("Health check: database unreachable")
        return JSONResponse(
            status_code=503,
            content={"status": "unavailable", "database": "unreachable", "ml_model": model_status},
        )
    return {"status": "ok", "database": "ok", "ml_model": model_status}


# Automatically create tables in MySQL on startup
@app.on_event("startup")
def startup_event():
    Base.metadata.create_all(bind=engine)
    print("Database tables verified/created successfully in MySQL (rentiq_db)!")


# Registering Routers
app.include_router(auth.router, prefix="/api/v1/auth", tags=["Authentication"])
app.include_router(properties.router, prefix="/api/v1/properties", tags=["Properties"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["Admin"])
app.include_router(reviews.router, prefix="/api/v1/properties", tags=["Reviews"])
app.include_router(bookings.router, prefix="/api/v1/bookings", tags=["Bookings"])
app.include_router(
    notifications.router, prefix="/api/v1/notifications", tags=["Notifications"]
)


@app.get("/")
def read_root():
    return {"message": "Welcome to RentIQ Backend API!"}
