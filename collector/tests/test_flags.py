"""The published flags: each rule at its threshold, just over and just under."""

import pytest
from conftest import rows, storage, subnet
from test_owner import ACCOUNT

from collector.flags import FLAGS
from collector.pressure import SHARE_ONE
from collector.readings import Readings, SubnetReadings
from collector.versions import covering

DAY = 7200
# The `Owner` map of the chain, from a hotkey to its coldkey.
OWNER_MAP = "0x658faa385070e074c85bf6b568cf0555eca6b7a1fdc9f689184ecb4f359c0518"
HEAD = 9_787_326

# A subnet with no flag. Its pool is even and holds 1,000 alpha.
QUIET = {
    "emission_weights": [0, 0, 18, 41, 41],
    "gamma_shares": [],
    "miner_burned": 0.0,
    "pool_alpha": 1000,
    "tao_weight": 5 * 10**17,
    "owner_stake": {"total": 100, "locked": 100, "available": 0},
    "registered_at": HEAD - 91 * DAY,
    "emission_on": True,
    "registration_on": True,
    "transfers_on": True,
    "consensus": "Yuma",
    "king": "owner's hotkey",
    "owners": "owner",
}


def fired(**changed) -> set[str]:
    """The flags of a quiet subnet with some readings changed. Weights are in percent."""
    values = QUIET | changed
    values["emission_weights"] = [int(w / 100 * SHARE_ONE) for w in values["emission_weights"]]
    results = {name: {5: value} for name, value in values.items() if value is not None}
    results |= {name: {} for name, value in values.items() if value is None}
    results["king_owners"] = {"owner's hotkey": "owner", "other hotkey": "someone else"}
    reading = SubnetReadings(Readings(HEAD, "0x00", 602, results), 5)
    return {name for name, rule in FLAGS.items() if covering(rule, 602)(reading)}


def test_a_quiet_subnet_has_no_flag():
    assert fired() == set()


@pytest.mark.parametrize(
    ("share", "flags"), [(29.9, set()), (30, {"owner_share_high"}), (30.1, {"owner_share_high"})]
)
def test_owner_share_high_at_30_percent(share, flags):
    assert fired(emission_weights=[0, 0, share, 35, 35]) == flags


def test_a_share_that_the_chain_rounded_down_still_counts_as_30_percent():
    """19660 / 65535 is what a share of 30% becomes in 16 bits."""
    assert fired(emission_weights=[0, 0, 19660 / 65535 * 100, 35, 35]) == {"owner_share_high"}


# Selling 118 into an even pool of 1,000 alpha takes 20.0% off the price: 1 - (1000 / 1118)^2.
@pytest.mark.parametrize(
    ("free", "total", "flags"),
    [
        (119, 200, {"owner_free_alpha_high"}),
        (118, 200, set()),  # The drop is 19.99%.
        (300, 1000, set()),  # Exactly 30% is free.
        (301, 1000, {"owner_free_alpha_high"}),
        (299, 1000, set()),
        (0, 0, set()),
    ],
)
def test_owner_free_alpha_high_needs_both_conditions(free, total, flags):
    stake = {"total": total, "locked": total - free, "available": free}
    assert fired(owner_stake=stake) == flags


def test_owner_exit_drop_of_exactly_20_percent_counts():
    """With 1,000 of 1,250 alpha left after the sale and all the weight on TAO, it is 1 - 0.8."""
    stake = {"total": 250, "locked": 0, "available": 250}
    assert fired(owner_stake=stake, tao_weight=10**18) == {"owner_free_alpha_high"}


@pytest.mark.parametrize(
    ("weights", "miner_burned", "flags"),
    [
        ([25, 25, 10, 20, 20], 0.0, set()),
        ([25, 25.1, 10, 20, 19.9], 0.0, {"emission_burn_high"}),
        ([25, 24.9, 10, 20, 20.1], 0.0, set()),
        # The burn of the miners' part counts for as much as the part is.
        ([20, 10, 10, 20, 40], 0.49, set()),
        ([20, 10, 10, 20, 40], 0.51, {"emission_burn_high"}),
        ([0, 0, 18, 41, 41], 1.0, set()),
    ],
)
def test_emission_burn_high_counts_burn_recycle_and_miner_burn(weights, miner_burned, flags):
    assert fired(emission_weights=weights, miner_burned=miner_burned) == flags


@pytest.mark.parametrize(
    ("days", "blocks", "flags"), [(90, 0, set()), (90, 1, set()), (90, -1, {"new_subnet"})]
)
def test_a_subnet_is_new_for_90_days(days, blocks, flags):
    assert fired(registered_at=HEAD - days * DAY - blocks) == flags


@pytest.mark.parametrize(
    ("changed", "flags"),
    [
        ({"gamma_shares": [(7, 1)]}, {"gamma_diverted"}),
        ({"gamma_shares": [(7, 0)]}, set()),
        ({"emission_on": False}, {"emission_off"}),
        ({"registration_on": False}, {"registration_off"}),
        ({"transfers_on": False}, {"transfers_off"}),
        ({"consensus": "Null"}, {"null_consensus"}),
        ({"king": "other hotkey"}, {"contested"}),
        # The chain has no key for a switch never moved, and no king without a lock.
        (
            dict.fromkeys(("emission_on", "registration_on", "transfers_on", "consensus", "king")),
            set(),
        ),
    ],
)
def test_the_other_flags(changed, flags):
    assert fired(**changed) == flags


def test_the_recorded_flags_are_stored_and_in_the_pass_json(collect):
    document = collect.run()

    on = {
        name: [s["netuid"] for s in document["subnets"] if s["flags"][name]["value"]]
        for name in FLAGS
    }
    assert on["emission_off"] == [35, 95, 104]
    assert on["transfers_off"] == [12, 29]
    assert on["contested"] == [4, 43, 92]
    assert on["emission_burn_high"] == [3, 22, 60, 66, 70, 115, 119, 120]
    assert on["null_consensus"] == [3, 23, 24, 37, 42, 46, 57, 58, 116, 120, 135]
    assert len(on["owner_share_high"]) == 24
    stored = rows(
        collect.data, "SELECT netuid FROM figure WHERE figure = 'contested' AND value = 1"
    )
    assert stored == [(4,), (43,), (92,)]


def test_a_failed_read_blanks_only_the_flags_that_use_it(chain, collect):
    storage(chain, "SubnetEmissionWeights").rows.clear()
    flags = subnet(collect.run(), 64)["flags"]

    blank = {name for name, flag in flags.items() if flag["status"] == "blank"}
    assert blank == {"owner_share_high", "emission_burn_high"}


def test_an_answer_for_another_hotkey_logs_no_hotkey(chain, collect, caplog):
    owners = next(
        answer
        for request, answer in chain.responses.items()
        if request.startswith('["state_queryStorageAt"') and OWNER_MAP in request
    )
    owners["result"][0]["changes"][0][0] = OWNER_MAP + "ab" * 48
    flags = subnet(collect.run(), 4)["flags"]

    assert flags["contested"]["status"] == "blank"
    assert flags["owner_share_high"]["status"] == "ok"
    assert "the answer has a hotkey that was not asked for" in caplog.text
    assert not ACCOUNT.search(caplog.text)
    assert "ab" * 32 not in caplog.text
