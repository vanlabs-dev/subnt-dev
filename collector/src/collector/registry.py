"""Every chain read a pass makes. A pass reads exactly this list and nothing else."""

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
    "networks": Read("map", "SubtensorModule", "NetworksAdded"),
    "registered_at": Read("map", "SubtensorModule", "NetworkRegisteredAt"),
    "names": Read(
        "map",
        "SubtensorModule",
        "SubnetIdentitiesV3",
        lambda rows: {netuid: identity["subnet_name"] for netuid, identity in rows.items()},
    ),
    "pool_tao": Read("map", "SubtensorModule", "SubnetTAO"),
    "alpha_price": Read(
        "view",
        "SwapRuntimeApi",
        "current_alpha_price_all",
        lambda rows: {row["netuid"]: row["price"] for row in rows},
    ),
}
