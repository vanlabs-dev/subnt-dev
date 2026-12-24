"""The published flags of a subnet. Each says yes or no, from the chain alone.

The rules are those of the v1 spec, https://github.com/vanlabs-dev/subnt-dev/issues/39. The spec
gives no age for a new subnet, so `NEW_DAYS` is that of the prototype.
"""

from collector import owner
from collector.model import BLOCKS_PER_DAY
from collector.pressure import SHARE_ONE
from collector.readings import Blank, SubnetReadings
from collector.versions import FIRST_LIVE, Versions, since

OWNER_SHARE_HIGH = 0.30
OWNER_FREE_ABOVE = 0.30
OWNER_EXIT_DROP = 20
EMISSION_BURN_ABOVE = 0.5
NEW_DAYS = 90


def _owner_share_high(subnet: SubnetReadings) -> bool:
    share = subnet["emission_weights"][2] / SHARE_ONE
    # The chain rounds a share down, so an owner that set 30% can hold a hair less.
    return round(share, 4) >= OWNER_SHARE_HIGH


def _owner_free_alpha_high(subnet: SubnetReadings) -> bool:
    stake = subnet["owner_stake"]
    if not stake["total"]:
        return False
    keeps_free = stake["available"] / stake["total"] > OWNER_FREE_ABOVE
    # Rounded, so that a drop of exactly 20% does not fall short in the last digit.
    return keeps_free and round(owner.exit_drop_now(subnet), 6) >= OWNER_EXIT_DROP


def _gamma_diverted(subnet: SubnetReadings) -> bool:
    return any(share for _, share in subnet.or_absent("gamma_shares", []))


def _emission_burn_high(subnet: SubnetReadings) -> bool:
    burn, recycle, _owner, _validator, miner = subnet["emission_weights"]
    destroyed = burn + recycle + miner * subnet.or_absent("miner_burned", 0)
    return destroyed / SHARE_ONE > EMISSION_BURN_ABOVE


def _is_new(subnet: SubnetReadings) -> bool:
    return subnet.readings.block - subnet["registered_at"] < NEW_DAYS * BLOCKS_PER_DAY


def _contested(subnet: SubnetReadings) -> bool:
    """The hotkey with the most Conviction belongs to a coldkey other than the owner's."""
    # The chain names no hotkey on a subnet with no lock.
    king = subnet.or_absent("king", None)
    if king is None:
        return False
    coldkeys = subnet.readings.whole("king_owners")
    if king not in coldkeys:
        raise Blank("The chain has no owner for the hotkey with the most Conviction.")
    return coldkeys[king] != subnet["owners"]


# A switch with no key in the chain is on: that is the runtime's own default for each.
FLAGS: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "owner_share_high": _owner_share_high,
        "owner_free_alpha_high": _owner_free_alpha_high,
        "gamma_diverted": _gamma_diverted,
        "emission_burn_high": _emission_burn_high,
        "emission_off": lambda subnet: not subnet.or_absent("emission_on", True),
        "registration_off": lambda subnet: not subnet.or_absent("registration_on", True),
        "transfers_off": lambda subnet: not subnet.or_absent("transfers_on", True),
        "null_consensus": lambda subnet: subnet.or_absent("consensus", "Yuma") == "Null",
        "new_subnet": _is_new,
        "contested": _contested,
    },
)
