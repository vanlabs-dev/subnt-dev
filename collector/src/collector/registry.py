"""Every chain read. A pass makes the reads in READS, and reads EVENTS at each new block."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal


@dataclass(frozen=True)
class Read:
    kind: Literal["value", "map", "view"]
    # Pallet and storage item, or runtime API and method.
    container: str
    item: str
    # Turns the decoded chain value into the form a pass uses. It must raise on a missing field.
    parse: Callable[[Any], Any] = lambda value: value


READS: dict[str, Read] = {
    "time_ms": Read("value", "Timestamp", "Now"),
    "added": Read("map", "SubtensorModule", "NetworksAdded"),
    "registered_at": Read("map", "SubtensorModule", "NetworkRegisteredAt"),
    "names": Read(
        "map",
        "SubtensorModule",
        "SubnetIdentitiesV3",
        lambda rows: {netuid: identity["subnet_name"] for netuid, identity in rows.items()},
    ),
    # The state also holds `accepted`, which rises toward the feed by a small step each block.
    "tao_usd": Read("value", "SubtensorModule", "TaoUsdPrice", lambda state: state["feed"]),
    "subnet_limit": Read("value", "SubtensorModule", "SubnetLimit"),
    "pool_tao": Read("map", "SubtensorModule", "SubnetTAO"),
    "alpha_price": Read(
        "view",
        "SwapRuntimeApi",
        "current_alpha_price_all",
        lambda rows: {row["netuid"]: row["price"] for row in rows},
    ),
}

EVENTS = Read("value", "System", "Events")

# The SubtensorModule events that are stored, with the fields that are kept. All others are dropped.
STORED_EVENTS = {
    "GammaMinted": ("netuid", "tao"),
    "GammaEmissionMinted": ("netuid", "target", "tao"),
}
