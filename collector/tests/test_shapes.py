"""An upgrade that changes the form of a read blanks what uses it, and testnet shows it first.

The runtimes here are the recorded one with a name in its metadata altered, at a later Spec.
"""

import asyncio
import json
from pathlib import Path

import pytest
from bittensor._transport import SubstrateConnection
from conftest import FIXTURE, RECORDED_AT, RECORDED_BLOCK, rows, subnet
from test_owner import ACCOUNT

from collector import events, shapes, specs, store, wire
from collector.outflows import Holding, find
from collector.readings import SHAPE_CHANGED
from collector.wire import Replay

SPEC = 602


def altered(responses: dict, old: str, new: str) -> dict:
    """The chain after an upgrade that renamed something in its metadata."""
    assert len(old) == len(new)
    if old:
        # Metadata puts the length before each name, so this finds whole names only.
        mark = bytes([len(old) * 4])
        old, new = ((mark + name.encode()).hex() for name in (old, new))
    found = {}
    for request, answer in responses.items():
        method, params = json.loads(request)
        text = json.dumps(answer)
        if method == "state_getRuntimeVersion":
            text = text.replace(f'"specVersion": {SPEC}', '"specVersion": 608')
        elif params[:1] == ["Metadata_metadata_at_version"]:
            assert old in text
            text = text.replace(old, new)
        found[request] = json.loads(text)
    return found


@pytest.fixture(autouse=True)
def own_metadata(tmp_path_factory, monkeypatch):
    """The SDK keeps metadata by its Spec, and each test here has another for the same one."""
    monkeypatch.setenv("BITTENSOR_RUNTIME_CACHE_DIR", str(tmp_path_factory.mktemp("runtime")))


@pytest.fixture
def alerts(tmp_path):
    path = tmp_path / "logs" / "alerts.log"
    return lambda: (
        [line.split(" ", 1)[1] for line in path.read_text().splitlines()] if path.exists() else []
    )


def shape_blanks(document: dict) -> set[str]:
    """The figures that are blank because a shape changed."""
    groups = [document["network"]]
    for one in document["subnets"]:
        groups += [one["figures"], one["flags"]]
    return {n for g in groups for n, f in g.items() if f.get("reason") == SHAPE_CHANGED}


def values(figures: dict) -> dict:
    """Without the statuses, which a new Spec changes to unreviewed."""
    return {name: figure["value"] for name, figure in figures.items()}


def test_the_committed_fingerprint_is_that_of_the_registry():
    """After a change to the registry, run `write-fingerprint` on the newest fixture."""
    found = shapes.fingerprint(wire.runtime(FIXTURE.with_name("spec-607.json.gz")))
    assert json.loads(json.dumps(found)) == shapes.FINGERPRINT


def test_the_fingerprint_has_every_declared_read():
    declared = {shapes.key(read) for read in shapes.READS.values()}
    declared |= shapes.EVENT_KEYS
    assert set(shapes.FINGERPRINT["shapes"]) == declared


def test_a_spec_with_the_same_shapes_blanks_nothing(chain, collect, alerts):
    before = collect.run()
    chain.responses = altered(chain.responses, "", "")
    after = collect.run()
    assert after["pass"]["spec"] == 608
    assert values(after["subnets"][3]["figures"]) == values(before["subnets"][3]["figures"])
    assert alerts() == ["new spec 608 on the main chain: no shape changed"]


def test_a_changed_type_blanks_only_what_reads_it(chain, collect, alerts):
    before = subnet(collect.run(), 64)
    chain.responses = altered(chain.responses, "effective_price", "effective_prise")
    document = collect.run()

    blanked = shape_blanks(document)
    assert blanked
    after = subnet(document, 64)
    for group in ("figures", "flags"):
        for name, value in values(after[group]).items():
            if name not in blanked:
                assert value == before[group][name]["value"], name
    assert alerts() == [
        "new spec 608 on the main chain: changed SubnetInfoRuntimeApi.get_all_emission_gate_info",
        f"figures blank on a shape change at spec 608: {', '.join(sorted(blanked))}",
    ]
    # Each is said once.
    collect.run()
    assert len(alerts()) == 2


def test_a_removed_item_blanks_only_what_reads_it(chain, collect, alerts):
    chain.responses = altered(chain.responses, "MinerBurned", "MinerBurnee")
    document = collect.run()
    assert "emission_burn_high" in shape_blanks(document)
    assert subnet(document, 64)["figures"]["pool_tao"]["value"]
    first, second = alerts()
    assert first == (
        "new spec 608 on the main chain:"
        " removed SubtensorModule.MinerBurned; added SubtensorModule.MinerBurnee"
    )
    assert second.startswith("figures blank on a shape change at spec 608: ")


def test_an_added_item_is_only_recorded(chain, collect, alerts, tmp_path):
    # `TotalStake` is there already. To the fingerprint, its new name is an item that was added.
    chain.responses = altered(chain.responses, "TotalStake", "TotalStakf")
    assert shape_blanks(collect.run()) == set()
    assert alerts() == ["new spec 608 on the main chain: added SubtensorModule.TotalStakf"]
    [(differs,)] = rows(tmp_path, "SELECT differs FROM spec")
    assert json.loads(differs) == {
        "changed": [],
        "removed": [],
        "added": ["SubtensorModule.TotalStakf"],
    }


def test_a_pass_that_cannot_do_without_the_changed_read_still_alerts(chain, collect, alerts):
    chain.responses = altered(chain.responses, "NetworksAdded", "NetworksAddee")
    with pytest.raises(Exception, match="cannot do without"):
        collect.run()
    assert alerts()[0].startswith("new spec 608 on the main chain: removed SubtensorModule.Netw")


def test_the_reviewed_spec_is_recorded_without_an_alert(collect, alerts, tmp_path):
    collect.run()
    collect.run()
    assert rows(tmp_path, "SELECT chain, spec, blanks_alerted FROM spec") == [("main", 602, 0)]
    assert alerts() == []


@pytest.fixture
def break_shape(monkeypatch):
    """Let the fingerprint differ from the recorded chain in some names."""

    def run(*names: str) -> None:
        other = {name: "another shape" for name in names}
        assert other.keys() <= shapes.FINGERPRINT["shapes"].keys()
        known = {**shapes.FINGERPRINT, "spec": SPEC - 1}
        known["shapes"] = {**known["shapes"], **other}
        monkeypatch.setattr(shapes, "FINGERPRINT", known)
        shapes._compare.cache_clear()

    yield run
    shapes._compare.cache_clear()


@pytest.mark.parametrize(
    ("name", "blanked"),
    [
        ("SubtensorModule.SubnetExcessTao", {"chain_buys"}),
        ("SubtensorModule.PoolLiquidityTaxBps", {"net_flow_7d"}),
        (
            "SwapRuntimeApi.current_alpha_price_all",
            {"change_7d", "change_7d_longs_out", "against_median_7d", "drawdown_90d"},
        ),
        ("SubtensorModule.SubnetOwner", {"owner_alpha", "owner_exit_drop"}),
    ],
)
def test_older_passes_do_not_stand_in_for_a_changed_read(
    past, screen, break_shape, alerts, name, blanked
):
    past.chain_buy = lambda netuid, time_ms: 10**6
    past.owned = lambda netuid, time_ms: 10**12
    screen.fill()
    before = subnet(screen.live(), 64)["figures"]
    assert all(before[one]["status"] == "ok" for one in blanked)

    break_shape(name)
    past.clock.now += 1800
    assert blanked <= shape_blanks(screen.live())
    assert all(one in alerts()[-1] for one in blanked)


@pytest.mark.parametrize(
    "name", ["SubtensorModule.SubnetOwnerChanged event", "SubtensorModule.SubnetTAO"]
)
def test_events_wait_unread_until_the_fingerprint_covers_them(past, break_shape, name):
    async def read() -> dict:
        async with SubstrateConnection("wss://past", connect_factory=past.connect) as connection:
            blocks = range(RECORDED_BLOCK - 5, RECORDED_BLOCK)
            parts = [part async for part in events.read(connection, blocks)]
            return {block: found for part in parts for block, found in part.items()}

    assert len(asyncio.run(read())) == 5
    break_shape(name)
    past.events_read.clear()
    assert asyncio.run(read()) == {}
    assert past.events_read == []


def test_no_outflow_is_claimed_where_the_owner_could_have_changed():
    held = [Holding(10, 0, 100, 1000), Holding(20, 1, 40, 1060)]
    assert find(held, [])
    assert find(held, [range(5, 11), range(21, 30)])
    assert not find(held, [range(12, 14)])


# Testnet


@pytest.fixture
def watch(tmp_path, alerts):
    def run(replay: Replay) -> None:
        with store.open_store(tmp_path / "store.sqlite3") as db:
            specs.watch_testnet(db, tmp_path, lambda: RECORDED_AT, replay.connect)

    return run


def test_testnet_shows_an_upgrade_first_and_once(chain, collect, watch, alerts, tmp_path):
    before = collect.run()
    replay = Replay(altered(chain.responses, "effective_price", "effective_prise"))
    watch(replay)
    assert alerts() == [
        "new spec 608 on testnet: changed SubnetInfoRuntimeApi.get_all_emission_gate_info"
    ]
    assert rows(tmp_path, "SELECT chain, spec FROM spec ORDER BY chain") == [
        ("main", 602),
        ("testnet", 608),
    ]

    # Seen again, it asks for no metadata and says nothing.
    replay.requests.clear()
    watch(replay)
    assert replay.requests == [("state_getRuntimeVersion", [None]), ("chain_getBlockHash", [0])]
    assert len(alerts()) == 1

    # No figure changed on it.
    assert collect.run()["subnets"] == before["subnets"]

    # The main chain moves, and the check runs again there.
    chain.responses = altered(chain.responses, "effective_price", "effective_prise")
    collect.run()
    assert len(alerts()) == 3


def test_testnet_that_cannot_be_compared_does_not_stop_anything(chain, watch, alerts, caplog):
    watch(Replay(altered(chain.responses, "RuntimeEvent", "RuntimeEvenu")))
    assert "testnet failed" in caplog.text
    assert alerts() == []


def test_testnet_that_is_down_does_not_stop_anything(watch, alerts, caplog, tmp_path):
    watch(Replay({}))
    assert "testnet failed" in caplog.text
    assert alerts() == []
    assert rows(tmp_path, "SELECT * FROM spec") == []


def test_the_fingerprint_holds_no_account():
    assert not ACCOUNT.search(Path(shapes.FILE).read_text())
