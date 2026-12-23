
"""Central, environment-based configuration for RentIQ.

Environment-specific settings and secrets are loaded from environment
variables or a local .env file.
"""

import os
from urllib.parse import quote_plus

from dotenv import load_dotenv

# Load environment variables from .env during local development.
load_dotenv()


def _required(name: str) -> str:
    """Return a required environment variable."""
    value = os.getenv(name)

    if not value:
        raise RuntimeError(
            f"Required environment variable '{name}' is not set. "
            "Configure it in your .env file."
        )

    return value


# ---------------------------------------------------------------------------
# Database - MySQL
# ---------------------------------------------------------------------------

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_NAME = os.getenv("DB_NAME", "rentiq_db")
DB_USER = os.getenv("DB_USER", "")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")


def _build_database_url() -> str:
    """Build the SQLAlchemy database URL."""

    # Use DATABASE_URL if explicitly provided.
    explicit_url = os.getenv("DATABASE_URL")

    if explicit_url:
        return explicit_url

    if not DB_USER:
        raise RuntimeError(
            "Database is not configured. Set DATABASE_URL or DB_USER "
            "in your environment variables."
        )

    username = quote_plus(DB_USER)
    password = quote_plus(DB_PASSWORD)

    return (
        f"mysql+pymysql://{username}:{password}"
        f"@{DB_HOST}:{DB_PORT}/{DB_NAME}"
    )


DATABASE_URL = _build_database_url()


# ---------------------------------------------------------------------------
# Authentication - JWT
# ---------------------------------------------------------------------------

SECRET_KEY = _required("SECRET_KEY")

ALGORITHM = os.getenv("ALGORITHM", "HS256")

ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
)


# ---------------------------------------------------------------------------
# CORS - React + Vite Frontend
# ---------------------------------------------------------------------------

_DEFAULT_CORS = (
    "http://localhost:5173,"
    "http://127.0.0.1:5173"
)

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", _DEFAULT_CORS).split(",")
    if origin.strip()
]
