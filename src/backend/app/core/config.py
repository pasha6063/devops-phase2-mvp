"""Central, environment-based configuration for the RentIQ backend.

All secrets and environment-specific values come from environment variables
(optionally loaded from a local `.env` file). No real credentials live in code.
See `.env.example` for the full list of variables.
"""

import os
from urllib.parse import quote_plus

from dotenv import load_dotenv

# Load a local .env file if present (development). In Docker/Kubernetes the
# variables are injected directly and no .env file is needed.
load_dotenv()


def _required(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Required environment variable '{name}' is not set. "
            "Copy .env.example to .env and fill in real values."
        )
    return value


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
# Either provide a full DATABASE_URL, or the individual DB_* parts below.
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_NAME = os.getenv("DB_NAME", "rentiq_db")
DB_USER = os.getenv("DB_USER", "")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")


def _build_database_url() -> str:
    explicit = os.getenv("DATABASE_URL")
    if explicit:
        return explicit
    if not DB_USER:
        raise RuntimeError(
            "Database is not configured: set DATABASE_URL, or DB_USER "
            "(plus DB_PASSWORD, DB_HOST, DB_PORT, DB_NAME as needed)."
        )
    password = f":{quote_plus(DB_PASSWORD)}" if DB_PASSWORD else ""
    return (
        f"mysql+pymysql://{quote_plus(DB_USER)}{password}"
        f"@{DB_HOST}:{DB_PORT}/{DB_NAME}"
    )


DATABASE_URL = _build_database_url()

# ---------------------------------------------------------------------------
# Authentication (JWT)
# ---------------------------------------------------------------------------
SECRET_KEY = _required("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", str(60 * 24)))

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
# Comma-separated list of allowed frontend origins.
_DEFAULT_CORS = (
    "http://localhost:3000,http://127.0.0.1:3000,"
    "http://localhost:5173,http://127.0.0.1:5173"
)
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", _DEFAULT_CORS).split(",")
    if origin.strip()
]
