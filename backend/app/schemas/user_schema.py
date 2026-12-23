from pydantic import AfterValidator, BaseModel, EmailStr
from typing import Annotated, Literal, Optional

# Password rules shared by registration, password change and the admin CLI.
# bcrypt only uses the first 72 BYTES of a password, so longer ones are rejected
# instead of being silently truncated.
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_BYTES = 72


def validate_password_strength(value: str) -> str:
    if len(value) < PASSWORD_MIN_LENGTH:
        raise ValueError(
            f"Password must be at least {PASSWORD_MIN_LENGTH} characters long."
        )
    if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
        raise ValueError(
            f"Password is too long (maximum {PASSWORD_MAX_BYTES} bytes)."
        )
    if not value.strip():
        raise ValueError("Password cannot be only spaces.")
    return value


NewPassword = Annotated[str, AfterValidator(validate_password_strength)]

# Only these roles can be chosen at public sign-up. Admin accounts are created
# with the protected CLI command instead (python -m app.cli create-admin).
PublicRole = Literal["guest", "host"]


class UserRegister(BaseModel):
    full_name: str
    email: EmailStr
    password: NewPassword
    role: PublicRole = "guest"  # Sirf guest ya host; admin public signup se nahi ban sakta


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str
    user: dict


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ChangePasswordRequest(BaseModel):
    # Used by the authenticated POST /auth/change-password endpoint
    current_password: str
    new_password: NewPassword
