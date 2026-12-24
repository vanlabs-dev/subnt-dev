"""One block's readings, as the formulas use them."""

from dataclasses import dataclass
from typing import Any

# The reasons that a viewer sees for a figure whose read gave nothing.
READ_FAILED = "The chain read failed."
SHAPE_CHANGED = "An upgrade changed the form of what this figure reads."


@dataclass(frozen=True)
class ReadFailure:
    detail: str
    reason: str = READ_FAILED


class Blank(Exception):
    """A figure has no value. The message is the reason a viewer sees."""


def _read(result: Any | ReadFailure) -> Any:
    if isinstance(result, ReadFailure):
        raise Blank(result.reason)
    return result


@dataclass(frozen=True)
class Readings:
    block: int
    block_hash: str
    # The runtime that produced the block, which is the one in its parent's state.
    spec: int
    # One entry for each name in READS that this kind of pass reads.
    results: dict[str, Any | ReadFailure]

    def whole(self, name: str) -> Any:
        """A whole reading. One that failed raises Blank."""
        if name not in self.results:
            # A kept pass from before the registry had this read.
            raise Blank("This pass did not read what this figure needs.")
        return _read(self.results[name])


@dataclass(frozen=True)
class SubnetReadings:
    """What a formula reads for one subnet. A reading that is missing raises Blank."""

    readings: Readings
    netuid: int

    def __getitem__(self, name: str) -> Any:
        """The subnet's own value in a reading that every subnet has one in."""
        values = self.readings.whole(name)
        if self.netuid not in values:
            raise Blank("The chain has no value for this subnet.")
        return _read(values[self.netuid])

    def or_absent(self, name: str, absent: Any) -> Any:
        """The subnet's own value, or `absent`: what the chain means by having no key for it."""
        return _read(self.readings.whole(name).get(self.netuid, absent))

    def rows(self, name: str) -> list:
        """The subnet's rows in a reading where a subnet can have none."""
        return self.readings.whole(name).get(self.netuid, [])
