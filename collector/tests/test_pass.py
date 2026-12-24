"""Recorded chain reads go in, the pass JSON comes out.

Expected values were decoded by hand from the fixture's raw little-endian bytes.
"""

import asyncio
import json
import sqlite3
from contextlib import closing

import pytest
from bittensor._transport import SubstrateConnection
from bittensor._transport.errors import SubstrateRequestException
from conftest import prefix, subnet, undeclared

from collector.collect import PassFailed
from collector.wire import Replay


def test_pass_json_carries_the_pass_and_every_subnet(collect):
    document = collect.run(commit="abc1234")

    assert document["version"] == 1
    assert document["pass"] == {
        "block": 9787326,
        "time": "2026-12-23T18:59:24Z",
        "spec": 602,
        "commit": "abc1234",
    }
    assert [s["netuid"] for s in document["subnets"]] == list(range(1, 143))
    chutes = subnet(document, 64)
    assert (chutes["registered_at"], chutes["name"]) == (4531295, "Chutes")
    assert readings(chutes) == {
        "pool_tao": {"value": 179118.600972147, "status": "ok"},
        "alpha_price": {"value": 0.055148837, "status": "ok"},
    }


def test_pass_json_carries_the_network_figures(collect):
    assert collect.run()["network"] == {
        "tao_usd": {"value": 167.135366083, "status": "ok"},
        "subnet_limit": {"value": 160, "status": "ok"},
        "median_change_7d": {
            "value": None,
            "status": "blank",
            "reason": "No subnet has a 7d change.",
        },
    }


def readings(subnet: dict) -> dict:
    """The figures that are chain readings. test_windows.py covers the others."""
    return {name: subnet["figures"][name] for name in ("pool_tao", "alpha_price")}


# Failures. Each test damages a recorded response, so the SDK's real decoding runs on it.


def storage(chain, item: str) -> "StorageRows":
    """The recorded raw values of one map."""
    start = prefix("SubtensorModule", item)
    for request, answer in chain.responses.items():
        method, params = json.loads(request)
        if method == "state_queryStorageAt" and params[0][0].startswith(start):
            return StorageRows(answer["result"][0]["changes"])
    raise AssertionError(f"{item} is not in the fixture")


class StorageRows:
    def __init__(self, rows: list[list]):
        self.rows = rows

    def drop(self, netuid: int) -> None:
        self.rows.remove(self._row(netuid))

    def truncate(self, netuid: int) -> None:
        row = self._row(netuid)
        row[1] = row[1][:6]

    def set(self, netuid: int, value: int) -> None:
        self._row(netuid)[1] = "0x" + value.to_bytes(8, "little").hex()

    def _row(self, netuid: int) -> list:
        return next(r for r in self.rows if r[0].endswith(netuid.to_bytes(2, "little").hex()))


def move_to_next_block(chain) -> None:
    """Serve the same state as if it were one block later."""
    head = answer_to(chain, "chain_getFinalizedHead", None)["result"]
    header = answer_to(chain, "chain_getHeader", head)["result"]
    header["number"] = hex(int(header["number"], 16) + 1)


def answer_to(chain, method: str, first_param: str | None) -> dict:
    for request, answer in chain.responses.items():
        name, params = json.loads(request)
        if name == method and (params[0] if params else None) == first_param:
            return answer
    raise AssertionError(f"{method} {first_param} is not in the fixture")


def test_missing_key_blanks_the_figure_and_no_other(chain, collect):
    storage(chain, "SubnetTAO").drop(64)

    document = collect.run()

    assert readings(subnet(document, 64)) == {
        "pool_tao": {
            "value": None,
            "status": "blank",
            "reason": "The chain has no value for this subnet.",
        },
        "alpha_price": {"value": 0.055148837, "status": "ok"},
    }
    assert subnet(document, 1)["figures"]["pool_tao"] == {"value": 19851.873899909, "status": "ok"}


def test_decode_error_blanks_the_figure(chain, collect):
    storage(chain, "SubnetTAO").truncate(64)

    figures = subnet(collect.run(), 64)["figures"]

    assert figures["pool_tao"] == {
        "value": None,
        "status": "blank",
        "reason": "The chain read failed.",
    }
    assert figures["alpha_price"]["status"] == "ok"


def test_missing_tao_price_blanks_it_and_no_other(chain, collect):
    key = prefix("SubtensorModule", "TaoUsdPrice")
    answer_to(chain, "state_getStorageHash", key)["result"] = None
    answer_to(chain, "state_getStorageAt", key)["result"] = None

    document = collect.run()

    assert document["network"]["tao_usd"] == {
        "value": None,
        "status": "blank",
        "reason": "The chain read failed.",
    }
    assert document["network"]["subnet_limit"]["value"] == 160
    assert subnet(document, 64)["figures"]["pool_tao"]["status"] == "ok"


def test_failed_view_call_blanks_the_figure(chain, collect):
    answer = answer_to(chain, "state_call", "SwapRuntimeApi_current_alpha_price_all")
    del answer["result"]
    answer["error"] = {"code": 4003, "message": "Client error: Execution failed"}

    figures = subnet(collect.run(), 64)["figures"]

    assert figures["alpha_price"]["status"] == "blank"
    assert figures["pool_tao"]["status"] == "ok"


def test_subnet_without_an_identity_has_no_name(chain, collect):
    storage(chain, "SubnetIdentitiesV3").drop(64)

    assert subnet(collect.run(), 64)["name"] is None


def test_missing_registration_block_fails_the_pass(chain, collect):
    collect.run(commit="first")
    storage(chain, "NetworkRegisteredAt").drop(64)

    with pytest.raises(PassFailed, match="subnet 64"):
        collect.run(commit="second")

    kept = json.loads((collect.data / "pass.json").read_text())
    assert kept["pass"]["commit"] == "first"


def test_missing_block_time_fails_the_pass(chain, collect):
    # The SDK would decode this as the chain default, 1970.
    key = prefix("Timestamp", "Now")
    answer_to(chain, "state_getStorageHash", key)["result"] = None
    answer_to(chain, "state_getStorageAt", key)["result"] = None

    with pytest.raises(PassFailed, match="Timestamp.Now"):
        collect.run()


def test_empty_subnet_list_fails_the_pass(chain, collect):
    answer_to(chain, "state_getKeysPaged", prefix("SubtensorModule", "NetworksAdded"))[
        "result"
    ] = []

    with pytest.raises(PassFailed, match="no subnets"):
        collect.run()


def test_endpoint_lost_during_a_pass_fails_the_pass(chain, collect, monkeypatch):
    """The socket drops at the names read, then the endpoint answers the redial with HTTP 503."""
    replay_connect = chain.connect

    async def connect(url):
        if chain.requests:
            # What the SDK's own dial raises for a refused handshake.
            raise SubstrateRequestException("RPC endpoint rejected the handshake (HTTP 503)")
        return await replay_connect(url)

    async def recv():
        if any(prefix("SubtensorModule", "SubnetIdentitiesV3") in str(r) for r in chain.requests):
            if chain._queue.empty():
                raise ConnectionError("dropped")
        return await chain._queue.get()

    monkeypatch.setattr(chain, "connect", connect)
    monkeypatch.setattr(chain, "recv", recv)

    with pytest.raises(PassFailed, match="503"):
        collect.run()
    assert not (collect.data / "pass.json").exists()


PUBLIC = "wss://entrypoint-finney.opentensor.ai:443"
ARCHIVE = "wss://archive.chain.opentensor.ai:443"
ONFINALITY = "wss://bittensor-finney.api.onfinality.io/public-ws"


def test_failed_endpoints_move_the_pass_to_the_next_in_order(chain, collect, monkeypatch):
    dialled = []
    replay_connect = chain.connect

    async def connect(url):
        dialled.append(url)
        if url != ONFINALITY:
            raise ConnectionRefusedError("refused")
        return await replay_connect(url)

    monkeypatch.setattr(chain, "connect", connect)

    assert subnet(collect.run(), 64)["name"] == "Chutes"
    assert dialled == [PUBLIC, ARCHIVE, ONFINALITY]


def test_silent_endpoint_is_given_up(chain, collect, monkeypatch):
    replay_connect = chain.connect

    class Silent(Replay):
        async def recv(self):
            await asyncio.Event().wait()

    async def connect(url):
        return await (Silent({}).connect(url) if url == PUBLIC else replay_connect(url))

    monkeypatch.setattr(chain, "connect", connect)
    monkeypatch.setattr("collector.collect.ENDPOINT_SECONDS", 1)

    assert subnet(collect.run(), 64)["name"] == "Chutes"


def test_undeclared_reads_are_caught(chain):
    """Proves the check that the `chain` fixture runs after every test."""

    async def read_around_the_registry():
        async with SubstrateConnection("ws://replay", connect_factory=chain.connect) as connection:
            head = await connection.get_chain_finalised_head()
            for read in (
                connection.query("SubtensorModule", "TotalNetworks", [], head),
                connection.query_map("SubtensorModule", "SubnetAlphaIn", [], head),
                connection.query_batch("SubtensorModule", "SubnetOwner", [[1]], head),
                connection.runtime_call("SwapRuntimeApi", "current_alpha_price", [1], head),
            ):
                with pytest.raises(SubstrateRequestException):
                    await read

    asyncio.run(read_around_the_registry())

    caught = undeclared(chain.requests)
    chain.requests.clear()
    assert [read[:66] for read in caught] == [
        prefix("SubtensorModule", "TotalNetworks"),
        prefix("SubtensorModule", "SubnetAlphaIn"),
        prefix("SubtensorModule", "SubnetOwner"),
        "SwapRuntimeApi_current_alpha_price",
    ]


def rows(collect, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(f"file:{collect.data}/store.sqlite3?mode=ro", uri=True)) as db:
        return db.execute(sql).fetchall()


def test_store_keeps_the_pass_and_every_figure_with_its_status(chain, collect):
    storage(chain, "SubnetTAO").drop(64)
    collect.run(commit="abc1234")

    assert rows(collect, "SELECT block, time_ms, spec, commit_id FROM pass") == [
        (9787326, 1798052364000, 602, "abc1234")
    ]
    assert rows(
        collect,
        "SELECT registered_at, figure, value, status FROM figure WHERE netuid = 64 ORDER BY figure",
    ) == [
        (4531295, "against_median_7d", None, "blank"),
        (4531295, "alpha_price", 55148837, "ok"),
        (4531295, "change_30d", None, "blank"),
        (4531295, "change_7d", None, "blank"),
        (4531295, "drawdown_90d", None, "blank"),
        (4531295, "pool_tao", None, "blank"),
    ]
    assert rows(collect, "SELECT count(*) FROM figure") == [(142 * 6,)]
    assert rows(collect, "SELECT figure, value, status FROM network_figure ORDER BY figure") == [
        ("median_change_7d", None, "blank"),
        ("subnet_limit", 160, "ok"),
        ("tao_usd", 167135366083, "ok"),
    ]


def test_store_is_wal_and_tracks_its_migration(collect):
    collect.run()
    collect.run()  # A second start must not apply the migration again.

    assert rows(collect, "PRAGMA journal_mode") == [("wal",)]
    assert rows(collect, "PRAGMA user_version") == [(4,)]
    assert rows(collect, "SELECT count(*) FROM pass") == [(1,)]


def test_reregistered_netuid_is_a_new_subnet_in_the_store(chain, collect):
    collect.run()
    move_to_next_block(chain)
    storage(chain, "NetworkRegisteredAt").set(64, 9787327)
    collect.run()

    assert rows(
        collect,
        "SELECT registered_at, count(*) FROM figure WHERE netuid = 64 AND figure = 'pool_tao'"
        " GROUP BY registered_at",
    ) == [(4531295, 1), (9787327, 1)]
