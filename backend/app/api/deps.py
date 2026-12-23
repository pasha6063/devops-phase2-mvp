"""Central authentication dependencies for every RentIQ endpoint.

All token validation lives here, so auth.py, bookings.py, notifications.py and
the other routers share exactly the same rules:

  * the JWT signature and expiry must be valid,
  * the token must name an existing user ("sub"),
  * the token's "tv" (token version) must equal the user's current
    token_version. Increasing a user's token_version (e.g. on a password
    change) therefore invalidates every token issued before that moment.

Tokens issued before token versions existed have no "tv" claim and are
rejected, so those users simply log in again once.
"""

from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.core.security import ALGORITHM, SECRET_KEY, create_access_token
from app.db.session import get_db
from app.models.user import User

TOKEN_URL = "/api/v1/auth/login"

# auto_error=False: we decide below whether a missing token is an error.
_bearer = OAuth2PasswordBearer(tokenUrl=TOKEN_URL, auto_error=False)


def _credentials_error() -> HTTPException:
    # Deliberately generic: never say *why* a token failed (expired, revoked, ...).
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )


def issue_access_token(user: User) -> str:
    """Create a JWT for this user, stamped with their current token version."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role, "tv": user.token_version or 0}
    )


def resolve_user_from_token(token: str, db: Session) -> Optional[User]:
    """Return the user for a valid, current token, or None if it is not valid."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
        token_version = payload.get("tv")
    except (JWTError, TypeError, ValueError):
        return None

    # bool is a subclass of int in Python; reject it explicitly.
    if not isinstance(token_version, int) or isinstance(token_version, bool):
        return None

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or token_version != (user.token_version or 0):
        return None
    return user


def get_current_user(
    token: Optional[str] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """Strict: a valid, current token is required (401 otherwise)."""
    if not token:
        raise _credentials_error()
    user = resolve_user_from_token(token, db)
    if user is None:
        raise _credentials_error()
    return user


def get_optional_current_user(
    token: Optional[str] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Optional login: no token -> None (anonymous).

    A token that IS sent but is invalid, expired or revoked is rejected with
    401. It must never silently fall back to anonymous access, because an
    old (revoked) token would otherwise keep working as a guest session.
    """
    if not token:
        return None
    user = resolve_user_from_token(token, db)
    if user is None:
        raise _credentials_error()
    return user


HOST_ROLES = ("host", "admin")


def require_host_or_admin(user: User) -> None:
    """Host-only actions (listing properties, managing bookings): others get 403."""
    if user.role not in HOST_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only hosts can perform this action.",
        )


def get_current_host(user: User = Depends(get_current_user)) -> User:
    """Dependency: a logged-in host or admin (401 if not logged in, 403 for guests)."""
    require_host_or_admin(user)
    return user
