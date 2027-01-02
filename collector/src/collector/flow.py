"""Where investor money goes: Net flow, Flow rank and the emission gates.

Net flow is the formula of the spec (#39): the change of the pool's TAO, less emission, plus the
pool tax and the TAO that shorts borrowed. A short's lift takes TAO out of the pool with no trade.
"""

from datetime import UTC, datetime
from typing import NamedTuple

from collector.model import BLOCKS_PER_DAY, BPS, DAY_MS
from collector.readings import Blank, SubnetReadings
from collector.versions import ANY, FIRST_LIVE, Versions, since

ONE = 2**64
BLOCKS_PER_YEAR = 365 * BLOCKS_PER_DAY

# The chain began to count the TAO that emission put in each pool at spec 506, in this block.
COUNTER_FROM_MS = int(datetime(2026, 12, 15, 17, 57, 12, tzinfo=UTC).timestamp() * 1000)


class Ends(NamedTuple):
    """One end of a Net flow window, in rao."""

    pool_tao: int
    # The TAO that emission has put in the pool since the counter began.
    emission_counter: int
    short_lift: int


def net_flow(start: Ends, end: Ends, pool_tax: float) -> float:
    """In percent of the pool at the start of the window."""
    flow = (
        (end.pool_tao - start.pool_tao)
        - (end.emission_counter - start.emission_counter)
        + pool_tax
        + (end.short_lift - start.short_lift)
    )
    return flow / start.pool_tao * 100


def tax_share(bps: int) -> float:
    """The share of a pool that the pool tax burns in one block. The rate is for a year."""
    return 1 - (1 - bps / BPS) ** (1 / BLOCKS_PER_YEAR)


def counted_from(days: int) -> str:
    """The first day on which the emission counter covers a window of `days`."""
    return datetime.fromtimestamp((COUNTER_FROM_MS + days * DAY_MS) / 1000, UTC).strftime(
        "%Y-%m-%d"
    )


def _flow_rank(subnet: SubnetReadings) -> int:
    # Ranks start at 1. The chain gives 0 to a subnet it does not rank.
    if rank := subnet["emission_gates"]["flow_rank"]:
        return rank
    raise Blank("The chain does not rank this subnet.")


def _gate_multiplier(subnet: SubnetReadings) -> float:
    gates = subnet["emission_gates"]
    return gates["price_gate_mult"] / ONE * (gates["flow_gate_mult"] / ONE)


def _emission_counter(subnet: SubnetReadings) -> int:
    counters = subnet.readings.whole("emission_counter")
    if not counters:
        raise Blank("The chain did not count emission yet.")
    # The chain keeps no counter for a subnet that never got emission.
    return counters.get(subnet.netuid, 0)


def _short_lift(subnet: SubnetReadings) -> int:
    return sum(short.lifted_tao for short in subnet.rows("shorts"))


FORMULAS: dict[str, Versions] = {
    # Spec 600 began to weigh pool size, and older ranks do not compare.
    **since(600, {"flow_rank": _flow_rank}),
    **since(
        ANY,
        {
            "gate_multiplier": _gate_multiplier,
            # For Net flow at a later pass.
            "emission_counter": _emission_counter,
            "short_lift": _short_lift,
        },
    ),
}


# For the Network figures. A switch is 1 or 0.
NETWORK: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "price_gate_on": ("flow_params", lambda params: int(params["price_gate_enabled"])),
        "flow_gate_on": ("flow_params", lambda params: int(params["flow_gate_enabled"])),
        # For the Change log.
        "flow_cut_rank": ("flow_params", lambda params: params["bar_rank"]),
        "flow_temperature": ("flow_params", lambda params: params["temperature"] / ONE),
        "flow_decay": ("flow_params", lambda params: params["decay_rate"]),
        "flow_maturity": ("flow_params", lambda params: params["maturity_rate"]),
        "flow_burn_bonus": ("flow_params", lambda params: params["burn_bonus_bps"] / 100),
        "flow_lock_bonus": ("flow_params", lambda params: params["flow_lock_bonus_bps"] / 100),
    },
)
