"""Property deletion rules (run against SQLite by default and against MariaDB/MySQL
with RENTIQ_TEST_DATABASE_URL, where foreign keys are enforced)."""

import pytest
from sqlalchemy.exc import IntegrityError

from conftest import PROPERTY_FORM, auth, make_approved_host, register_and_login


def _db():
    from app.db.session import SessionLocal

    return SessionLocal()


def _property_exists(pid):
    from app.models.property import Property

    db = _db()
    try:
        return db.query(Property).filter(Property.id == pid).first() is not None
    finally:
        db.close()


def _booking_snapshot(bid):
    """Every column of a booking row, to prove it is untouched."""
    from app.models.booking import Booking

    db = _db()
    try:
        row = db.query(Booking).filter(Booking.id == bid).first()
        return {c.name: getattr(row, c.name) for c in Booking.__table__.columns}
    finally:
        db.close()


def _review_snapshot(rid):
    from app.models.review import Review

    db = _db()
    try:
        row = db.query(Review).filter(Review.id == rid).first()
        return {c.name: getattr(row, c.name) for c in Review.__table__.columns}
    finally:
        db.close()


def _new_property(client, host, title):
    r = client.post("/api/v1/properties/", data=dict(PROPERTY_FORM, title=title), headers=auth(host))
    assert r.status_code == 201, r.text
    return r.json()["property_id"]


def _book(client, guest, pid):
    r = client.post("/api/v1/bookings/", headers=auth(guest), json={
        "property_id": pid, "check_in": "2027-05-01", "check_out": "2027-05-03",
        "nights_count": 2, "total_amount": 8000})
    assert r.status_code == 201, r.text
    return r.json()["booking"]["id"]


def _review(client, guest, pid):
    r = client.post(f"/api/v1/properties/{pid}/reviews", json={"rating": 4, "comment": "Nice"},
                    headers=auth(guest))
    assert r.status_code == 201, r.text
    return r.json()["review"]["id"] if "review" in r.json() else r.json()["id"]


@pytest.fixture(scope="module")
def actors(client):
    return {
        "host": make_approved_host(client, "del-host@test.com"),
        "other_host": make_approved_host(client, "del-other@test.com"),
        "guest": register_and_login(client, "del-guest@test.com"),
    }


def test_owner_can_delete_property_without_bookings(client, actors):
    pid = _new_property(client, actors["host"], "Empty Flat")
    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"]))
    assert r.status_code == 200 and r.json() == {"message": "Property deleted successfully"}
    assert not _property_exists(pid)
    assert client.get(f"/api/v1/properties/{pid}").status_code == 404


def test_property_with_bookings_returns_409_and_keeps_everything(client, actors):
    pid = _new_property(client, actors["host"], "Booked Flat")
    b1, b2 = _book(client, actors["guest"], pid), _book(client, actors["guest"], pid)
    before = {b: _booking_snapshot(b) for b in (b1, b2)}

    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"]))
    assert r.status_code == 409
    detail = r.json()["detail"]
    assert "can't be deleted" in detail and "bookings" in detail and "deactivate" in detail
    assert "IntegrityError" not in r.text and "foreign key" not in r.text.lower()

    assert _property_exists(pid)
    assert {b: _booking_snapshot(b) for b in (b1, b2)} == before   # booking rows untouched
    ids = {x["id"] for x in client.get("/api/v1/bookings/host", headers=auth(actors["host"])).json()}
    assert {b1, b2} <= ids


def test_cancelled_bookings_still_block_deletion(client, actors):
    """Booking history is kept even when cancelled, so the property can't be removed."""
    pid = _new_property(client, actors["host"], "Cancelled Flat")
    bid = _book(client, actors["guest"], pid)
    client.patch(f"/api/v1/bookings/{bid}/status", json={"status": "Cancelled"}, headers=auth(actors["host"]))
    assert client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"])).status_code == 409
    assert _booking_snapshot(bid)["status"] == "Cancelled"


def test_property_with_reviews_only_returns_409(client, actors):
    pid = _new_property(client, actors["host"], "Reviewed Flat")
    _review(client, actors["guest"], pid)
    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"]))
    assert r.status_code == 409 and "reviews" in r.json()["detail"]
    assert _property_exists(pid)
    reviews = client.get(f"/api/v1/properties/{pid}/reviews").json()
    assert any("Nice" in str(rv) for rv in (reviews if isinstance(reviews, list) else [reviews]))


def test_property_with_bookings_and_reviews_names_both(client, actors):
    pid = _new_property(client, actors["host"], "Busy Flat")
    _book(client, actors["guest"], pid)
    _review(client, actors["guest"], pid)
    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"]))
    assert r.status_code == 409 and "bookings and reviews" in r.json()["detail"]


def test_deactivating_is_the_working_alternative(client, actors):
    pid = _new_property(client, actors["host"], "Retire Me")
    _book(client, actors["guest"], pid)
    r = client.put(f"/api/v1/properties/{pid}", data={"is_active": "false"}, headers=auth(actors["host"]))
    assert r.status_code == 200
    assert client.get(f"/api/v1/properties/{pid}").json()["is_active"] in (False, 0)


@pytest.mark.parametrize("who,expected", [("other_host", 403), ("guest", 403), (None, 401)])
def test_non_owners_cannot_delete(client, actors, who, expected):
    pid = _new_property(client, actors["host"], f"Mine {who}")
    headers = auth(actors[who]) if who else {}
    assert client.delete(f"/api/v1/properties/{pid}", headers=headers).status_code == expected
    assert _property_exists(pid)


def test_other_host_gets_403_not_409_on_a_booked_property(client, actors):
    """Ownership is checked before the booking check, so nothing about bookings leaks."""
    pid = _new_property(client, actors["host"], "Private Booked")
    _book(client, actors["guest"], pid)
    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["other_host"]))
    assert r.status_code == 403 and "booking" not in r.text


def test_race_with_new_booking_returns_409_not_500(client, actors, monkeypatch):
    """If a booking appears between the check and the delete, the DB refuses; we return 409."""
    from sqlalchemy.orm import Session

    pid = _new_property(client, actors["host"], "Race Flat")
    real_commit = Session.commit

    def failing_commit(self):
        if any(getattr(o, "id", None) == pid for o in self.deleted):
            raise IntegrityError("DELETE FROM properties", {}, Exception("fk violation"))
        return real_commit(self)

    monkeypatch.setattr(Session, "commit", failing_commit)
    r = client.delete(f"/api/v1/properties/{pid}", headers=auth(actors["host"]))
    monkeypatch.undo()
    assert r.status_code == 409 and "fk violation" not in r.text
    assert _property_exists(pid)


def test_database_actually_enforces_the_booking_link():
    """On MySQL/MariaDB the foreign key itself refuses an orphaning delete (skipped on SQLite)."""
    from app.db.session import engine

    if engine.dialect.name != "mysql":
        pytest.skip("SQLite test DB does not enforce foreign keys; run with RENTIQ_TEST_DATABASE_URL")
    from sqlalchemy import text

    with engine.connect() as conn:
        pid = conn.execute(text("SELECT property_id FROM bookings WHERE property_id IS NOT NULL LIMIT 1")).scalar()
        assert pid is not None
        with pytest.raises(IntegrityError) as exc:
            conn.execute(text("DELETE FROM properties WHERE id = :p"), {"p": pid})
        assert "1451" in str(exc.value)
        conn.rollback()
