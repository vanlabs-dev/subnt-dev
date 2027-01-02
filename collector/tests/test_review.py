"""An upgrade past the Reviewed spec puts figures in doubt, and a merged review clears them.

The runtime of spec 609 here is the recorded one of 602 with another number.
"""

import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from conftest import FIXTURE, RECORDED_AT, RECORDED_BLOCK, SCREEN_AT, figure, rows, storage, subnet
from test_shapes import altered, own_metadata  # noqa: F401

from collector import flow, kept, recompute, review, sources, specs, store, tags, wire
from collector.collect import (
    network_formulas,
    network_tables,
    run_pass,
    subnet_formulas,
    subnet_tables,
)
from collector.model import CHAIN_BACKUPS, DAY_MS
from collector.readings import Blank, SubnetReadings
from collector.registry import READS
from collector.versions import Version, covering

GATES = "pallets/subtensor/src/coinbase/subnet_emissions.rs"
RESERVES = "pallets/subtensor/src/staking/stake_utils.rs"


@pytest.fixture
def upgrade(chain):
    chain.responses = altered(chain.responses, "", "")


@pytest.fixture
def watch_tags(tmp_path):
    def run(get) -> None:
        with store.open_store(tmp_path / "store.sqlite3") as db:
            specs.watch_tags(db, get)

    return run


def statuses(document: dict) -> dict[str, set[str]]:
    """The statuses of each figure that has a value, over all subnets."""
    found: dict[str, set[str]] = {}
    groups = [document["network"]]
    for one in document["subnets"]:
        groups += [one["figures"], one["flags"]]
    for group in groups:
        for name, one in group.items():
            if one["value"] is not None:
                found.setdefault(name, set()).add(one["status"])
    return found


def test_a_reviewed_spec_leaves_every_figure_as_it_is(collect):
    document = collect.run()
    assert document["pass"]["reviewed_spec"] == 608
    assert document["pass"]["unreviewed"] == 0
    assert {status for found in statuses(document).values() for status in found} == {"ok"}


def test_every_figure_is_unreviewed_while_the_new_spec_has_no_tag(collect, chain):
    before = collect.run()
    chain.responses = altered(chain.responses, "", "")
    document = collect.run()

    found = statuses(document)
    assert set(map(frozenset, found.values())) == {frozenset({"unreviewed"})}
    assert document["pass"]["reviewed_spec"] == 608
    assert document["pass"]["unreviewed"] == len(found)
    # They still show, and still make signals.
    now = figure(document, "pool_tao")
    assert now["value"] == figure(before, "pool_tao")["value"]
    assert now["reason"] == "The changes of upgrade 609 are not known yet."
    assert subnet(document, 3)["red_signals"] == subnet(before, 3)["red_signals"]


def test_a_blank_figure_stays_blank(collect, chain, upgrade):
    storage(chain, "SubnetTAO").drop(64)
    assert figure(collect.run(), "pool_tao")["status"] == "blank"


def test_with_a_tag_only_the_figures_whose_source_changed_are_unreviewed(
    collect, upgrade, watch_tags
):
    collect.run()
    watch_tags(lambda old, new: [GATES] if (old, new) == (608, 609) else [])
    document = collect.run()

    found = statuses(document)
    assert found["flow_rank"] == found["gate_multiplier"] == {"unreviewed"}
    assert found["pool_tao"] == found["alpha_price"] == found["owner_exit_drop"] == {"ok"}
    assert "changed the source of this figure" in figure(document, "flow_rank")["reason"]
    assert document["pass"]["unreviewed"] == sum(s == {"unreviewed"} for s in found.values())


def test_a_window_figure_is_unreviewed_with_what_it_is_made_from():
    assert review.with_windows({"long_held_premium"}) == {
        "long_held_premium",
        "change_7d_longs_out",
        "change_30d_longs_out",
        "net_longs_24h",
    }
    assert {"net_flow_7d", "chain_buys"} <= review.with_windows({"pool_tao"})


def test_a_tag_that_is_missing_is_asked_for_again(collect, upgrade, watch_tags, tmp_path, caplog):
    collect.run()

    def no_tag(old, new):
        raise tags.NoTag("Subtensor has no tag v609")

    watch_tags(no_tag)
    assert "no tag v609" in caplog.text
    asked = []
    watch_tags(lambda *specs: asked.append(specs) or [GATES])
    watch_tags(lambda *specs: asked.append(specs) or [GATES])
    assert asked == [(608, 609)]


def test_the_tag_diff_sees_added_edited_and_removed_pallet_files():
    trees = {
        602: {"pallets/a.rs": "1", "pallets/b.rs": "1", "pallets/c.rs": "1", "runtime/d.rs": "1"},
        603: {"pallets/a.rs": "1", "pallets/b.rs": "2", "pallets/m/e.rs": "1", "runtime/d.rs": "2"},
    }
    changed = tags.changed_paths(602, 603, trees.__getitem__)
    assert changed == ["pallets/b.rs", "pallets/c.rs", "pallets/m/e.rs"]
    path_map = {"pallets/b.rs": ["price"], "pallets/m/": ["price", "pool"], "pallets/a.rs": ["x"]}
    assert tags.affected(path_map, changed) == {
        "pool": ["pallets/m/e.rs"],
        "price": ["pallets/b.rs", "pallets/m/e.rs"],
    }


# After the review


@pytest.fixture
def merge_review(tmp_path, chain, monkeypatch):
    """Raise the Reviewed spec to 609 and start the collector on the same store."""

    def run() -> None:
        monkeypatch.setattr(review, "REVIEWED_SPEC", 609)
        chain.requests.clear()
        with store.open_store(tmp_path / "store.sqlite3") as db:
            recompute.run(db, "fix", lambda: None)
        assert chain.requests == []

    return run


FIGURES = "SELECT netuid, figure, value, status, reason FROM figure ORDER BY netuid, figure"
NETWORK = "SELECT figure, value, status, reason FROM network_figure ORDER BY figure"
SIGNALS = "SELECT netuid, name, detail FROM signal ORDER BY netuid, name"


def test_a_review_clears_the_marks_of_past_passes_with_no_chain_call(
    collect, chain, merge_review, tmp_path
):
    collect.run()
    reviewed = [rows(tmp_path, sql) for sql in (FIGURES, NETWORK, SIGNALS)]
    chain.responses = altered(chain.responses, "", "")
    collect.run()
    assert rows(tmp_path, FIGURES) != reviewed[0]

    merge_review()
    assert [rows(tmp_path, sql) for sql in (FIGURES, NETWORK, SIGNALS)] == reviewed
    assert rows(tmp_path, "SELECT count(*) FROM kept_reading") == [(0,)]
    assert rows(tmp_path, "SELECT count(*) FROM slot") == [(1,)]
    assert collect.run()["pass"]["unreviewed"] == 0


def test_past_passes_get_the_formula_that_the_review_added(
    collect, upgrade, merge_review, monkeypatch, tmp_path
):
    collect.run()
    fixed = (*flow.FORMULAS["flow_rank"], Version(609, lambda subnet: 1000 + subnet.netuid))
    monkeypatch.setitem(flow.FORMULAS, "flow_rank", fixed)
    merge_review()
    assert rows(
        tmp_path, "SELECT value, status FROM figure WHERE figure = 'flow_rank' AND netuid = 64"
    ) == [(1064, "ok")]


def test_a_read_that_a_kept_pass_did_not_make_blanks_only_its_figure(
    collect, upgrade, merge_review, monkeypatch, tmp_path
):
    collect.run()
    fixed = (*flow.FORMULAS["flow_rank"], Version(609, lambda subnet: subnet["new_read"]))
    monkeypatch.setitem(flow.FORMULAS, "flow_rank", fixed)
    merge_review()
    found = (
        "SELECT figure, status FROM figure WHERE netuid = 64"
        " AND figure IN ('flow_rank', 'pool_tao')"
    )
    assert rows(tmp_path, found) == [("flow_rank", "blank"), ("pool_tao", "ok")]


def test_a_past_pass_gets_the_same_windows_as_when_it_was_live(past, screen, monkeypatch, tmp_path):
    """The passes after it, with other pools, must not count."""
    monkeypatch.setattr(review, "REVIEWED_SPEC", 601)
    past.price = lambda netuid, time_ms: netuid * 10**6 + time_ms // 10**7
    past.clock.now = SCREEN_AT / 1000
    screen.fill()
    screen.live()
    windows = (
        "SELECT figure, value FROM figure WHERE netuid = 64 AND block = "
        "(SELECT min(block) FROM pass WHERE origin = 'live')"
        " AND (figure LIKE '%7d%' OR figure IN ('chain_buys', 'drawdown_90d'))"
    )
    before = rows(tmp_path, windows)
    assert ("net_flow_7d", None) not in before
    past.price = lambda netuid, time_ms: netuid * 10**8
    for _ in range(3):
        past.clock.now += 1800
        with store.open_store(tmp_path / "store.sqlite3") as db:
            run_pass(db, tmp_path, "abc", connect_factory=past.connect, now=lambda: past.clock.now)
    monkeypatch.setattr(review, "REVIEWED_SPEC", 602)
    with store.open_store(tmp_path / "store.sqlite3") as db:
        recompute.run(db, "fix", lambda: None)
    assert rows(tmp_path, windows) == before


def test_the_kept_readings_hold_no_account(collect, upgrade, tmp_path):
    collect.run()
    with closing(sqlite3.connect(tmp_path / "store.sqlite3")) as db:
        [(blob,)] = db.execute("SELECT readings FROM kept_reading").fetchall()
    held = kept.load(blob).results
    assert not kept.ACCOUNT.search(repr(held))
    # The same account still is the same.
    assert held["owners"][64].startswith("account ")
    assert set(held["king_owners"]) <= set(held["king"].values())


def test_a_reviewed_pass_keeps_no_readings(collect, tmp_path):
    collect.run()
    assert rows(tmp_path, "SELECT count(*) FROM kept_reading") == [(0,)]


# Formula versions


def test_a_pass_uses_the_formula_for_its_own_spec():
    versions = (Version(506, "old"), Version(600, "new"))
    assert [covering(versions, spec) for spec in (506, 599, 600, 602)] == [
        "old",
        "old",
        "new",
        "new",
    ]
    with pytest.raises(Blank, match="no formula for Spec 505"):
        covering(versions, 505)


def test_a_backfilled_pass_before_spec_600_has_no_flow_rank(past, screen, tmp_path):
    past.upgraded_at = RECORDED_BLOCK - 7200
    screen.fill()
    found = rows(
        tmp_path,
        "SELECT DISTINCT spec, f.value IS NULL, f.reason FROM figure f JOIN pass USING (block)"
        " WHERE figure = 'flow_rank' AND netuid = 64 ORDER BY spec",
    )
    assert found == [(492, 1, "This figure has no formula for Spec 492."), (602, 0, None)]


def test_every_formula_version_has_a_fixture_in_its_range():
    """The fixture must also give it a value for some subnet."""
    readings = {}
    for path in Path(FIXTURE).parent.glob("spec-*.json.gz"):
        held = wire.readings(path)
        readings[held.spec] = held
    tables = [subnet_tables(), network_tables()]
    lacking = []
    for table in tables:
        for name, versions in table.items():
            for at, version in enumerate(versions):
                stop = versions[at + 1].first if at + 1 < len(versions) else float("inf")
                within = [r for spec, r in readings.items() if version.first <= spec < stop]
                if not any(gives_value(name, held) for held in within):
                    lacking.append(f"{name} from spec {version.first}")
    assert lacking == []


def gives_value(name: str, held) -> bool:
    network = network_formulas("live", held.spec)
    formula = network.get(name) or subnet_formulas("live", held.spec)[name]
    asked = [held] if name in network else [SubnetReadings(held, n) for n in range(1, 143)]
    for one in asked:
        try:
            formula(one)
            return True
        except Blank:
            pass
    return False


# The path map


def test_the_committed_path_map_is_that_of_the_code():
    """After a change to a formula or sources.py, run `write-fingerprint` on the newest fixture."""
    assert sources.path_map(wire.readings(FIXTURE)) == review.PATHS


def test_every_read_and_figure_has_its_sources():
    assert sources.SOURCES.keys() == READS.keys()
    assert [name for name, paths in sources.SOURCES.items() if not paths] == ["time_ms"]
    mapped = {name for names in review.PATHS.values() for name in names}
    assert mapped == {*subnet_formulas("live", 602), *network_formulas("live", 602)}
    made_from = {name for _, names in review.WINDOWS.values() for name in names}
    assert made_from <= mapped


def test_window_figures_are_all_known(collect):
    document = collect.run()
    shown = {*document["network"], *document["subnets"][0]["figures"]}
    mapped = {name for names in review.PATHS.values() for name in names}
    assert shown - mapped == {*review.WINDOWS, *CHAIN_BACKUPS}


# Breaks


@pytest.mark.parametrize(
    ("days_ago", "marked"),
    [
        (0.5, {"change_24h", "usual_move", "change_7d", "change_30d", "against_median_7d"}),
        (3, {"usual_move", "change_7d", "change_30d", "against_median_7d"}),
        (10, {"usual_move", "change_30d"}),
        (40, set()),
    ],
)
def test_a_break_marks_the_windows_that_cross_it(past, screen, monkeypatch, days_ago, marked):
    monkeypatch.setattr(review, "BREAKS", [{"figure": "alpha_price", "spec": 600}])
    past.upgraded_at = past.block_at(RECORDED_AT * 1000 - days_ago * DAY_MS)
    screen.fill()
    document = screen.live()

    figures = subnet(document, 64)["figures"]
    found = {n for n, one in figures.items() if one["status"] == "break"}
    # A subnet with no longs has a Long-held premium of zero, so these cross it too.
    assert found - {"change_7d_longs_out", "change_30d_longs_out"} == marked
    assert (document["network"]["median_change_7d"]["status"] == "break") == (days_ago < 7)
    if marked:
        assert figures["change_30d"]["value"] is not None
        assert "Upgrade 600 changed what this reads" in figures["change_30d"]["reason"]


def test_a_break_on_another_reading_marks_nothing(past, screen, monkeypatch):
    monkeypatch.setattr(review, "BREAKS", [{"figure": "emission_counter", "spec": 600}])
    past.upgraded_at = past.block_at(RECORDED_AT * 1000 - 3 * DAY_MS)
    screen.fill()
    assert figure(screen.live(), "change_7d")["status"] == "ok"


def test_every_declared_break_is_one_that_a_window_reads():
    made_from = {n for days, names in review.WINDOWS.values() if days in (7, 30) for n in names}
    for one in review.BREAKS:
        assert one["figure"] in made_from and one["spec"] <= review.REVIEWED_SPEC
