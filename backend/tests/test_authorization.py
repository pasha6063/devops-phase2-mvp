"""Regression tests: checkout account ownership and property authorization."""

import json

import pytest

from conftest import PROPERTY_FORM, auth, make_approved_host, register_and_login

LOGIN = "/api/v1/auth/login"


def _user(email):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        return db.query(User).filter(User.email == email).first()
    finally:
        db.close()


def _booking_row(booking_id):
    from app.db.session import SessionLocal
    from app.models.booking import Booking

    db = SessionLocal()
    try:
        return db.query(Booking).filter(Booking.id == booking_id).first()
    finally:
        db.close()


def _property_row(property_id):
    from app.db.session import SessionLocal
    from app.models.property import Property

    db = SessionLocal()
    try:
        return db.query(Property).filter(Property.id == property_id).first()
    finally:
        db.close()


def _checkout(property_id, email, name="Contact Person"):
    return {
        "property_id": property_id, "property_title": "Auth Flat", "property_city": "Lahore",
        "check_in": "2027-03-01", "check_out": "2027-03-03", "nights_count": 2,
        "guests_count": 1, "total_amount": 9000,
        "primary_guest": {"full_name": name, "email": email, "phone": "03000000000",
                          "address": "Lahore"},
    }


@pytest.fixture(scope="module")
def setup(client):
    from app.cli import create_admin

    host = make_approved_host(client, "az-host@test.com")
    other_host = make_approved_host(client, "az-other-host@test.com")
    prop = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host)).json()["property_id"]
    victim = register_and_login(client, "az-victim@test.com")
    attacker = register_and_login(client, "az-attacker@test.com")
    create_admin("az-admin@test.com", "Auth Admin", "adminpass99")
    admin = client.post(LOGIN, json={"email": "az-admin@test.com", "password": "adminpass99"}).json()["access_token"]
    return {"host": host, "other_host": other_host, "prop": prop,
            "victim": victim, "attacker": attacker, "admin": admin}


def _my_booking_ids(client, token):
    r = client.get("/api/v1/bookings/my", headers=auth(token))
    assert r.status_code == 200
    return {b["id"] for b in r.json()}


# ================================================================== 1. checkout ownership


def test_anonymous_checkout_still_works(client, setup):
    r = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], "walk-in@example.com", "Walk In"))
    assert r.status_code == 201, r.text
    row = _booking_row(r.json()["booking"]["id"])
    assert row.guest_id is None
    contact = json.loads(row.primary_guest_json)
    assert contact["email"] == "walk-in@example.com" and contact["full_name"] == "Walk In"


def test_anonymous_checkout_with_existing_users_email_is_not_linked(client, setup):
    r = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], "az-victim@test.com"))
    assert r.status_code == 201
    bid = r.json()["booking"]["id"]
    row = _booking_row(bid)
    assert row.guest_id is None                                       # not attached to the account
    assert json.loads(row.primary_guest_json)["email"] == "az-victim@test.com"  # kept as contact info
    assert bid not in _my_booking_ids(client, setup["victim"])        # not shown in the victim's account


@pytest.mark.parametrize("variant", ["AZ-VICTIM@test.com", "  az-victim@test.com  ", "Az-Victim@Test.Com"])
def test_email_case_or_spacing_tricks_do_not_link_either(client, setup, variant):
    r = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], variant))
    assert r.status_code == 201
    assert _booking_row(r.json()["booking"]["id"]).guest_id is None


def test_status_updates_on_anonymous_bookings_do_not_notify_the_email_owner(client, setup):
    bid = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], "az-victim@test.com")).json()["booking"]["id"]
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(setup["host"])).status_code == 200
    notes = client.get("/api/v1/notifications/", headers=auth(setup["victim"])).json()
    assert bid not in {n.get("booking_id") for n in notes}


def test_authenticated_checkout_is_linked_to_the_logged_in_user(client, setup):
    r = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], "az-victim@test.com"),
                    headers=auth(setup["victim"]))
    assert r.status_code == 201
    bid = r.json()["booking"]["id"]
    assert _booking_row(bid).guest_id == _user("az-victim@test.com").id
    assert bid in _my_booking_ids(client, setup["victim"])


def test_user_cannot_create_bookings_on_another_users_account(client, setup):
    """Logged in as the attacker but typing the victim's email: the booking is the attacker's."""
    r = client.post("/api/v1/bookings/", json=_checkout(setup["prop"], "az-victim@test.com"),
                    headers=auth(setup["attacker"]))
    assert r.status_code == 201
    bid = r.json()["booking"]["id"]
    assert _booking_row(bid).guest_id == _user("az-attacker@test.com").id
    assert bid in _my_booking_ids(client, setup["attacker"])
    assert bid not in _my_booking_ids(client, setup["victim"])


def test_client_cannot_choose_guest_id(client, setup):
    victim_id = _user("az-victim@test.com").id
    body = dict(_checkout(setup["prop"], "x@example.com"), guest_id=victim_id, user_id=victim_id)
    r = client.post("/api/v1/bookings/", json=body)                       # anonymous
    assert _booking_row(r.json()["booking"]["id"]).guest_id is None
    r = client.post("/api/v1/bookings/", json=body, headers=auth(setup["attacker"]))
    assert _booking_row(r.json()["booking"]["id"]).guest_id == _user("az-attacker@test.com").id


# ================================================================== 2. property authorization


def test_create_property_requires_login(client):
    assert client.post("/api/v1/properties/", data=PROPERTY_FORM).status_code == 401


def test_guest_cannot_create_property(client, setup):
    r = client.post("/api/v1/properties/", data=dict(PROPERTY_FORM, title="Guest Listing"),
                    headers=auth(setup["victim"]))
    assert r.status_code == 403
    titles = [p["title"] for p in client.get("/api/v1/properties/").json()]
    assert "Guest Listing" not in titles


def test_host_and_admin_can_create_property(client, setup):
    for who in ("host", "admin"):
        r = client.post("/api/v1/properties/", data=dict(PROPERTY_FORM, title=f"{who} listing"),
                        headers=auth(setup[who]))
        assert r.status_code == 201, (who, r.text)


def test_revoked_host_token_cannot_create_property(client):
    host = make_approved_host(client, "az-rotating@test.com", password="hostpass99")
    client.post("/api/v1/auth/change-password",
                json={"current_password": "hostpass99", "new_password": "hostpass100"}, headers=auth(host))
    assert client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host)).status_code == 401


@pytest.mark.parametrize("who,expected", [
    (None, 401), ("victim", 403), ("other_host", 403), ("admin", 403), ("host", 200),
])
def test_update_property_authorization(client, setup, who, expected):
    headers = auth(setup[who]) if who else {}
    r = client.put(f"/api/v1/properties/{setup['prop']}", data={"title": f"Edited by {who}"}, headers=headers)
    assert r.status_code == expected
    title = _property_row(setup["prop"]).title
    assert (title == f"Edited by {who}") == (expected == 200)


@pytest.mark.parametrize("who,expected", [
    (None, 401), ("victim", 403), ("other_host", 403), ("admin", 403),
])
def test_only_owner_can_delete_property(client, setup, who, expected):
    headers = auth(setup[who]) if who else {}
    assert client.delete(f"/api/v1/properties/{setup['prop']}", headers=headers).status_code == expected
    assert _property_row(setup["prop"]) is not None  # still there


def test_owner_can_delete_their_property(client, setup):
    pid = client.post("/api/v1/properties/", data=dict(PROPERTY_FORM, title="To Delete"),
                      headers=auth(setup["host"])).json()["property_id"]
    assert client.delete(f"/api/v1/properties/{pid}", headers=auth(setup["host"])).status_code == 200
    assert _property_row(pid) is None


def test_admin_manages_own_listings_only(client, setup):
    """Existing design: admins are owner-only for property edits, like hosts."""
    pid = client.post("/api/v1/properties/", data=dict(PROPERTY_FORM, title="Admin Own"),
                      headers=auth(setup["admin"])).json()["property_id"]
    assert client.put(f"/api/v1/properties/{pid}", data={"title": "Admin Edit"},
                      headers=auth(setup["admin"])).status_code == 200
    assert client.delete(f"/api/v1/properties/{pid}", headers=auth(setup["admin"])).status_code == 200


def test_unknown_property_returns_404(client, setup):
    assert client.put("/api/v1/properties/999999", data={"title": "x"},
                      headers=auth(setup["host"])).status_code == 404
    assert client.delete("/api/v1/properties/999999", headers=auth(setup["host"])).status_code == 404


def test_guest_cannot_edit_or_delete_a_legacy_guest_owned_listing(client):
    """Listings created by guests before this rule may exist; guests still can't manage them."""
    from app.db.session import SessionLocal
    from app.models.property import Property

    guest = register_and_login(client, "az-legacy-guest@test.com")
    db = SessionLocal()
    legacy = Property(title="Legacy", description="x", property_type="Apartment", city="Lahore",
                      address="x", price_per_night=1, max_guests=1, bedrooms=1, beds=1, bathrooms=1,
                      host_id=_user("az-legacy-guest@test.com").id)
    db.add(legacy)
    db.commit()
    pid = legacy.id
    db.close()
    assert client.put(f"/api/v1/properties/{pid}", data={"title": "x"}, headers=auth(guest)).status_code == 403
    assert client.delete(f"/api/v1/properties/{pid}", headers=auth(guest)).status_code == 403
    assert _property_row(pid).title == "Legacy"


def test_public_property_browsing_is_unchanged(client, setup):
    assert client.get("/api/v1/properties/").status_code == 200
    assert client.get(f"/api/v1/properties/{setup['prop']}").status_code == 200
