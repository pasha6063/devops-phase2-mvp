import json
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

# Shared token validation (token version checked; bad tokens -> 401, no token -> anonymous)
from app.api.deps import (
    get_current_user,
    get_optional_current_user,
    require_host_or_admin,
)
from app.db.session import get_db
from app.models.booking import Booking
from app.models.notification import Notification
from app.models.property import Property
from app.models.user import User
from app.schemas.booking_schema import BookingCreate

router = APIRouter()

class BookingStatusUpdate(BaseModel):
    status: str


def _extract_first_photo(property_obj: Optional[Property]) -> Optional[str]:
    if not property_obj:
        return None
    for attr in ("photos", "image", "property_image"):
        val = getattr(property_obj, attr, None)
        if isinstance(val, str) and val.strip():
            return val.split(",")[0].strip()
    return None


def _parse_date_safe(date_str: Optional[str]):
    if not date_str:
        return None
    cleaned = date_str.strip()[:19]
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    return None


def _compute_live_step_and_status(booking: Booking):
    raw_status = str(getattr(booking, "status", "") or "")
    if "cancel" in raw_status.lower() or "reject" in raw_status.lower():
        return 3, "Cancelled"

    today = datetime.utcnow().date()
    check_in_date = _parse_date_safe(booking.check_in)
    check_out_date = _parse_date_safe(booking.check_out)

    if not bool(getattr(booking, "host_confirmed", False)):
        return 3, "Pending Host Confirmation"

    if check_out_date and today > check_out_date:
        return 5, "Completed"

    if check_in_date and today >= check_in_date:
        return 5, "Move-In Active"

    return 4, "Host Confirmed"


def _resolve_host_id(property_obj: Optional[Property]) -> Optional[int]:
    # A property's owner is Property.host_id (the model has no owner_id/user_id).
    if not property_obj or property_obj.host_id is None:
        return None
    return int(property_obj.host_id)


# Host-only check is shared with properties.py (see app/api/deps.py).
_require_host_or_admin = require_host_or_admin


def _parse_json_safe(raw_str: Optional[str], default):
    if not raw_str:
        return default
    try:
        return json.loads(raw_str)
    except Exception:
        return default


def _format_booking_item(
    booking: Booking, prop: Optional[Property], fallback_primary: Optional[dict] = None
):
    step_num, live_status = _compute_live_step_and_status(booking)
    photo_val = _extract_first_photo(prop)
    primary = _parse_json_safe(getattr(booking, "primary_guest_json", None), {}) or {}
    if not primary and isinstance(fallback_primary, dict):
        primary = fallback_primary

    accompanying = _parse_json_safe(
        getattr(booking, "accompanying_guests_json", None), []
    )
    if not isinstance(accompanying, list):
        accompanying = []

    emergency = _parse_json_safe(getattr(booking, "emergency_contact_json", None), {})
    if not isinstance(emergency, dict):
        emergency = {}

    cnic_val = (
        primary.get("cnic_or_passport")
        or primary.get("cnicOrPassport")
        or primary.get("cnic")
        or next(
            (
                m.get("cnic_or_passport") or m.get("cnicOrPassport") or m.get("cnic")
                for m in accompanying
                if isinstance(m, dict)
                and (
                    m.get("cnic_or_passport")
                    or m.get("cnicOrPassport")
                    or m.get("cnic")
                )
            ),
            "",
        )
        or "Not Provided"
    )

    prop_title = (
        prop.title
        if prop and getattr(prop, "title", None)
        else (primary.get("property_title") or "Property Stay")
    )
    city_val = (
        prop.city
        if prop and getattr(prop, "city", None)
        else (
            prop.address
            if prop and getattr(prop, "address", None)
            else (primary.get("city") or "Not Specified")
        )
    )

    return {
        "id": booking.id,
        "property_id": booking.property_id,
        "guest_id": booking.guest_id,
        "propertyTitle": prop_title,
        "propertyCity": city_val,
        "city": city_val,
        "location": getattr(prop, "address", None) or city_val,
        "property_image": photo_val,
        "guestName": primary.get("full_name") or primary.get("name") or "Guest",
        "guestEmail": primary.get("email") or "Email Not Provided",
        "guestPhone": primary.get("phone") or "Phone Not Provided",
        "cnicOrPassport": cnic_val,
        "emergencyName": emergency.get("name") or "",
        "emergencyRelation": emergency.get("relation") or "",
        "emergencyPhone": emergency.get("phone") or "",
        "check_in": booking.check_in,
        "check_out": booking.check_out,
        "nights_count": getattr(booking, "nights_count", 1) or 1,
        "guests_count": getattr(booking, "guests_count", 1) or 1,
        "group_type": getattr(booking, "group_type", None) or "Solo Stay",
        "total_amount": booking.total_amount,
        "payment_method": getattr(booking, "payment_method", None)
        or "Credit / Debit Card",
        "payment_status": getattr(booking, "payment_status", None) or "Paid",
        "host_confirmed": bool(getattr(booking, "host_confirmed", False)),
        "status": live_status,
        "current_step": step_num,
        "created_at": (
            booking.created_at.isoformat()
            if getattr(booking, "created_at", None)
            else None
        ),
    }


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_booking(
    booking_data: BookingCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    valid_property_id = None
    property_obj = None

    if booking_data.property_id:
        property_obj = (
            db.query(Property).filter(Property.id == booking_data.property_id).first()
        )
        if property_obj:
            valid_property_id = property_obj.id

    if not property_obj and booking_data.property_title:
        property_obj = (
            db.query(Property)
            .filter(Property.title == booking_data.property_title.strip())
            .first()
        )
        if property_obj:
            valid_property_id = property_obj.id

    # A booking belongs to an account ONLY when that account is logged in.
    # Anonymous checkout stays allowed, but the email typed into the form is
    # stored purely as contact details (primary_guest_json) and is never used
    # to link the booking to an existing account.
    resolved_guest_id = current_user.id if current_user else None

    primary_dict = (
        booking_data.primary_guest.model_dump() if booking_data.primary_guest else {}
    )
    if booking_data.property_title:
        primary_dict["property_title"] = booking_data.property_title
    # Prefer the real property's city; fall back to what the client sent.
    city = (
        (property_obj.city if property_obj else None)
        or booking_data.property_city
        or booking_data.location
    )
    if city:
        primary_dict["city"] = city

    new_booking = Booking(
        property_id=valid_property_id,
        guest_id=resolved_guest_id,
        check_in=booking_data.check_in,
        check_out=booking_data.check_out,
        nights_count=booking_data.nights_count or 1,
        guests_count=booking_data.guests_count or 1,
        group_type=booking_data.group_type or "Solo Stay",
        total_amount=booking_data.total_amount,
        payment_method=booking_data.payment_method or "Credit / Debit Card",
        payment_status=booking_data.payment_status or "Paid",
        host_confirmed=False,
        status="Pending Host Confirmation",
        current_step=3,
        primary_guest_json=json.dumps(primary_dict) if primary_dict else None,
        accompanying_guests_json=json.dumps(
            [g.model_dump() for g in booking_data.accompanying_guests]
        ),
        emergency_contact_json=(
            json.dumps(booking_data.emergency_contact.model_dump())
            if booking_data.emergency_contact
            else None
        ),
        marriage_certificate_name=booking_data.marriage_certificate_name,
    )

    db.add(new_booking)
    db.commit()
    db.refresh(new_booking)

    host_user_id = _resolve_host_id(property_obj)
    if host_user_id:
        prop_name = (
            property_obj.title
            if property_obj and getattr(property_obj, "title", None)
            else (booking_data.property_title or "Property Stay")
        )
        guest_label = (
            booking_data.primary_guest.full_name
            if booking_data.primary_guest and booking_data.primary_guest.full_name
            else (current_user.full_name if current_user else "Guest")
        )
        notif = Notification(
            user_id=host_user_id,
            booking_id=new_booking.id,
            title="New Payment Received — Confirmation Required",
            message=(
                f"{guest_label} paid Rs. {int(new_booking.total_amount):,} for "
                f"{prop_name} ({new_booking.check_in} → {new_booking.check_out}). "
                f"Please confirm to unlock keys & move-in."
            ),
            notif_type="booking_confirmation",
            is_read=False,
            action_status="pending",
        )
        db.add(notif)
        db.commit()

    formatted_booking = _format_booking_item(
        new_booking, property_obj, fallback_primary=primary_dict
    )

    return {
        "message": "Booking saved & sent to host for confirmation!",
        "booking": formatted_booking,
    }


@router.get("/host")
def get_host_bookings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),  # login required
):
    _require_host_or_admin(current_user)

    if current_user.role == "admin":
        # Admins keep their existing overview of every booking.
        query = db.query(Booking, Property).outerjoin(
            Property, Booking.property_id == Property.id
        )
    else:
        # Hosts: only bookings for properties they own (Booking -> Property.host_id).
        query = (
            db.query(Booking, Property)
            .join(Property, Booking.property_id == Property.id)
            .filter(Property.host_id == current_user.id)
        )

    rows = query.order_by(Booking.id.desc()).all()
    return [_format_booking_item(booking, prop) for booking, prop in rows]


@router.get("/my")
def get_my_bookings(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to view personal bookings.",
        )

    rows = (
        db.query(Booking, Property)
        .outerjoin(Property, Booking.property_id == Property.id)
        .filter(Booking.guest_id == current_user.id)
        .order_by(Booking.id.desc())
        .all()
    )

    return [_format_booking_item(booking, prop) for booking, prop in rows]


@router.patch("/{booking_id}/status")
def update_booking_status(
    booking_id: int,
    payload: BookingStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),  # login required
):
    _require_host_or_admin(current_user)

    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    # Admins may update any booking. A host may only update bookings for a
    # property they own; bookings without a property have no host.
    if current_user.role != "admin":
        prop = (
            db.query(Property).filter(Property.id == booking.property_id).first()
            if booking.property_id
            else None
        )
        if _resolve_host_id(prop) != current_user.id:
            raise HTTPException(
                status_code=403, detail="Not authorized to update this booking"
            )

    requested = (payload.status or "").strip().lower()
    if requested in ("confirmed", "confirm", "approved", "approve"):
        booking.host_confirmed = True
        step_num, live_status = _compute_live_step_and_status(booking)
        booking.status = live_status
        booking.current_step = step_num
        action_val = "confirmed"
    elif requested in ("cancelled", "cancel", "rejected", "reject"):
        booking.host_confirmed = False
        booking.status = "Cancelled"
        booking.current_step = 3
        action_val = "cancelled"
    elif requested in ("completed", "complete"):
        booking.host_confirmed = True
        booking.status = "Completed"
        booking.current_step = 5
        action_val = "completed"
    else:
        booking.host_confirmed = False
        booking.status = "Pending Host Confirmation"
        booking.current_step = 3
        action_val = "pending"

    related_notifs = (
        db.query(Notification).filter(Notification.booking_id == booking.id).all()
    )
    for n in related_notifs:
        n.action_status = action_val
        n.is_read = True

    if booking.guest_id and action_val in ("confirmed", "cancelled"):
        db.add(
            Notification(
                user_id=booking.guest_id,
                booking_id=booking.id,
                title=(
                    "Host Confirmed Your Booking"
                    if action_val == "confirmed"
                    else "Booking Update From Host"
                ),
                message=(
                    f"Your booking #{booking.id} is confirmed by the host."
                    if action_val == "confirmed"
                    else f"Your booking #{booking.id} status was updated to {booking.status}."
                ),
                notif_type="booking_confirmed_guest",
                is_read=False,
                action_status=action_val,
            )
        )

    db.commit()
    db.refresh(booking)

    return {
        "message": f"Booking status updated to {booking.status}",
        "booking_id": booking.id,
        "host_confirmed": booking.host_confirmed,
        "status": booking.status,
        "current_step": booking.current_step,
    }


@router.post("/{booking_id}/confirm")
def confirm_booking_by_host(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),  # login required
):
    # Same permission checks as the status endpoint (host-owner or admin).
    return update_booking_status(
        booking_id=booking_id,
        payload=BookingStatusUpdate(status="confirmed"),
        db=db,
        current_user=current_user,
    )
