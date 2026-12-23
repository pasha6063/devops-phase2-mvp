from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models.user import User as UserModel
from app.schemas.user_schema import UserRegister, UserLogin, Token, ChangePasswordRequest
from app.core.security import hash_password, verify_password

# Token validation is centralised in app/api/deps.py. get_current_user is
# re-exported here because other routers import it from this module.
from app.api.deps import get_current_user, issue_access_token  # noqa: F401

router = APIRouter()


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_user(user_data: UserRegister, db: Session = Depends(get_db)):
    existing_user = (
        db.query(UserModel).filter(UserModel.email == user_data.email).first()
    )
    if existing_user:
        raise HTTPException(status_code=400, detail="Email pehle se registered hai!")

    hashed_pwd = hash_password(user_data.password)
    # Only "guest" or "host" can reach here (enforced by the schema).
    # Guests are active immediately; hosts still need admin approval.
    is_user_approved = user_data.role == "guest"

    new_user = UserModel(
        full_name=user_data.full_name,
        email=user_data.email,
        hashed_password=hashed_pwd,
        role=user_data.role,
        is_approved=is_user_approved,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    msg = (
        "User successfully registered!"
        if is_user_approved
        else "Host registered successfully! Please wait for admin approval to login."
    )
    return {"message": msg}


@router.post("/login", response_model=Token)
def login_user(user_data: UserLogin, db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.email == user_data.email).first()
    if not user or not verify_password(user_data.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Incorrect email or password")

    if user.role == "host" and not user.is_approved:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your host account is pending admin approval. Please wait until approved.",
        )

    access_token = issue_access_token(user)  # includes the user's token version
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "is_approved": user.is_approved,
        },
    }


# NOTE: the old unauthenticated POST /reset-password endpoint was removed.
# It let anyone set a new password for any account just by knowing the email.
# Password changes now require a logged-in user (see /change-password below).
# Email-based recovery is not implemented in this MVP.


@router.post("/change-password", status_code=status.HTTP_200_OK)
def change_password(
    data: ChangePasswordRequest,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Change the logged-in user's password (requires the current password)."""
    if not verify_password(data.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if verify_password(data.new_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )

    current_user.hashed_password = hash_password(data.new_password)
    # Invalidate every token issued before this change (all devices/tabs).
    current_user.token_version = (current_user.token_version or 0) + 1
    db.commit()
    db.refresh(current_user)

    # Fresh token for the session that made the change, so it stays signed in.
    return {
        "message": "Password changed successfully! Other sessions have been signed out.",
        "access_token": issue_access_token(current_user),
        "token_type": "bearer",
    }
