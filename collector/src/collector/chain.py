"""Reads the registry at one block.

This uses the SDK's transport connection, not its public `Subtensor` client. The client reads
token symbols on connect, which the registry does not declare, and it has no way to replay
recorded responses.
"""

from dataclasses import dataclass
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.errors import SubstrateRequestException

from collector.registry import READS, Read

PUBLIC_RPC = "wss://entrypoint-finney.opentensor.ai:443"

# In the order a pass tries them. The last two are archives.
ENDPOINTS = (
    PUBLIC_RPC,
    "wss://archive.chain.opentensor.ai:443",
    "wss://bittensor-finney.api.onfinality.io/public-ws",
)


@dataclass(frozen=True)
class ReadFailure:
    detail: str


@dataclass(frozen=True)
class Readings:
    block: int
    block_hash: str
    # The runtime that produced the block, which is the one in its parent's state.
    spec: int
    # One entry for each name in READS.
    results: dict[str, Any | ReadFailure]


async def take_readings(
    endpoint: str = PUBLIC_RPC, block: int | None = None, connect_factory=None
) -> Readings:
    """Connect, then read every declared item at `block`, or at the finalized head."""
    async with SubstrateConnection(endpoint, connect_factory=connect_factory) as connection:
        if block is None:
            block_hash = await connection.get_chain_finalised_head()
        else:
            block_hash = await connection.get_block_hash(block)
        return await read_block(connection, block_hash)


async def read_block(connection: SubstrateConnection, block_hash: str) -> Readings:
    """Read every declared item at one block. Live and backfilled passes both read here."""
    header = await connection.rpc_request("chain_getHeader", [block_hash])
    spec = await connection.runtime_spec_version(header["parentHash"])
    results = {name: await _read(connection, read, block_hash) for name, read in READS.items()}
    return Readings(int(header["number"], 16), block_hash, spec, results)


async def _read(connection: SubstrateConnection, read: Read, block_hash: str) -> Any | ReadFailure:
    try:
        return read.parse(await _fetch(connection, read, block_hash))
    except SubstrateRequestException as error:
        # A view that failed inside the runtime fails the same on every endpoint. Any other error
        # is the endpoint's own, such as a rate limit, so the whole pass moves on.
        if error.payload is None or "Execution failed" not in str(error):
            raise
        return _failure(read, error)
    except (ValueError, LookupError, TypeError, AttributeError) as error:
        # The chain answered, but the value is missing or does not decode.
        return _failure(read, error)


def _failure(read: Read, error: Exception) -> ReadFailure:
    return ReadFailure(f"{read.container}.{read.item}: {type(error).__name__}: {error}")


async def _fetch(connection: SubstrateConnection, read: Read, block_hash: str) -> Any:
    if read.kind == "map":
        pairs = await connection.query_map(
            read.container, read.item, [], block_hash, page_size=1000
        )
        return {key: value async for key, value in pairs}
    if read.kind == "view":
        return await connection.runtime_call(read.container, read.item, [], block_hash)
    # The SDK decodes a missing key as the chain default, so check that the key exists.
    if not await connection.storage_exists(read.container, read.item, [], block_hash):
        raise LookupError("no value in storage")
    return await connection.query(read.container, read.item, [], block_hash)
