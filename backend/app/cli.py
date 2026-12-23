"""Administrative command-line tasks for RentIQ.

Admin accounts can NOT be created through the public API. The first (or any)
administrator is created with this command, which requires shell access to
the backend (your machine, the container, or `kubectl exec` into the pod):

    python -m app.cli create-admin --email admin@example.com --name "Site Admin"

The password is never passed as a command-line argument (it would end up in
shell history and process listings). It is read from the
RENTIQ_ADMIN_PASSWORD environment variable if set (useful for automation,
e.g. a Kubernetes Secret), otherwise it is prompted for interactively.
"""

import argparse
import getpass
import os
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError


def _read_password() -> str:
    from_env = os.getenv("RENTIQ_ADMIN_PASSWORD")
    if from_env:
        return from_env
    if not sys.stdin.isatty():
        raise SystemExit(
            "No password provided. Set RENTIQ_ADMIN_PASSWORD or run interactively."
        )
    first = getpass.getpass("Admin password: ")
    second = getpass.getpass("Confirm password: ")
    if first != second:
        raise SystemExit("Passwords do not match.")
    return first


def create_admin(email: str, full_name: str, password: str) -> int:
    """Create an admin user. Returns the new user's id."""
    # Imported here so `--help` works without a configured database.
    from app.core.security import hash_password
    from app.db.session import Base, SessionLocal, engine
    from app.models.user import User
    from app.schemas.user_schema import validate_password_strength

    try:
        email = TypeAdapter(EmailStr).validate_python(email)
    except ValidationError:
        raise SystemExit(f"Invalid email address: {email!r}")
    if not full_name.strip():
        raise SystemExit("Full name cannot be empty.")
    try:
        validate_password_strength(password)
    except ValueError as exc:
        raise SystemExit(str(exc))

    Base.metadata.create_all(bind=engine)  # safe if tables already exist
    db = SessionLocal()
    try:
        if db.query(User).filter(User.email == email).first():
            raise SystemExit(
                f"A user with email {email} already exists. No changes were made."
            )
        admin = User(
            full_name=full_name.strip(),
            email=email,
            hashed_password=hash_password(password),
            role="admin",
            is_approved=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        return admin.id
    finally:
        db.close()


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)

    p_admin = sub.add_parser("create-admin", help="Create an administrator account")
    p_admin.add_argument("--email", required=True)
    p_admin.add_argument("--name", required=True, help="Full name")

    args = parser.parse_args(argv)
    if args.command == "create-admin":
        user_id = create_admin(args.email, args.name, _read_password())
        print(f"Admin user created (id={user_id}, email={args.email}).")


if __name__ == "__main__":
    main()
