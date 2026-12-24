"""The one gate to TaoStats. It counts every call in the store and keeps to the budget."""

import json
import logging
import sqlite3
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from collector import store

log = logging.getLogger(__name__)

API = "https://api.taostats.io/v1/"
CALL_SECONDS = 20
MAX_BYTES = 8 * 1024 * 1024

# The key is shared with other tools and allows more than this.
A_MINUTE, A_DAY, A_MONTH = 14, 1_500, 21_000


class CallFailed(Exception):
    """One call gave nothing of use. The message never holds the key."""


class Wait(CallFailed):
    """No more calls in this hour: the budget is spent, or TaoStats asked to slow down."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect would carry the key to another address."""

    def redirect_request(self, *_args: Any) -> None:
        return None


def get(url: str, headers: dict[str, str]) -> bytes:
    until = time.monotonic() + CALL_SECONDS
    request = urllib.request.Request(url, headers=headers)
    opener = urllib.request.build_opener(_NoRedirect)
    body = b""
    with opener.open(request, timeout=CALL_SECONDS) as response:
        while part := response.read1(65536):
            body += part
            if len(body) > MAX_BYTES or time.monotonic() > until:
                raise TimeoutError("too large or too slow")
    return body


class TaoStats:
    def __init__(self, key: str, get: Callable[[str, dict[str, str]], bytes] = get) -> None:
        self._key, self._get = key, get

    def rows(self, db: sqlite3.Connection, path: str, now: float) -> list[dict[str, Any]]:
        """The rows of an endpoint. Raises CallFailed. A failed call counts too."""
        _spend(db, now)
        headers = {"Authorization": self._key, "User-Agent": "subnt-dev"}
        try:
            answer = json.loads(self._get(API + path, headers))
            rows, more = answer["data"], answer["pagination"]["next_page"]
        except urllib.error.HTTPError as error:
            raise (Wait if error.code == 429 else CallFailed)(f"HTTP {error.code}") from None
        except Exception as error:
            # The text of a fault in a header would hold the key.
            raise CallFailed(type(error).__name__) from None
        if not rows or more:
            raise CallFailed("no rows, or more than one page of them")
        return rows


def _spend(db: sqlite3.Connection, now: float) -> None:
    """Count a call, or raise Wait when a cap is reached. The day and the month are in UTC."""
    today = datetime.fromtimestamp(now, UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    for since, cap in (
        (now - 60, A_MINUTE),
        (today.timestamp(), A_DAY),
        (today.replace(day=1).timestamp(), A_MONTH),
    ):
        if store.taostats_calls(db, round(since * 1000)) >= cap:
            raise Wait(f"the cap of {cap} calls is reached")
    # Before the call, so that one cut short by a stop is counted.
    store.save_taostats_call(db, round(now * 1000))


def open_taostats(secret: Path) -> TaoStats | None:
    """TaoStats with the key in a secret file. None when there is no key: nothing is checked."""
    try:
        if key := secret.read_text().strip():
            return TaoStats(key)
        log.info("no TaoStats key, so there is no cross-check")
    except Exception as error:
        log.error("the TaoStats key cannot be read, no cross-check: %s", type(error).__name__)
    return None
