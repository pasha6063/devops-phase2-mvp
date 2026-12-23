"""Booking access-control and creation tests."""

import json

import pytest

from conftest import PROPERTY_FORM, auth, make_approved_host, register_and_login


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


def _make_property(client, host_token, title="Test Flat", city="Lahore"):
    form = dict(PROPERTY_FORM, title=title, city=city)
    r = client.post("/api/v1/properties/", data=form, headers=auth(host_token))
    assert r.status_code == 201, r.text
    return r.json()["property_id"]


def _checkout_payload(property_id, **extra):
    """The shape the real Checkout.jsx page sends."""
    payload = {
        "property_id": property_id,
        "property_title": "Test Flat",
        "property_city": "Lahore",
        "location": "Lahore",
        "check_in": "2027-02-01",
        "check_out": "2027-02-04",
        "nights_count": 3,
        "guests_count": 2,
        "group_type": "Family",
        "total_amount": 15000,
        "payment_method": "Credit / Debit Card",
        "payment_status": "Paid",
        "primary_guest": {"full_name": "Ali Khan", "email": "ali@test.com",
                          "phone": "03001234567", "address": "Lahore"},
        "accompanying_guests": [{"name": "Sara", "relation": "Spouse", "cnic_or_passport": "123"}],
        "emergency_contact": {"name": "Omar", "relation": "Brother", "phone": "03007654321"},
    }
    payload.update(extra)
    return payload


@pytest.fixture(scope="module")
def world(client):
    """Two approved hosts with one property each, one booking on each, a guest and an admin."""
    from app.cli import create_admin

    host_a = make_approved_host(client, "bk-host-a@test.com")
    host_b = make_approved_host(client, "bk-host-b@test.com")
    prop_a = _make_property(client, host_a, title="A House", city="Lahore")
    prop_b = _make_property(client, host_b, title="B House", city="Karachi")
    guest = register_and_login(client, "bk-guest@test.com")

    booking_a = client.post("/api/v1/bookings/", json=_checkout_payload(prop_a), headers=auth(guest))
    booking_b = client.post("/api/v1/bookings/", json=_checkout_payload(prop_b), headers=auth(guest))
    assert booking_a.status_code == 201, booking_a.text
    assert booking_b.status_code == 201, booking_b.text

    create_admin("bk-admin@test.com", "Booking Admin", "adminpass99")
    admin = client.post("/api/v1/auth/login",
                        json={"email": "bk-admin@test.com", "password": "adminpass99"}).json()["access_token"]
    return {
        "host_a": host_a, "host_b": host_b, "guest": guest, "admin": admin,
        "prop_a": prop_a, "prop_b": prop_b,
        "booking_a": booking_a.json()["booking"]["id"],
        "booking_b": booking_b.json()["booking"]["id"],
    }


# ------------------------------------------------------------------ booking creation


def test_booking_creation_with_checkout_payload(client, world):
    row = _booking_row(world["booking_a"])
    assert row.property_id == world["prop_a"]
    assert row.guest_id == _user("bk-guest@test.com").id
    assert row.status == "Pending Host Confirmation" and row.host_confirmed is False
    primary = json.loads(row.primary_guest_json)
    assert primary["full_name"] == "Ali Khan"
    assert primary["city"] == "Lahore"           # property_city now stored correctly
    assert primary["property_title"] == "Test Flat"


def test_booking_city_comes_from_the_real_property(client, world):
    r = client.post("/api/v1/bookings/",
                    json=_checkout_payload(world["prop_b"], property_city="Wrong City"),
                    headers=auth(world["guest"]))
    assert r.status_code == 201
    primary = json.loads(_booking_row(r.json()["booking"]["id"]).primary_guest_json)
    assert primary["city"] == "Karachi"  # Property.city wins over client-sent value


def test_booking_without_property_city_still_works(client, world):
    payload = _checkout_payload(world["prop_a"])
    payload.pop("property_city")
    assert client.post("/api/v1/bookings/", json=payload, headers=auth(world["guest"])).status_code == 201


def test_anonymous_checkout_still_works(client, world):
    """Existing behaviour: guests may check out without logging in."""
    r = client.post("/api/v1/bookings/", json=_checkout_payload(world["prop_a"]))
    assert r.status_code == 201


def test_booking_notifies_the_owning_host_only(client, world):
    a = client.get("/api/v1/notifications/", headers=auth(world["host_a"])).json()
    b = client.get("/api/v1/notifications/", headers=auth(world["host_b"])).json()
    a_ids = {n.get("booking_id") for n in a}
    b_ids = {n.get("booking_id") for n in b}
    assert world["booking_a"] in a_ids and world["booking_a"] not in b_ids
    assert world["booking_b"] in b_ids and world["booking_b"] not in a_ids


def test_guest_sees_own_bookings(client, world):
    ids = {b["id"] for b in client.get("/api/v1/bookings/my", headers=auth(world["guest"])).json()}
    assert {world["booking_a"], world["booking_b"]} <= ids


# ------------------------------------------------------------------ anonymous access


@pytest.mark.parametrize("method,path,body", [
    ("get", "/api/v1/bookings/host", None),
    ("get", "/api/v1/bookings/my", None),
    ("patch", "/api/v1/bookings/{a}/status", {"status": "Cancelled"}),
    ("post", "/api/v1/bookings/{a}/confirm", None),
])
def test_anonymous_users_cannot_use_protected_booking_endpoints(client, world, method, path, body):
    url = path.format(a=world["booking_a"])
    r = getattr(client, method)(url, json=body) if body else getattr(client, method)(url)
    assert r.status_code == 401
    # Nothing leaked and nothing changed.
    assert "Ali Khan" not in r.text and "ali@test.com" not in r.text
    assert _booking_row(world["booking_a"]).status == "Pending Host Confirmation"


# ------------------------------------------------------------------ host visibility


def test_host_sees_only_their_own_bookings(client, world):
    a = client.get("/api/v1/bookings/host", headers=auth(world["host_a"]))
    b = client.get("/api/v1/bookings/host", headers=auth(world["host_b"]))
    assert a.status_code == 200 and b.status_code == 200
    a_props = {x["property_id"] for x in a.json()}
    b_props = {x["property_id"] for x in b.json()}
    assert a_props == {world["prop_a"]}
    assert b_props == {world["prop_b"]}
    assert world["booking_b"] not in {x["id"] for x in a.json()}


def test_host_without_properties_sees_nothing(client):
    host = make_approved_host(client, "bk-empty-host@test.com")
    r = client.get("/api/v1/bookings/host", headers=auth(host))
    assert r.status_code == 200 and r.json() == []


def test_admin_still_sees_all_bookings(client, world):
    ids = {x["id"] for x in client.get("/api/v1/bookings/host", headers=auth(world["admin"])).json()}
    assert {world["booking_a"], world["booking_b"]} <= ids


def test_guest_cannot_list_host_bookings(client, world):
    r = client.get("/api/v1/bookings/host", headers=auth(world["guest"]))
    assert r.status_code == 403
    assert "Ali Khan" not in r.text


# ------------------------------------------------------------------ status / confirm permissions


def test_host_cannot_modify_another_hosts_booking(client, world):
    r = client.patch(f"/api/v1/bookings/{world['booking_b']}/status",
                     json={"status": "Cancelled"}, headers=auth(world["host_a"]))
    assert r.status_code == 403
    r = client.post(f"/api/v1/bookings/{world['booking_b']}/confirm", headers=auth(world["host_a"]))
    assert r.status_code == 403
    row = _booking_row(world["booking_b"])
    assert row.status == "Pending Host Confirmation" and row.host_confirmed is False


@pytest.mark.parametrize("method,path,body", [
    ("patch", "/api/v1/bookings/{a}/status", {"status": "Confirmed"}),
    ("patch", "/api/v1/bookings/{a}/status", {"status": "Cancelled"}),
    ("post", "/api/v1/bookings/{a}/confirm", None),
])
def test_guests_cannot_perform_host_only_actions(client, world, method, path, body):
    url = path.format(a=world["booking_a"])
    kwargs = {"headers": auth(world["guest"])}
    if body:
        kwargs["json"] = body
    assert getattr(client, method)(url, **kwargs).status_code == 403
    assert _booking_row(world["booking_a"]).host_confirmed is False


def test_guest_who_owns_a_legacy_property_still_cannot_confirm(client, world):
    """Guests can no longer list properties, but listings created by guests before
    that rule may still exist in the database. Owning one is still not a host role."""
    from app.db.session import SessionLocal
    from app.models.property import Property

    sneaky = register_and_login(client, "bk-sneaky-guest@test.com")
    db = SessionLocal()
    legacy = Property(title="Sneaky Flat", description="x", property_type="Apartment", city="Lahore",
                      address="x", price_per_night=1, max_guests=1, bedrooms=1, beds=1, bathrooms=1,
                      host_id=_user("bk-sneaky-guest@test.com").id)
    db.add(legacy)
    db.commit()
    prop = legacy.id
    db.close()
    bid = client.post("/api/v1/bookings/", json=_checkout_payload(prop),
                      headers=auth(world["guest"])).json()["booking"]["id"]
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(sneaky)).status_code == 403


def test_unknown_booking_returns_404(client, world):
    r = client.patch("/api/v1/bookings/999999/status", json={"status": "Cancelled"},
                     headers=auth(world["host_a"]))
    assert r.status_code == 404 and r.json() == {"detail": "Booking not found"}


def test_booking_without_property_can_only_be_changed_by_admin(client, world):
    r = client.post("/api/v1/bookings/", json=_checkout_payload(None, property_title="No Such Place"),
                    headers=auth(world["guest"]))
    bid = r.json()["booking"]["id"]
    assert _booking_row(bid).property_id is None
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(world["host_a"])).status_code == 403
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(world["admin"])).status_code == 200


def test_owner_host_status_workflow_still_works(client, world):
    bid = client.post("/api/v1/bookings/", json=_checkout_payload(world["prop_a"]),
                      headers=auth(world["guest"])).json()["booking"]["id"]
    host = auth(world["host_a"])

    r = client.post(f"/api/v1/bookings/{bid}/confirm", headers=host)
    assert r.status_code == 200 and r.json()["host_confirmed"] is True

    r = client.patch(f"/api/v1/bookings/{bid}/status", json={"status": "Completed"}, headers=host)
    assert r.status_code == 200 and r.json()["status"] == "Completed"

    r = client.patch(f"/api/v1/bookings/{bid}/status", json={"status": "Cancelled"}, headers=host)
    assert r.status_code == 200 and r.json()["status"] == "Cancelled"

    # The guest was notified about the confirmation and the cancellation.
    titles = [n["title"] for n in client.get("/api/v1/notifications/", headers=auth(world["guest"])).json()
              if n.get("booking_id") == bid]
    assert "Host Confirmed Your Booking" in titles and "Booking Update From Host" in titles


def test_admin_can_update_any_booking(client, world):
    r = client.patch(f"/api/v1/bookings/{world['booking_b']}/status", json={"status": "Confirmed"},
                     headers=auth(world["admin"]))
    assert r.status_code == 200 and r.json()["host_confirmed"] is True


# ------------------------------------------------------------------ token versions still apply


def test_revoked_host_token_cannot_list_or_modify_bookings(client, world):
    host = make_approved_host(client, "bk-rotating-host@test.com", password="hostpass99")
    prop = _make_property(client, host, title="Rotating Flat")
    bid = client.post("/api/v1/bookings/", json=_checkout_payload(prop),
                      headers=auth(world["guest"])).json()["booking"]["id"]

    new = client.post("/api/v1/auth/change-password",
                      json={"current_password": "hostpass99", "new_password": "hostpass100"},
                      headers=auth(host)).json()["access_token"]

    assert client.get("/api/v1/bookings/host", headers=auth(host)).status_code == 401
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(host)).status_code == 401
    assert _booking_row(bid).host_confirmed is False

    assert bid in {x["id"] for x in client.get("/api/v1/bookings/host", headers=auth(new)).json()}
    assert client.post(f"/api/v1/bookings/{bid}/confirm", headers=auth(new)).status_code == 200
