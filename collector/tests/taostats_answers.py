"""TaoStats as recorded, for the tests of what the collector does with its answers."""

import json
from datetime import UTC, datetime
from urllib.parse import parse_qs

from conftest import FIXTURE, ms

from collector import wire
from collector.fetch import Refused
from collector.model import DAY_MS
from collector.taostats import API

CHECK = wire.load(FIXTURE.with_name("cross-check.json.gz"))
KEY = "tao-a-secret:a-signature"
ENDPOINTS = 5
# A check also gets the Revenue, here in two pages.
CALLS = ENDPOINTS + 2
GAMMA = "gamma/subnets/history"
RECORDED_GAMMA = next(b for url, b in CHECK["taostats"].items() if GAMMA in url)["data"][0]


class Answers:
    """TaoStats as recorded. Tests may damage its answers."""

    def __init__(self) -> None:
        self.bodies = json.loads(json.dumps(CHECK["taostats"]))
        # On the clock of the tests. The times keep their distance from each other.
        rows = [row for body in self.bodies.values() for row in body["data"]]
        shift = datetime.fromisoformat("2026-12-23T18:05:00Z") - max(
            datetime.fromisoformat(row["timestamp"]) for row in rows if "block_number" in row
        )
        for row in rows:
            for name in {"timestamp", "last_updated"} & row.keys():
                row[name] = (datetime.fromisoformat(row[name]) + shift).isoformat()
        self.asked: list[str] = []
        self.on_call = lambda name: None
        # The TAO paid for Gamma of a subnet on a day, in rao, by both.
        self.paid: dict[tuple[str, int], int] = {}
        # TaoStats has rows up to this day.
        self.last_day = "2026-12-23"
        self.first_block = 9_700_000

    def _gamma(self, query: str) -> dict:
        """One row for each day that TaoStats has, and those of `paid`. One row is on both pages."""
        asked = parse_qs(query)
        start, page = int(asked["timestamp_start"][0]) * 1000, int(asked["page"][0])
        days = range(start, ms(f"{self.last_day}T00:00:00") + 1, DAY_MS)
        paid = {(day, 7): 0 for day in days}
        paid |= {(ms(f"{day}T00:00:00"), n): tao for (day, n), tao in self.paid.items()}
        rows = [
            RECORDED_GAMMA
            | {
                "netuid": netuid,
                "timestamp": datetime.fromtimestamp(day / 1000, UTC).isoformat(),
                "tao_spent_on_gamma": str(tao),
                "first_block": self.first_block,
            }
            for (day, netuid), tao in paid.items()
            if day in days
        ]
        half = len(rows) // 2
        pages = [rows[:half], rows[half - 1 :]]
        return {"data": pages[page - 1], "pagination": {"next_page": 2 if page == 1 else None}}

    def get(self, url: str, headers: dict[str, str]) -> bytes:
        assert headers["Authorization"] == KEY
        name = url.removeprefix(API).split("?")[0]
        self.asked.append(name)
        self.on_call(name)
        if name == GAMMA:
            return json.dumps(self._gamma(url.split("?")[1])).encode()
        return json.dumps(self.bodies[url]).encode()

    def row(self, name: str, netuid: int | None = None) -> dict:
        found = next(b for url, b in self.bodies.items() if url.removeprefix(API).startswith(name))
        return next(r for r in found["data"] if netuid is None or r["netuid"] == netuid)


def refuse(code: int, only: str = ""):
    def answer(name: str) -> None:
        if only in name:
            raise Refused(f"HTTP {code}", code)

    return answer


def marked(document: dict) -> set[tuple[int, str]]:
    found = {(0, n) for n, one in document["network"].items() if one["status"] == "mismatch"}
    for one in document["subnets"]:
        for name, held in (one["figures"] | one["flags"]).items():
            found |= {(one["netuid"], name)} if held["status"] == "mismatch" else set()
    return found
