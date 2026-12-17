from sqlalchemy import Column, Integer, String, Boolean, DateTime
from datetime import datetime
from app.db.session import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), default="guest")  # "guest" ya "host"
    is_approved = Column(Boolean, default=False)  # Admin approval ke liye naya field
    # Increased on password change; JWTs carry it as "tv" and older tokens stop working.
    # Existing databases need: migrations/001_add_token_version.sql
    token_version = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime, default=datetime.utcnow)
