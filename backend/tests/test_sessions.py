"""Session security: token versions, revocation on password change, central validation."""

from datetime import datetime, timedelta, timezone

import pytest
from jose import jwt

from conftest import PROPERTY_FORM, auth, register_and_login

LOGIN = "/api/v1/auth/login"
CHANGE = "/api/v1/auth/change-password"

# Protected endpoints from each router that uses the central auth dependency.
STRICT_GETS = [
    "/api/v1/properties/my-properties",   # properties.py  (strict)
    "/api/v1/notifications/",             # notifications.py (strict)
    "/api/v1/bookings/my",                # bookings.py    (optional dep + requires user)
]


def _decode(token):
    return jwt.get_unverified_claims(token)


def _user(email):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        return db.query(User).filter(User.email == email).first()
    finally:
        db.close()


def _change(client, token, current, new):
    return client.post(CHANGE, json={"current_password": current, "new_password": new},
                       headers=auth(token))


def _booking(property_id):
    return {"property_id": property_id, "check_in": "2027-01-10", "check_out": "2027-01-12",
            "nights_count": 2, "guests_count": 1, "total_amount": 10000}


# ------------------------------------------------------------------ issuing


def test_new_users_start_at_token_version_zero(client):
    token = register_and_login(client, "tv0@test.com")
    assert _user("tv0@test.com").token_version == 0
    assert _decode(token)["tv"] == 0


@pytest.mark.parametrize("path", STRICT_GETS)
def test_valid_current_token_works_everywhere(client, path):
    token = register_and_login(client, f"valid-{abs(hash(path))}@test.com")
    assert client.get(path, headers=auth(token)).status_code == 200


# ------------------------------------------------------------------ revocation


def test_password_change_revokes_old_token_and_returns_working_new_one(client):
    old = register_and_login(client, "rotate@test.com", password="original1")
    r = _change(client, old, "original1", "brandnew99")
    assert r.status_code == 200, r.text
    body = r.json()
    new = body["access_token"]
    assert body["token_type"] == "bearer"
    assert _user("rotate@test.com").token_version == 1
    assert _decode(new)["tv"] == 1

    for path in STRICT_GETS:
        assert client.get(path, headers=auth(old)).status_code == 401, path
        assert client.get(path, headers=auth(new)).status_code == 200, path

    # The old token cannot be used to change the password again either.
    assert _change(client, old, "brandnew99", "another123").status_code == 401


def test_password_change_signs_out_all_other_sessions(client):
    register_and_login(client, "multi@test.com", password="original1")
    laptop = client.post(LOGIN, json={"email": "multi@test.com", "password": "original1"}).json()["access_token"]
    phone = client.post(LOGIN, json={"email": "multi@test.com", "password": "original1"}).json()["access_token"]

    fresh = _change(client, laptop, "original1", "brandnew99").json()["access_token"]
    assert client.get("/api/v1/notifications/", headers=auth(phone)).status_code == 401
    assert client.get("/api/v1/notifications/", headers=auth(laptop)).status_code == 401
    assert client.get("/api/v1/notifications/", headers=auth(fresh)).status_code == 200


def test_each_password_change_revokes_the_previous_fresh_token(client):
    t0 = register_and_login(client, "twice@test.com", password="original1")
    t1 = _change(client, t0, "original1", "second222").json()["access_token"]
    t2 = _change(client, t1, "second222", "third3333").json()["access_token"]
    assert _user("twice@test.com").token_version == 2
    assert client.get("/api/v1/bookings/my", headers=auth(t1)).status_code == 401
    assert client.get("/api/v1/bookings/my", headers=auth(t2)).status_code == 200


def test_login_after_change_gets_current_version(client):
    old = register_and_login(client, "relogin@test.com", password="original1")
    _change(client, old, "original1", "brandnew99")
    r = client.post(LOGIN, json={"email": "relogin@test.com", "password": "brandnew99"})
    token = r.json()["access_token"]
    assert _decode(token)["tv"] == 1
    assert client.get("/api/v1/bookings/my", headers=auth(token)).status_code == 200


def test_failed_password_change_does_not_revoke_sessions(client):
    token = register_and_login(client, "nochange@test.com", password="original1")
    assert _change(client, token, "WRONG-password", "brandnew99").status_code == 400
    assert _user("nochange@test.com").token_version == 0
    assert client.get("/api/v1/notifications/", headers=auth(token)).status_code == 200


# ------------------------------------------------------------------ optional-auth endpoints


def test_revoked_token_never_falls_back_to_anonymous(client):
    """bookings.py allows anonymous calls; a revoked token must get 401, not anonymous access."""
    old = register_and_login(client, "noanon@test.com", password="original1")
    _change(client, old, "original1", "brandnew99")

    assert client.get("/api/v1/bookings/host", headers=auth(old)).status_code == 401
    assert client.post("/api/v1/bookings/", json=_booking(None), headers=auth(old)).status_code == 401
    assert client.patch("/api/v1/bookings/1/status", json={"status": "Cancelled"},
                        headers=auth(old)).status_code == 401


# ------------------------------------------------------------------ malformed / forged tokens


def _forge(claims, minutes=30, key=None):
    from app.core.config import ALGORITHM, SECRET_KEY

    claims = dict(claims, exp=datetime.now(timezone.utc) + timedelta(minutes=minutes))
    return jwt.encode(claims, key or SECRET_KEY, algorithm=ALGORITHM)


@pytest.mark.parametrize(
    "make",
    [
        lambda uid: _forge({"sub": str(uid)}),                       # legacy token (no tv)
        lambda uid: _forge({"sub": str(uid), "tv": 7}),               # wrong version
        lambda uid: _forge({"sub": str(uid), "tv": "0"}),             # wrong type
        lambda uid: _forge({"sub": str(uid), "tv": False}),           # bool is not a version
        lambda uid: _forge({"sub": str(uid), "tv": 0}, minutes=-5),   # expired
        lambda uid: _forge({"sub": str(uid), "tv": 0}, key="not-the-real-secret"),  # bad signature
        lambda uid: _forge({"sub": "999999", "tv": 0}),               # unknown user
        lambda uid: _forge({"tv": 0}),                                # no subject
        lambda uid: "not.a.jwt",
    ],
    ids=["legacy-no-tv", "wrong-tv", "tv-string", "tv-bool", "expired", "bad-signature",
         "unknown-user", "no-sub", "garbage"],
)
def test_invalid_tokens_are_rejected(client, make):
    register_and_login(client, "forge-target@test.com") if _user("forge-target@test.com") is None else None
    uid = _user("forge-target@test.com").id
    token = make(uid)
    for path in STRICT_GETS:
        r = client.get(path, headers=auth(token))
        assert r.status_code == 401, path
        assert r.json()["detail"] == "Could not validate credentials"  # generic, no reason leaked
    assert client.get("/api/v1/bookings/host", headers=auth(token)).status_code == 401


def test_missing_token_still_rejected_on_strict_endpoints(client):
    for path in STRICT_GETS:
        assert client.get(path).status_code == 401, path


# ------------------------------------------------------------------ guest / host / admin flows


def test_guest_host_admin_end_to_end_still_work(client):
    from app.cli import create_admin

    # Admin (created via the protected CLI) approves a new host.
    create_admin("flow-admin@test.com", "Flow Admin", "adminpass99")
    admin = client.post(LOGIN, json={"email": "flow-admin@test.com", "password": "adminpass99"}).json()["access_token"]
    client.post("/api/v1/auth/register", json={"full_name": "Hosty", "email": "flow-host@test.com",
                                               "password": "hostpass99", "role": "host"})
    host_id = _user("flow-host@test.com").id
    assert client.put(f"/api/v1/admin/approve-host/{host_id}", headers=auth(admin)).status_code == 200

    # Host logs in and lists a property.
    host = client.post(LOGIN, json={"email": "flow-host@test.com", "password": "hostpass99"}).json()["access_token"]
    pid = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host)).json()["property_id"]

    # Guest books it, sees it in their bookings, and leaves a review.
    guest = register_and_login(client, "flow-guest@test.com")
    r = client.post("/api/v1/bookings/", json=_booking(pid), headers=auth(guest))
    assert r.status_code == 201, r.text
    booking_id = r.json()["booking"]["id"]
    assert any(b["property_id"] == pid for b in client.get("/api/v1/bookings/my", headers=auth(guest)).json())
    assert client.post(f"/api/v1/properties/{pid}/reviews", json={"rating": 5, "comment": "Great"},
                       headers=auth(guest)).status_code == 201

    # Host sees the booking, confirms it, and sees the review and notifications.
    assert any(b["id"] == booking_id for b in client.get("/api/v1/bookings/host", headers=auth(host)).json())
    assert client.post(f"/api/v1/bookings/{booking_id}/confirm", headers=auth(host)).status_code == 200
    reviews = client.get("/api/v1/properties/host/reviews", headers=auth(host))
    assert reviews.status_code == 200 and "Great" in reviews.text
    assert client.get("/api/v1/properties/host/reviews", headers=auth(guest)).status_code == 403
    assert client.get("/api/v1/notifications/", headers=auth(host)).status_code == 200

    # Guest cannot use admin or host-only endpoints; host's old token is revoked after a password change.
    assert client.get("/api/v1/admin/pending-hosts", headers=auth(guest)).status_code == 403
    assert client.post(f"/api/v1/bookings/{booking_id}/confirm", headers=auth(guest)).status_code == 403
    new_host = _change(client, host, "hostpass99", "hostpass100").json()["access_token"]
    assert client.get("/api/v1/bookings/host", headers=auth(host)).status_code == 401
    assert client.get("/api/v1/properties/host/reviews", headers=auth(host)).status_code == 401
    assert client.get("/api/v1/properties/my-properties", headers=auth(new_host)).status_code == 200
    assert client.get("/api/v1/properties/host/reviews", headers=auth(new_host)).status_code == 200


# Previously xfail: booking creation crashed (missing property_city in BookingCreate). Fixed.
def test_guest_can_create_booking(client):
    from conftest import make_approved_host

    host = make_approved_host(client, "xf-host@test.com")
    pid = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host)).json()["property_id"]
    guest = register_and_login(client, "xf-guest@test.com")
    payload = dict(_booking(pid), property_title="Test Flat", property_city="Lahore")  # as Checkout.jsx sends
    r = client.post("/api/v1/bookings/", json=payload, headers=auth(guest))
    assert r.status_code == 201


# Previously xfail: logged-in hosts got 500 (Property.owner_id does not exist). Fixed.
def test_logged_in_host_can_list_their_bookings(client):
    from conftest import make_approved_host

    host = make_approved_host(client, "xf-hostlist@test.com")
    assert client.get("/api/v1/bookings/host", headers=auth(host)).status_code == 200
