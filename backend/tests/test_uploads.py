"""Upload security tests (helper + property create/update endpoints)."""

import io
import re

import pytest
from fastapi import HTTPException, UploadFile

from app.core import uploads
from conftest import JPEG_BYTES, PNG_BYTES, PROPERTY_FORM, WEBP_BYTES, auth, make_approved_host

UUID_PATH = re.compile(r"^static/uploads/[0-9a-f]{32}\.(jpg|png|webp)$")



def make_upload(name, data):
    return UploadFile(file=io.BytesIO(data), filename=name, size=len(data))


# ---------------------------------------------------------------- helper unit tests


@pytest.mark.parametrize(
    "name,data,ext",
    [("a.png", PNG_BYTES, "png"), ("b.jpg", JPEG_BYTES, "jpg"),
     ("c.JPEG", JPEG_BYTES, "jpg"), ("d.webp", WEBP_BYTES, "webp")],
)
def test_allowed_types_are_saved_with_uuid_names(upload_dir, name, data, ext):
    [path] = uploads.save_images([make_upload(name, data)])
    assert UUID_PATH.match(path) and path.endswith("." + ext)
    stored = upload_dir / path.rsplit("/", 1)[1]
    assert stored.read_bytes() == data


@pytest.mark.parametrize("name", ["anim.gif", "doc.pdf", "script.php", "noext", "x.svg"])
def test_disallowed_extensions_are_rejected(name):
    with pytest.raises(HTTPException) as exc:
        uploads.save_images([make_upload(name, PNG_BYTES)])
    assert exc.value.status_code == 400


def test_fake_image_content_is_rejected():
    with pytest.raises(HTTPException) as exc:
        uploads.save_images([make_upload("evil.png", b"<?php system($_GET['c']); ?>")])
    assert exc.value.status_code == 400


def test_empty_file_with_name_is_rejected():
    with pytest.raises(HTTPException) as exc:
        uploads.save_images([make_upload("empty.png", b"")])
    assert exc.value.status_code == 400


def test_file_over_5mb_is_rejected():
    big = PNG_BYTES + b"\x00" * (5 * 1024 * 1024)
    with pytest.raises(HTTPException) as exc:
        uploads.save_images([make_upload("big.png", big)])
    assert exc.value.status_code == 413


def test_file_of_exactly_5mb_is_accepted():
    exact = PNG_BYTES + b"\x00" * (5 * 1024 * 1024 - len(PNG_BYTES))
    [path] = uploads.save_images([make_upload("exact.png", exact)])
    assert UUID_PATH.match(path)


def test_path_traversal_filename_cannot_escape(upload_dir):
    before = {p for p in upload_dir.parent.parent.rglob("*")}
    [path] = uploads.save_images([make_upload("../../../etc/evil.png", PNG_BYTES)])
    assert UUID_PATH.match(path)
    new_files = {p for p in upload_dir.parent.parent.rglob("*")} - before
    assert all(p.parent == upload_dir for p in new_files)
    assert not any("evil" in p.name for p in new_files)


def test_same_filename_never_overwrites(upload_dir):
    a = uploads.save_images([make_upload("same.png", PNG_BYTES + b"A")])
    b = uploads.save_images([make_upload("same.png", PNG_BYTES + b"B")])
    assert a != b
    assert (upload_dir / a[0].rsplit("/", 1)[1]).read_bytes().endswith(b"A")
    assert (upload_dir / b[0].rsplit("/", 1)[1]).read_bytes().endswith(b"B")


def test_one_bad_file_means_nothing_is_saved(upload_dir):
    before = set(upload_dir.iterdir())
    with pytest.raises(HTTPException):
        uploads.save_images([make_upload("ok.png", PNG_BYTES), make_upload("bad.png", b"nope")])
    assert set(upload_dir.iterdir()) == before


def test_empty_file_part_without_name_is_ignored():
    assert uploads.save_images([UploadFile(file=io.BytesIO(b""), filename="", size=0)]) == []


# ---------------------------------------------------------------- endpoint tests


@pytest.fixture(scope="module")
def host_token(client):
    return make_approved_host(client, "host-uploads@test.com")


def test_create_property_with_valid_photo(client, host_token):
    r = client.post(
        "/api/v1/properties/", data=PROPERTY_FORM,
        files=[("photos", ("my house.png", PNG_BYTES, "image/png"))],
        headers=auth(host_token),
    )
    assert r.status_code == 201, r.text
    prop = client.get(f"/api/v1/properties/{r.json()['property_id']}").json()
    assert UUID_PATH.match(prop["photos"])  # same "static/uploads/..." DB format
    # The stored image is served by the existing /static mount.
    assert client.get("/" + prop["photos"]).content == PNG_BYTES


def test_create_property_without_photos_still_works(client, host_token):
    r = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host_token))
    assert r.status_code == 201, r.text


def test_create_property_with_invalid_photo_is_rejected_cleanly(client, host_token):
    count_before = len(client.get("/api/v1/properties/my-properties", headers=auth(host_token)).json())
    r = client.post(
        "/api/v1/properties/", data=PROPERTY_FORM,
        files=[("photos", ("virus.exe", b"MZ\x90\x00", "application/octet-stream"))],
        headers=auth(host_token),
    )
    assert r.status_code == 400  # not a 500
    count_after = len(client.get("/api/v1/properties/my-properties", headers=auth(host_token)).json())
    assert count_after == count_before


def test_create_property_with_oversized_photo_returns_413(client, host_token):
    big = PNG_BYTES + b"\x00" * (5 * 1024 * 1024 + 1)
    r = client.post(
        "/api/v1/properties/", data=PROPERTY_FORM,
        files=[("photos", ("big.png", big, "image/png"))],
        headers=auth(host_token),
    )
    assert r.status_code == 413


def test_update_property_keeps_existing_and_adds_new_photo(client, host_token):
    r = client.post(
        "/api/v1/properties/", data=PROPERTY_FORM,
        files=[("photos", ("first.jpg", JPEG_BYTES, "image/jpeg"))],
        headers=auth(host_token),
    )
    pid = r.json()["property_id"]
    first = client.get(f"/api/v1/properties/{pid}").json()["photos"]

    r = client.put(
        f"/api/v1/properties/{pid}",
        data={"existing_photos": f'["{first}"]'},
        files=[("photos", ("second.webp", WEBP_BYTES, "image/webp"))],
        headers=auth(host_token),
    )
    assert r.status_code == 200, r.text
    photos = client.get(f"/api/v1/properties/{pid}").json()["photos"].split(",")
    assert photos[0] == first and len(photos) == 2 and UUID_PATH.match(photos[1])


def test_update_property_rejects_invalid_photo(client, host_token):
    r = client.post("/api/v1/properties/", data=PROPERTY_FORM, headers=auth(host_token))
    pid = r.json()["property_id"]
    r = client.put(
        f"/api/v1/properties/{pid}",
        files=[("photos", ("fake.webp", b"not an image", "image/webp"))],
        headers=auth(host_token),
    )
    assert r.status_code == 400


def test_upload_requires_login(client):
    r = client.post(
        "/api/v1/properties/", data=PROPERTY_FORM,
        files=[("photos", ("a.png", PNG_BYTES, "image/png"))],
    )
    assert r.status_code == 401
