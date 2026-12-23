"""Authentication tests: register/login still work, password change is secured."""

from conftest import auth, register_and_login


def test_register_and_login_still_work(client):
    token = register_and_login(client, "login@test.com")
    assert token


def test_login_rejects_wrong_password(client):
    register_and_login(client, "wrongpw@test.com")
    r = client.post("/api/v1/auth/login", json={"email": "wrongpw@test.com", "password": "nope"})
    assert r.status_code == 400


def test_old_unauthenticated_reset_endpoint_is_removed(client):
    register_and_login(client, "victim@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "victim@test.com", "new_password": "hacked123"},
    )
    assert r.status_code in (404, 405)
    # The victim's original password still works.
    r = client.post("/api/v1/auth/login", json={"email": "victim@test.com", "password": "original1"})
    assert r.status_code == 200


def test_change_password_requires_login(client):
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "x", "new_password": "newpass123"},
    )
    assert r.status_code == 401


def test_change_password_rejects_invalid_token(client):
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "x", "new_password": "newpass123"},
        headers=auth("not-a-real-token"),
    )
    assert r.status_code == 401


def test_change_password_rejects_wrong_current_password(client):
    token = register_and_login(client, "cp-wrong@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "not-it", "new_password": "newpass123"},
        headers=auth(token),
    )
    assert r.status_code == 400
    assert "incorrect" in r.json()["detail"].lower()


def test_change_password_rejects_short_new_password(client):
    token = register_and_login(client, "cp-short@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "original1", "new_password": "123"},
        headers=auth(token),
    )
    assert r.status_code == 422


def test_change_password_rejects_same_password(client):
    token = register_and_login(client, "cp-same@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "original1", "new_password": "original1"},
        headers=auth(token),
    )
    assert r.status_code == 400


def test_change_password_success_updates_hash(client):
    token = register_and_login(client, "cp-ok@test.com", password="original1")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "original1", "new_password": "brandnew99"},
        headers=auth(token),
    )
    assert r.status_code == 200, r.text

    old = client.post("/api/v1/auth/login", json={"email": "cp-ok@test.com", "password": "original1"})
    new = client.post("/api/v1/auth/login", json={"email": "cp-ok@test.com", "password": "brandnew99"})
    assert old.status_code == 400
    assert new.status_code == 200


def test_password_is_stored_hashed(client):
    from app.db.session import SessionLocal
    from app.models.user import User

    register_and_login(client, "hash@test.com", password="plaintext1")
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "hash@test.com").first()
        assert user.hashed_password != "plaintext1"
        assert user.hashed_password.startswith("$2")  # bcrypt
    finally:
        db.close()
