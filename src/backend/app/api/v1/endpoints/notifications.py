from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

# Shared, strict token validation (same rules as every other router)
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.notification import Notification
from app.models.user import User

router = APIRouter()

# Kept as an alias so the existing route signatures stay unchanged.
get_current_user_optional_or_strict = get_current_user


@router.get("/")
def list_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_optional_or_strict),
):
    items = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.id.desc())
        .all()
    )
    return [
        {
            "id": n.id,
            "booking_id": n.booking_id,
            "title": n.title,
            "message": n.message,
            "notif_type": n.notif_type,
            "is_read": bool(n.is_read),
            "action_status": n.action_status or "pending",
            "created_at": n.created_at.isoformat() if n.created_at else None,
        }
        for n in items
    ]


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_optional_or_strict),
):
    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == current_user.id,
        )
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    return {"message": "Marked as read", "id": notif.id}
