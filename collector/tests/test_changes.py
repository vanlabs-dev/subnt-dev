"""The Change list between two passes, and what the events say of an owner's alpha.

The blocks of spec 601 in `fixtures/events.json.gz` are real: the sale by the owner of subnet 12,
and a Buying long that the owner of subnet 22 opened. Spec 602 kept the layout of these events.
"""

import asyncio
import dataclasses

import pytest
from bittensor._transport import SubstrateConnection
from conftest import EVENTS, RECORDED_AT
from test_owner import ACCOUNT

from collector import changes, events, store
from collector.changes import FIRST, LEVERAGE, REST, Change, ParameterChange
from collector.flags import FLAGS
from collector.model import DAY_MS, Figure, LeverageEvent, OwnerEvent, Pass, Subnet
from collector.outflows import Holding, find
from collector.signals import add_signals

NOW = RECORDED_AT * 1000
HOUR_MS = 3_600_000
SALE = 9780377


def ok(value) -> Figure:
    return Figure(value, "blank" if value is None else "ok")


QUIET = dict.fromkeys(FLAGS, 0) | {
    "owner_share": 18.0,
    "owner_alpha": 1000,
    "owner_locked_alpha": 500,
    "owner_lock_perpetual": 1,
    "owner_auto_lock": 1,
    "pool_alpha": 10_000,
    "change_30d_longs_out": None,
    "change_7d_longs_out": None,
    "flow_rank": None,
    "gate_multiplier": None,
    "short_cap_used": None,
    "long_held_premium": None,
    "prune_rank": None,
}
SETTINGS = {
    "short_cap": 20,
    "shorts_on": 1,
    "flow_decay": 432_000,
    "pool_tax_bps": 100,
    "unlock_blocks": 934_866,
}


class Passes:
    """A store that takes made-up passes of one subnet, by their age in hours."""

    def __init__(self, db) -> None:
        self.db = db

    def add(
        self,
        hours_ago: float,
        name="Five",
        registered_at=100,
        settings=None,
        events_read=True,
        **figures,
    ):
        time_ms = round(NOW - hours_ago * HOUR_MS)
        one = Subnet(5, registered_at, name, {k: ok(v) for k, v in (QUIET | figures).items()})
        network = {k: ok(v) for k, v in (SETTINGS | (settings or {})).items()}
        block = self.block(hours_ago)
        taken = Pass(block, "0x", time_ms, 602, "abc", "live", network, [one])
        store.save(self.db, taken, None)
        if events_read:
            for blocks in store.unread_blocks(self.db):
                store.save_events(self.db, dict.fromkeys(blocks, []))
        return taken

    @staticmethod
    def block(hours_ago: float) -> int:
        return 9_787_326 - round(hours_ago * 300)

    def event(self, hours_ago: float, kind: str, alpha: int = 0) -> None:
        block = self.block(hours_ago)
        store.save_events(self.db, {block: [OwnerEvent(block, 1, 5, kind, alpha)]})

    def list(self, taken) -> list[Change]:
        return changes.read(self.db, taken).subnets[5, taken.subnets[0].registered_at]


@pytest.fixture
def passes(tmp_path):
    with store.open_store(tmp_path / "store.sqlite3") as db:
        yield Passes(db)


def test_nothing_changed(passes):
    passes.add(24)
    now = passes.add(0)
    assert passes.list(now) == []
    assert changes.read(passes.db, now).since_ms == NOW - 24 * HOUR_MS


def test_a_lock_is_not_compared_while_an_owner_change_could_be_unread(passes):
    passes.add(24, owner_locked_alpha=1000)
    now = passes.add(0, events_read=False, owner_locked_alpha=500)
    assert passes.list(now) == []
    later = passes.add(-0.5, owner_locked_alpha=500)
    assert [change.label for change in passes.list(later)] == ["Owner lock fell"]


def test_without_a_pass_of_a_day_ago_there_is_no_list(passes):
    passes.add(12)
    found = changes.read(passes.db, passes.add(0, name="Six"))
    assert (found.since_ms, found.subnets) == (None, {})


@pytest.mark.parametrize(
    ("then", "now", "change"),
    [
        ({}, {"emission_off": 1}, Change(FIRST, "Emission off: set", None, True)),
        ({"emission_off": 1}, {}, Change(FIRST, "Emission off: cleared", None, False)),
        ({}, {"null_consensus": 1}, Change(REST, "Null consensus: set")),
        ({"new_subnet": 1}, {}, Change(REST, "New subnet: cleared")),
        (
            {},
            {"owner_share": 25.0},
            Change(FIRST, "Owner share rose", "18.0% to 25.0% of emission"),
        ),
        ({"name": "Old"}, {}, Change(REST, "Renamed", "Old to Five")),
        ({"registered_at": 99}, {}, Change(REST, "Registered")),
        ({}, {"owner_auto_lock": 0}, Change(FIRST, "Owner auto-lock switched off")),
        ({}, {"owner_lock_perpetual": 0}, Change(FIRST, "Owner lock now decays")),
        (
            {},
            {"owner_locked_alpha": 400},
            Change(FIRST, "Owner lock fell", "20.0%, more than decay allows"),
        ),
    ],
)
def test_each_change_of_a_figure(passes, then, now, change):
    passes.add(24, **then)
    assert passes.list(passes.add(0, **now)) == [change]


@pytest.mark.parametrize(
    ("then", "now"),
    [
        ({"emission_off": None}, {"emission_off": 1}),  # It was blank a day ago.
        ({"owner_share": 25.0}, {}),  # The share fell.
        ({"owner_auto_lock": 0}, {}),
        ({"name": None}, {}),  # Its read may have failed.
        # A decaying lock frees 0.77% in a day, and this one freed 0.8%.
        (
            {"owner_locked_alpha": 100_000, "owner_lock_perpetual": 0},
            {"owner_locked_alpha": 99_200, "owner_lock_perpetual": 0},
        ),
    ],
)
def test_what_is_not_a_change(passes, then, now):
    passes.add(24, **then)
    assert passes.list(passes.add(0, **now)) == []


def test_a_new_owner_is_a_change_and_its_holdings_do_not_compare(passes):
    passes.add(24)
    passes.event(3, "changed")
    now = passes.add(0, owner_alpha=0, owner_locked_alpha=0, pool_alpha=20_000)
    assert passes.list(now) == [Change(FIRST, "Owner changed")]


@pytest.mark.parametrize(
    ("kind", "pool", "label", "detail"),
    [
        ("sale", 10_300, "Owner sale", "3.0% of the pool"),
        # Buyers took it out of the pool again before the next pass.
        ("sale", 10_000, "Owner sale", "3.0% of the pool"),
        ("transfer", 10_000, "Owner transfer", "3.0% of the pool"),
        ("transfer", 10_150, "Owner transfer", "3.0% of the pool, sold the same day"),
        ("collateral", 9_900, "Owner opened a Buying long", "3.0% of the pool"),
        ("burn", 10_000, "Owner burn", "3.0% of the pool"),
        # No events, as in a backfilled pass: the pool alone tells.
        (None, 10_150, "Owner sale", "3.0% of the pool"),
        (None, 10_149, "Owner outflow", "3.0% of the pool"),
    ],
)
def test_an_owner_outflow_is_typed(passes, kind, pool, label, detail):
    passes.add(24)
    if kind:
        passes.event(2, kind, 300)
        passes.event(1.5, "burn", 1)
    now = passes.add(0, owner_alpha=700, pool_alpha=pool)
    assert passes.list(now) == [Change(FIRST, label, detail)]


@pytest.mark.parametrize(("left", "listed"), [(801, False), (800, True), (799, True)])
def test_an_owner_outflow_starts_at_2_percent_of_the_pool(passes, left, listed):
    passes.add(24)
    assert bool(passes.list(passes.add(0, owner_alpha=left))) == listed


def test_an_outflow_in_many_events_is_typed_by_their_sum(passes):
    passes.add(24)
    for hours_ago in (5, 4, 3, 2):
        passes.event(hours_ago, "sale", 100)
    passes.event(1, "transfer", 150)
    # 5.5% of the pool in all: the transfer alone is under 2%.
    [change] = passes.list(passes.add(0, owner_alpha=450))
    assert change == Change(FIRST, "Owner sale", "4.0% of the pool")


def test_an_outflow_of_two_large_kinds_is_two_entries(passes):
    passes.add(24)
    passes.event(17, "transfer", 300)
    passes.event(2, "burn", 400)
    assert passes.list(passes.add(0, owner_alpha=300)) == [
        Change(FIRST, "Owner burn", "4.0% of the pool"),
        Change(FIRST, "Owner transfer", "3.0% of the pool"),
    ]


def test_an_outflow_that_fires_owner_sold_is_red(passes):
    passes.add(24)
    now = passes.add(0, owner_alpha=500, pool_alpha=10_500)
    assert passes.list(now) == [Change(FIRST, "Owner sold", "5.0% of the pool", True)]


def test_every_flag_has_a_label():
    assert set(changes.FLAG_LABELS) == set(FLAGS)


def test_an_outflow_in_parts_counts_as_one(passes):
    passes.add(24)
    for hours_ago, left in ((20, 900), (19, 900), (10, 800)):
        passes.add(hours_ago, owner_alpha=left, pool_alpha=11_000 - left)
    now = passes.add(0, owner_alpha=800, pool_alpha=10_000)
    assert passes.list(now) == [Change(FIRST, "Owner sale", "2.0% of the pool")]


def test_leverage_of_1_percent_of_the_pool_shows_the_price_move(passes):
    passes.add(24)
    block = passes.block(1)
    kinds = ("long_opened", "long_closed", "short_opened", "short_closed")
    moves = [
        LeverageEvent(block, n, 5, kind, share, change)
        for n, (kind, share, change) in enumerate(
            zip(kinds, (4.0, 1.0, 1.1, 0.99), (15.2, -3.0, -2.04, 1.0), strict=True)
        )
    ]
    store.save_events(passes.db, {block: moves})
    assert passes.list(passes.add(0)) == [
        Change(LEVERAGE, label, f"{share}% of the pool, price {change}% in its block")
        for label, share, change in (
            ("Buying long opened", "4.0", "+15.2"),
            ("Short opened", "1.1", "\N{MINUS SIGN}2.0"),
            ("Buying long closed", "1.0", "\N{MINUS SIGN}3.0"),
        )
    ]


def test_the_order_is_owner_and_red_flags_then_leverage_then_the_rest(passes):
    passes.add(24, name="Old")
    block = passes.block(1)
    store.save_events(passes.db, {block: [LeverageEvent(block, 1, 5, "long_opened", 4.0, 1.0)]})
    now = passes.add(0, null_consensus=1, contested=1, owner_auto_lock=0)
    assert [change.label for change in passes.list(now)] == [
        "Owner auto-lock switched off",
        "Contested: set",
        "Buying long opened",
        "Null consensus: set",
        "Renamed",
    ]


def test_parameter_changes_show_the_old_and_new_value(passes):
    passes.add(72, settings={"short_cap": 10, "flow_decay": 216_000})
    passes.add(48, settings={"short_cap": 10})
    passes.add(24, settings={"short_cap": 10})
    passes.add(2, settings={"shorts_on": None})
    now = passes.add(0, settings={"shorts_on": 0, "pool_tax_bps": 150})

    found = changes.read(passes.db, now)
    assert found.parameters == [
        ParameterChange("Pool tax", "1%", "1.5%", NOW),
        ParameterChange("Shorts", "on", "off", NOW),
        ParameterChange("Short cap", "10%", "20%", NOW - 2 * HOUR_MS),
    ]
    assert found.last_parameter == found.parameters[0]


def test_the_band_keeps_the_last_parameter_change(passes):
    passes.add(72, settings={"flow_decay": 216_000})
    passes.add(48)
    passes.add(24)
    found = changes.read(passes.db, passes.add(0))
    assert found.parameters == []
    assert found.last_parameter == ParameterChange(
        "Flow decay", "216,000 blocks", "432,000 blocks", NOW - 48 * HOUR_MS
    )


# Subnet 12 around its owner's sale, from the archive: block, the owner's alpha, the Pool's alpha.
SUBNET_12 = [
    (9_780_376, 1_608_520_800_000_000, 2_719_009_000_000_000),
    (9_780_377, 200_500_000_000, 4_327_305_000_000_000),
    (9_780_677, 210_000_000_000, 4_087_603_000_000_000),
]


@pytest.mark.parametrize(("days", "fires"), [(0, True), (6.9, True), (7.1, False)])
def test_owner_sold_holds_for_7_days_after_the_sale_of_subnet_12(passes, days, fires):
    for number, (_, owned, pool) in enumerate(SUBNET_12[:2]):
        passes.add(days * 24 + 1 - number, owner_alpha=owned, pool_alpha=pool)
    _, owned, pool = SUBNET_12[2]
    taken = passes.add(0, owner_alpha=owned, pool_alpha=pool) if days else None
    if taken is None:
        _, owned, pool = SUBNET_12[1]
        taken = passes.add(0, owner_alpha=owned, pool_alpha=pool)
    add_signals(passes.db, taken)

    names = [signal.name for signal in taken.subnets[0].signals]
    assert names == (["owner_sold"] if fires else [])
    if days == 0:
        assert taken.subnets[0].signals[0].detail == "59% of the pool on 2026-12-23"


@pytest.mark.parametrize(
    ("left", "pool", "fires"),
    [
        (500, 10_250, True),
        (499, 10_251, True),
        (501, 10_250, False),  # Under 5% of the pool.
        (500, 10_249, False),  # The pool took in under half.
    ],
)
def test_owner_sold_at_its_thresholds(passes, left, pool, fires):
    passes.add(1)
    taken = passes.add(0, owner_alpha=left, pool_alpha=pool)
    add_signals(passes.db, taken)
    assert [signal.name for signal in taken.subnets[0].signals] == ["owner_sold"] * fires


def test_a_sale_by_the_receiver_later_that_day_counts():
    held = [
        Holding(1, 0, 1000, 10_000),
        Holding(2, HOUR_MS, 0, 10_000),
        Holding(3, 20 * HOUR_MS, 0, 10_600),
        Holding(4, 40 * HOUR_MS, 0, 12_000),
    ]
    [outflow] = find(held, [])
    assert dataclasses.astuple(outflow) == (10.0, True, HOUR_MS, 1, 2)
    late = [*held[:2], held[2]._replace(time_ms=DAY_MS + 1)]
    assert not find(late, [])[0].reached_pool


# What the events of real blocks say.


def read_block(past, raw: str, owners: dict[int, str]) -> list:
    """The stored events of one block of a chain that holds these events."""
    block = SALE
    past.events = {block: raw}

    async def read() -> list:
        async with SubstrateConnection("wss://test", connect_factory=past.connect) as connection:
            async for part in events.read(connection, range(block, block + 1), owners):
                return part[block]

    return asyncio.run(read())


def spy(monkeypatch) -> list:
    """Keeps what each block's events decode to."""
    seen, decode = [], events.decode
    monkeypatch.setattr(events, "decode", lambda *args: seen.append(decode(*args)) or seen[-1])
    return seen


def test_the_sale_of_subnet_12_is_four_sales_by_its_owner(past, monkeypatch, caplog):
    seen = spy(monkeypatch)
    raw = EVENTS["601"]["events"]["9780377"]
    read_block(past, raw, {})
    removed = [r["attributes"] for r in seen[0] if r["event_id"] == "StakeRemoved"]
    owner = max((r for r in removed if r[4] == 12), key=lambda r: r[3])[0]

    found = read_block(past, raw, {12: owner})
    assert [event[2:] for event in found] == [
        (12, "sale", 1580107565533394),
        (12, "sale", 1894873845643),
        (12, "sale", 23124281329110),
        (12, "sale", 2584075079468),
    ]
    assert not ACCOUNT.search(f"{found}{caplog.text}")


def test_a_buying_long_takes_the_owners_collateral_and_moves_the_price(past, monkeypatch):
    seen = spy(monkeypatch)
    raw = EVENTS["601"]["events"]["9777979"]
    read_block(past, raw, {})
    [opened] = [r["attributes"] for r in seen[0] if r["event_id"] == "BuyLongOpened"]
    # The test chain has subnet 64 and not 22. A pool there holds 1,000 blocks of its price.
    who = bytes(events_account(opened["who"])).hex()
    moved = raw.replace(f"{who}1600", f"{who}4000")
    past.price = lambda netuid, time_ms: 10**9 * (12 if time_ms >= past.time_ms(SALE) else 10)

    found = read_block(past, moved, {64: opened["who"]})
    put_in = opened["collateral_locked"] - opened["alpha_bought"]
    [owners, leverage] = [event for event in found if not isinstance(event, events.Event)]
    assert owners[2:] == (64, "collateral", put_in)
    assert leverage[2:4] == (64, "long_opened")
    assert leverage.pool_share == pytest.approx(opened["lifted_tao"] / (10**10 * 1000) * 100)
    assert leverage.price_change == pytest.approx(20)


def events_account(address: str) -> bytes:
    """The public key in an account's text form."""
    letters = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    number = 0
    for letter in address:
        number = number * 58 + letters.index(letter)
    return number.to_bytes(35, "big")[1:33]


def record(name: str, fields, module="SubtensorModule") -> dict:
    return {"module_id": module, "event_id": name, "attributes": fields}


@pytest.mark.parametrize(
    ("records", "found"),
    [
        # The chain puts a transfer back in the next event.
        (
            [
                record("StakeRemoved", ["owner", "hot", 1, 70, 5, 0]),
                record("StakeAdded", ["other", "hot", 1, 70, 5, 0]),
            ],
            [(5, "transfer", 70)],
        ),
        (
            [
                record("StakeRemoved", ["owner", "hot", 1, 70, 5, 0]),
                record("StakeAdded", ["owner", "hot 2", 1, 70, 5, 0]),
            ],
            [],
        ),
        # To another subnet, the alpha is sold first.
        (
            [
                record("StakeRemoved", ["owner", "hot", 1, 70, 5, 3]),
                record("StakeAdded", ["owner", "hot", 1, 20, 6, 0]),
            ],
            [(5, "sale", 70)],
        ),
        ([record("StakeRemoved", ["someone", "hot", 1, 70, 5, 3])], []),
        ([record("StakeRemoved", ["owner", "hot", 1, 70, 6, 3])], []),
        ([record("AlphaBurned", ["owner", "hot", 70, 5])], [(5, "burn", 70)]),
        ([record("AlphaRecycled", ["owner", "hot", 70, 5])], [(5, "burn", 70)]),
        (
            [record("SubnetOwnerChanged", {"netuid": 5, "old_coldkey": "a", "new_coldkey": "b"})],
            [(5, "changed", 0)],
        ),
        (
            [record("ColdkeySwapped", {"old_coldkey": "a", "new_coldkey": "owner"})],
            [(5, "changed", 0)],
        ),
        ([record("ColdkeySwapped", {"old_coldkey": "a", "new_coldkey": "b"})], []),
    ],
)
def test_what_each_event_says_of_an_owner(records, found):
    assert [event[2:] for event in events.owner_events(1, records, {5: "owner"})] == found


def test_a_short_counts_the_tao_it_lifted_too():
    def lending(name: str, who: str, **tao: int) -> dict:
        return record(name, {"who": who, "netuid": 5, **tao}, "Lending")

    records = [
        lending("ShortLifted", "a", lifted_tao=50),
        lending("PositionOpened", "a", proceeds=48),
        lending("ShortLiftReturned", "b", lifted_tao=30),
        lending("PositionClosed", "b", cost=31),
        # From before shorts lifted TAO.
        lending("ShortExpired", "c", tao_spent=7),
        lending("BuyLongClosed", "a", lifted_tao=20),
    ]
    assert events.leverage_moves(records) == [
        (1, 5, "short_opened", 98),
        (3, 5, "short_closed", 61),
        (4, 5, "short_closed", 7),
        (5, 5, "long_closed", 20),
    ]
