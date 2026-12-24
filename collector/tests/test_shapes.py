"""An upgrade that changes the form of a read blanks what uses it, and testnet shows it first.

The runtimes here are the recorded one with a name in its metadata altered, at a later Spec.
"""

import json
from pathlib import Path

import pytest
from conftest import FIXTURE, RECORDED_AT, rows, subnet
from test_owner import ACCOUNT

from collector import shapes, specs, store, wire
from collector.events import LEVERAGE_EVENTS
from collector.readings import READ_FAILED, SHAPE_CHANGED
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
            text = text.replace(f'"specVersion": {SPEC}', f'"specVersion": {SPEC + 1}')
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


def test_the_committed_fingerprint_is_that_of_the_registry():
    """After a change to the registry, run `write-fingerprint` on the newest fixture."""
    found = shapes.fingerprint(wire.runtime(FIXTURE))
    assert json.loads(json.dumps(found)) == shapes.FINGERPRINT


def test_the_fingerprint_has_every_declared_read():
    declared = {shapes.key(read) for read in shapes.READS.values()}
    declared |= set().union(*map(shapes.event_keys, shapes.EVENT_GROUPS))
    assert set(shapes.FINGERPRINT["shapes"]) == declared
    assert set(LEVERAGE_EVENTS) < set(shapes.EVENT_GROUPS["leverage"]["Lending"])


def test_a_spec_with_the_same_shapes_blanks_nothing(chain, collect, alerts):
    before = collect.run()
    chain.responses = altered(chain.responses, "", "")
    after = collect.run()
    assert after["pass"]["spec"] == SPEC + 1
    assert after["subnets"][3]["figures"] == before["subnets"][3]["figures"]
    assert alerts() == ["new spec 603 on the main chain: no shape changed"]


def test_a_changed_type_blanks_only_what_reads_it(chain, collect, alerts):
    before = subnet(collect.run(), 64)
    chain.responses = altered(chain.responses, "effective_price", "effective_prise")
    document = collect.run()

    blanked = shape_blanks(document)
    assert blanked
    after = subnet(document, 64)
    for group in ("figures", "flags"):
        for name, figure in after[group].items():
            if name not in blanked:
                assert figure == before[group][name], name
    assert alerts() == [
        "new spec 603 on the main chain: changed SubnetInfoRuntimeApi.get_all_emission_gate_info",
        f"figures blank on a shape change at spec 603: {', '.join(sorted(blanked))}",
    ]
    # Each is said once.
    collect.run()
    assert len(alerts()) == 2


def test_a_removed_item_blanks_only_what_reads_it(chain, collect, alerts):
    chain.responses = altered(chain.responses, "MinerBurned", "MinerBurnee")
    document = collect.run()
    assert "emission_burn_high" in shape_blanks(document)
    assert subnet(document, 64)["figures"]["pool_tao"]["status"] == "ok"
    first, second = alerts()
    assert first == (
        "new spec 603 on the main chain:"
        " removed SubtensorModule.MinerBurned; added SubtensorModule.MinerBurnee"
    )
    assert second.startswith("figures blank on a shape change at spec 603: ")


def test_an_added_item_is_only_recorded(chain, collect, alerts, tmp_path):
    # `TotalStake` is there already. To the fingerprint, its new name is an item that was added.
    chain.responses = altered(chain.responses, "TotalStake", "TotalStakf")
    assert shape_blanks(collect.run()) == set()
    assert alerts() == ["new spec 603 on the main chain: added SubtensorModule.TotalStakf"]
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
    assert alerts()[0].startswith("new spec 603 on the main chain: removed SubtensorModule.Netw")


def test_the_reviewed_spec_is_recorded_without_an_alert(collect, alerts, tmp_path):
    collect.run()
    collect.run()
    assert rows(tmp_path, "SELECT chain, spec, blanks_alerted FROM spec") == [("main", 602, 0)]
    assert alerts() == []


def test_a_reason_tells_a_changed_shape_from_a_failed_read():
    assert SHAPE_CHANGED != READ_FAILED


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
        "new spec 603 on testnet: changed SubnetInfoRuntimeApi.get_all_emission_gate_info"
    ]
    assert rows(tmp_path, "SELECT chain, spec FROM spec ORDER BY chain") == [
        ("main", 602),
        ("testnet", 603),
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


def test_testnet_that_is_down_does_not_stop_anything(watch, alerts, caplog, tmp_path):
    watch(Replay({}))
    assert "testnet failed" in caplog.text
    assert alerts() == []
    assert rows(tmp_path, "SELECT * FROM spec") == []


def test_the_fingerprint_holds_no_account():
    assert not ACCOUNT.search(Path(shapes.FILE).read_text())
