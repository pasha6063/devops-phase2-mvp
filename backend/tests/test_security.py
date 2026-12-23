"""Security tests: role restriction, admin bootstrap, password rules, safe errors."""

import logging

import pytest
from fastapi.testclient import TestClient

from app.main import app
from conftest import PROPERTY_FORM, auth, make_approved_host, register_and_login

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"


def _register(client, email, password="goodpass1", role=None):
    body = {"full_name": "Test", "email": email, "password": password}
    if role is not None:
        body["role"] = role
    return client.post(REGISTER, json=body)


def _user(email):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        return db.query(User).filter(User.email == email).first()
    finally:
        db.close()


# ------------------------------------------------------------------ roles


@pytest.mark.parametrize("role", ["admin", "ADMIN", "Admin", "superuser", "root", ""])
def test_public_registration_rejects_non_public_roles(client, role):
    email = f"role-{role or 'empty'}@test.com".lower()
    r = _register(client, email, role=role)
    assert r.status_code == 422
    assert _user(email) is None  # nothing was created


def test_guest_registration_still_works(client):
    r = _register(client, "new-guest@test.com", role="guest")
    assert r.status_code == 201
    user = _user("new-guest@test.com")
    assert user.role == "guest" and user.is_approved is True
    assert client.post(LOGIN, json={"email": "new-guest@test.com", "password": "goodpass1"}).status_code == 200


def test_default_role_is_guest(client):
    assert _register(client, "default-role@test.com").status_code == 201
    assert _user("default-role@test.com").role == "guest"


def test_host_registration_still_requires_admin_approval(client):
    r = _register(client, "new-host@test.com", role="host")
    assert r.status_code == 201
    user = _user("new-host@test.com")
    assert user.role == "host" and user.is_approved is False
    r = client.post(LOGIN, json={"email": "new-host@test.com", "password": "goodpass1"})
    assert r.status_code == 403  # pending approval, as before


def test_guest_cannot_use_admin_endpoints(client):
    token = register_and_login(client, "nosy-guest@test.com")
    assert client.get("/api/v1/admin/pending-hosts", headers=auth(token)).status_code == 403


# ------------------------------------------------------------------ admin bootstrap CLI


def test_cli_creates_working_admin(client):
    from app.cli import create_admin

    create_admin("boss@test.com", "Site Admin", "adminpass99")
    user = _user("boss@test.com")
    assert user.role == "admin" and user.is_approved is True

    r = client.post(LOGIN, json={"email": "boss@test.com", "password": "adminpass99"})
    assert r.status_code == 200 and r.json()["user"]["role"] == "admin"
    token = r.json()["access_token"]

    # The admin can approve a pending host (existing admin flow).
    _register(client, "approve-me@test.com", role="host")
    host_id = _user("approve-me@test.com").id
    assert client.get("/api/v1/admin/pending-hosts", headers=auth(token)).status_code == 200
    assert client.put(f"/api/v1/admin/approve-host/{host_id}", headers=auth(token)).status_code == 200
    assert client.post(LOGIN, json={"email": "approve-me@test.com", "password": "goodpass1"}).status_code == 200


def test_cli_refuses_existing_email(client):
    from app.cli import create_admin

    _register(client, "taken@test.com")
    with pytest.raises(SystemExit):
        create_admin("taken@test.com", "X", "adminpass99")
    assert _user("taken@test.com").role == "guest"  # not promoted


@pytest.mark.parametrize("password", ["short", "x" * 73, "        "])
def test_cli_enforces_password_rules(password):
    from app.cli import create_admin

    with pytest.raises(SystemExit):
        create_admin("weak-admin@test.com", "X", password)
    assert _user("weak-admin@test.com") is None


def test_cli_main_reads_password_from_env(monkeypatch, capsys):
    from app import cli

    monkeypatch.setenv("RENTIQ_ADMIN_PASSWORD", "envadminpass1")
    cli.main(["create-admin", "--email", "env-admin@test.com", "--name", "Env Admin"])
    out = capsys.readouterr().out
    assert "Admin user created" in out
    assert "envadminpass1" not in out  # the password is never printed
    assert _user("env-admin@test.com").role == "admin"


# ------------------------------------------------------------------ password rules


@pytest.mark.parametrize(
    "password",
    ["", "1234567", "        ", "x" * 73, "é" * 37],  # 37 x 2-byte chars = 74 bytes
)
def test_registration_rejects_weak_or_too_long_passwords(client, password):
    email = f"pw-{abs(hash(password))}@test.com"
    assert _register(client, email, password=password).status_code == 422
    assert _user(email) is None


@pytest.mark.parametrize("password", ["12345678", "x" * 72, "é" * 36])  # boundaries
def test_registration_accepts_boundary_passwords(client, password):
    email = f"pwok-{abs(hash(password))}@test.com"
    assert _register(client, email, password=password).status_code == 201
    assert client.post(LOGIN, json={"email": email, "password": password}).status_code == 200


def test_registration_error_message_is_readable(client):
    r = _register(client, "short-msg@test.com", password="abc")
    assert "at least 8 characters" in r.json()["detail"][0]["msg"]


@pytest.mark.parametrize("new_password", ["1234567", "x" * 73])
def test_change_password_applies_same_rules(client, new_password):
    token = register_and_login(client, f"cprule-{len(new_password)}@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "original1", "new_password": new_password},
        headers=auth(token),
    )
    assert r.status_code == 422


def test_existing_users_with_short_passwords_can_still_log_in(client):
    """Old accounts created before the 8-char rule must not be locked out."""
    from app.core.security import hash_password
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    db.add(User(full_name="Legacy", email="legacy@test.com",
                hashed_password=hash_password("abc123"), role="guest", is_approved=True))
    db.commit()
    db.close()
    assert client.post(LOGIN, json={"email": "legacy@test.com", "password": "abc123"}).status_code == 200


# ------------------------------------------------------------------ safe errors

SECRET = "SECRET-INTERNAL-DETAIL mysql://root@10.0.0.5/rentiq_db"


def test_create_property_failure_hides_internal_details(client, monkeypatch, caplog):
    from app.api.v1.endpoints import properties

    token = make_approved_host(client, "err-create@test.com")

    def boom(*args, **kwargs):
        raise RuntimeError(SECRET)

    monkeypatch.setattr(properties, "Property", boom)
    with caplog.at_level(logging.ERROR, logger="rentiq.properties"):
        r = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(token))
    assert r.status_code == 500
    assert "SECRET" not in r.text and "mysql" not in r.text and "RuntimeError" not in r.text
    assert r.json()["detail"].startswith("Could not create the property")
    assert SECRET in caplog.text  # full detail is kept in the server log


def test_update_property_failure_hides_internal_details(client, monkeypatch, caplog):
    from app.api.v1.endpoints import properties

    token = make_approved_host(client, "err-update@test.com")
    pid = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(token)).json()["property_id"]

    def boom(*args, **kwargs):
        raise RuntimeError(SECRET)

    monkeypatch.setattr(properties, "property_to_dict", boom)
    with caplog.at_level(logging.ERROR, logger="rentiq.properties"):
        r = client.put(f"/api/v1/properties/{pid}", data={"title": "x"}, headers=auth(token))
    assert r.status_code == 500
    assert "SECRET" not in r.text and "mysql" not in r.text
    assert SECRET in caplog.text


def test_unhandled_errors_anywhere_return_safe_json(monkeypatch, caplog):
    from app.api.v1.endpoints import properties

    def boom(*args, **kwargs):
        raise RuntimeError(SECRET)

    monkeypatch.setattr(properties, "rank_properties_with_model", boom)
    # raise_server_exceptions=False: behave like a real server, not re-raise in tests
    with TestClient(app, raise_server_exceptions=False) as c:
        with caplog.at_level(logging.ERROR, logger="rentiq"):
            r = c.get("/api/v1/properties/")
    assert r.status_code == 500
    assert r.json() == {"detail": "Internal server error. Please try again later."}
    assert "SECRET" not in r.text and "Traceback" not in r.text
    assert SECRET in caplog.text
