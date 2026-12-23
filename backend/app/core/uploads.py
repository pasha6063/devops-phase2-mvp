"""Secure handling of property image uploads.

- Only JPEG, PNG and WebP images are accepted (checked by file *content*,
  not only by the filename extension).
- Each file is limited to MAX_UPLOAD_BYTES (5 MB).
- Files are stored under a new random UUID4 name, so user-supplied filenames
  can never cause path traversal or overwrite an existing file.
- The returned value keeps the same "static/uploads/<name>" format that is
  already stored in the database, so existing data stays compatible.
"""

import os
import uuid
from typing import Iterable, List, Optional

from fastapi import HTTPException, UploadFile, status

UPLOAD_DIR = "static/uploads"
UPLOAD_URL_PREFIX = "static/uploads"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
_CHUNK = 64 * 1024


def detect_image_type(data: bytes) -> Optional[str]:
    """Return the real image type from the file's magic bytes, or None."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _is_empty_upload(upload: UploadFile) -> bool:
    # Browsers may send an empty file part when no file was chosen.
    return not upload.filename and (upload.size in (None, 0))


def _read_limited(upload: UploadFile) -> bytes:
    """Read the whole upload, rejecting it as soon as it exceeds the size limit."""
    upload.file.seek(0)
    chunks, total = [], 0
    while True:
        chunk = upload.file.read(_CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"'{_display_name(upload)}' is larger than 5 MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _display_name(upload: UploadFile) -> str:
    # Only used in error messages; never used to build a path.
    return os.path.basename(upload.filename or "file")[:100]


def validate_image(upload: UploadFile) -> tuple[bytes, str]:
    """Validate one upload and return (content, real_extension)."""
    ext = os.path.splitext(upload.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{_display_name(upload)}' is not allowed. "
            "Only JPG, JPEG, PNG and WebP images are accepted.",
        )
    content = _read_limited(upload)
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{_display_name(upload)}' is empty.",
        )
    real_type = detect_image_type(content)
    if real_type is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{_display_name(upload)}' is not a valid JPG, PNG or WebP image.",
        )
    return content, real_type


def save_images(uploads: Optional[Iterable[UploadFile]]) -> List[str]:
    """Validate ALL uploads first, then store them under UUID4 names.

    Nothing is written if any file is invalid. Returns the stored paths
    in the existing "static/uploads/<name>" format.
    """
    if not uploads:
        return []
    validated = [validate_image(u) for u in uploads if not _is_empty_upload(u)]

    os.makedirs(UPLOAD_DIR, exist_ok=True)
    saved: List[str] = []
    try:
        for content, real_type in validated:
            name = f"{uuid.uuid4().hex}.{real_type}"
            # "xb" = create only: never overwrite an existing file.
            with open(os.path.join(UPLOAD_DIR, name), "xb") as fh:
                fh.write(content)
            saved.append(f"{UPLOAD_URL_PREFIX}/{name}")
    except Exception:
        delete_saved_images(saved)
        raise
    return saved


def delete_saved_images(paths: Iterable[str]) -> None:
    """Remove files stored by save_images (used to clean up after a failed DB write)."""
    for path in paths:
        name = os.path.basename(path)
        try:
            os.remove(os.path.join(UPLOAD_DIR, name))
        except OSError:
            pass
