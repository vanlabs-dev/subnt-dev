"""Uploads the newest pass JSON and the logos it names to the public R2 bucket (ADR 0007).

Nothing else from data/ leaves the host. `Site.publish` is the only place that uploads.
"""

import json
import logging
import re
import time
from collections.abc import Callable
from pathlib import Path

import boto3
from botocore.config import Config

log = logging.getLogger(__name__)

LOGO = re.compile(r"logos/[0-9a-f]{64}\.png")
# The names of the logos are the hash of their content.
FOREVER = "public, max-age=31536000, immutable"
MINUTE = "public, max-age=60"

# The first upload has every logo. What does not fit goes with the next pass.
LOGO_SECONDS = 60


class Site:
    def __init__(
        self, endpoint: str, bucket: str, access_key_id: str, secret_access_key: str
    ) -> None:
        self._bucket = bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name="auto",
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            config=Config(
                connect_timeout=5,
                read_timeout=20,
                retries={"total_max_attempts": 2},
                s3={"addressing_style": "path"},
                # R2 does not take the checksums that the SDK adds by default.
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def publish(self, data: Path, beat: Callable[[], None] = lambda: None) -> None:
        """Upload what is new. A step that fails is logged, and the next pass tries it."""
        text = (data / "pass.json").read_bytes()
        named = {subnet["logo"] for subnet in json.loads(text)["subnets"] if subnet["logo"]}
        held: set[str] = set()
        beat()
        try:
            held = self._held()
            # Before the JSON, so that the page finds each logo that it names.
            self._upload_logos(data, sorted(named - held), beat)
        except Exception as error:
            _skipped("the logos", error)
        beat()
        try:
            self._put("pass.json", text, "application/json", MINUTE)
        except Exception as error:
            _skipped("pass.json", error)
        beat()
        try:
            # The folder keeps a file for a day after the last pass that named it.
            self._delete([key for key in held - named if not (data / key).exists()])
        except Exception as error:
            _skipped("the old logos", error)

    def _held(self) -> set[str]:
        """The logos in the bucket."""
        pages = self._client.get_paginator("list_objects_v2").paginate(
            Bucket=self._bucket, Prefix="logos/"
        )
        return {found["Key"] for page in pages for found in page.get("Contents", [])}

    def _upload_logos(self, data: Path, keys: list[str], beat: Callable[[], None]) -> None:
        until = time.monotonic() + LOGO_SECONDS
        for done, key in enumerate(keys):
            if time.monotonic() >= until:
                log.info("%d logos wait for the next upload", len(keys) - done)
                return
            if LOGO.fullmatch(key):
                beat()
                self._put(key, (data / key).read_bytes(), "image/png", FOREVER)

    def _put(self, key: str, content: bytes, kind: str, cache: str) -> None:
        self._client.put_object(
            Bucket=self._bucket, Key=key, Body=content, ContentType=kind, CacheControl=cache
        )

    def _delete(self, keys: list[str]) -> None:
        for key in keys:
            self._client.delete_object(Bucket=self._bucket, Key=key)


def open_site(secret: Path) -> Site | None:
    """The site that a secret file describes. None when the file is empty: nothing is public then.

    The file is JSON with `endpoint`, `bucket`, `access_key_id` and `secret_access_key`.
    """
    text = secret.read_text().strip()
    if not text:
        log.info("no R2 key, so nothing is uploaded")
        return None
    try:
        return Site(**json.loads(text))
    except Exception as error:
        # Its message could hold part of the key.
        log.error("the R2 key cannot be used, so nothing is uploaded: %s", type(error).__name__)
        return None


def _skipped(what: str, error: Exception) -> None:
    log.warning("upload of %s failed: %s: %s", what, type(error).__name__, error)
