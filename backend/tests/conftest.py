"""Shared pytest setup for the RentIQ backend.

Tests run against a throwaway SQLite database and a temporary working
directory (for static/uploads), so they never touch MySQL or real files.
Required environment variables are set here BEFORE the app is imported.
"""

import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

_WORKDIR = tempfile.mkdtemp(prefix="rentiq-tests-")
# Default: throwaway SQLite file. Set RENTIQ_TEST_DATABASE_URL to run the same
# suite against a real MySQL/MariaDB test database (e.g. to check foreign keys);
# that database must be EMPTY and dedicated to tests.
os.environ["DATABASE_URL"] = os.getenv(
    "RENTIQ_TEST_DATABASE_URL", f"sqlite:///{_WORKDIR}/test.db"
)
os.environ["SECRET_KEY"] = "test-only-secret-key-not-for-production"
# The app serves/stores uploads relative to the working directory.
os.chdir(_WORKDIR)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # runs the startup event (creates tables)
        yield c


@pytest.fixture(scope="session")
def upload_dir():
    return Path(_WORKDIR) / "static" / "uploads"


def register_and_login(client, email, password="secret123", role="guest"):
    r = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Test User", "email": email, "password": password, "role": role},
    )
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# Smallest valid headers for each allowed image type (content is what matters).
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 64

PROPERTY_FORM = {
    "title": "Test Flat",
    "description": "Nice place",
    "property_type": "Apartment",
    "city": "Lahore",
    "address": "Gulberg",
    "price_per_night": "5000",
    "max_guests": "2",
    "bedrooms": "1",
    "beds": "1",
    "bathrooms": "1",
}


def make_approved_host(client, email, password="hostpass99"):
    """Register a host, approve it directly in the DB (as an admin would), log in."""
    from app.db.session import SessionLocal
    from app.models.user import User

    r = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Host User", "email": email, "password": password, "role": "host"},
    )
    assert r.status_code == 201, r.text
    db = SessionLocal()
    try:
        db.query(User).filter(User.email == email).update({"is_approved": True})
        db.commit()
    finally:
        db.close()
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]
