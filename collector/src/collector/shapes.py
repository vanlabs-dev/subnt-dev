"""The shape check: does a runtime still hold what the registry reads, in the form it had?

`fingerprint.json` is the form of every declared read at one Spec, written by `write-fingerprint`.
A shape is what decoding depends on: field and variant names, number widths, key types, hashers and
defaults. ADR 0005 has the reasons.
"""

import json
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from bittensor._transport.codec import RuntimeCodec
from bittensor._transport.errors import StorageFunctionNotFound

from collector.registry import EVENTS, READS, SIZED_BY, USED_EVENTS, Read

FILE = Path(__file__).with_name("fingerprint.json")
FINGERPRINT: dict[str, Any] = json.loads(FILE.read_text())


@dataclass(frozen=True)
class Differences:
    """What a runtime has that differs from the fingerprint. The names are those of `key`."""

    changed: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    # New in a pallet or an API that the registry reads from. Nothing reads these yet.
    added: list[str] = field(default_factory=list)

    @property
    def broken(self) -> set[str]:
        return {*self.changed, *self.removed}


def key(read: Read) -> str:
    return f"{read.container}.{read.item}"


EVENT_KEYS = {f"{pallet}.{name} event" for pallet, names in USED_EVENTS.items() for name in names}


def compare(codec: RuntimeCodec) -> Differences:
    """How a runtime differs from the fingerprint. One that is no newer is known, so it does not."""
    if codec.spec_version <= FINGERPRINT["spec"]:
        return Differences()
    return _compare(codec.metadata_bytes)


# A pass and its events ask for the same few runtimes again and again.
@lru_cache(maxsize=2)
def _compare(metadata: bytes) -> Differences:
    now = fingerprint(RuntimeCodec(metadata, spec_version=0, transaction_version=0))
    before, shapes = FINGERPRINT["shapes"], now["shapes"]
    return Differences(
        changed=[name for name in before if name in shapes and shapes[name] != before[name]],
        removed=[name for name in before if name not in shapes],
        added=sorted(set(now["names"]) - set(FINGERPRINT["names"])),
    )


def can_store_events(codec: RuntimeCodec) -> bool:
    """False when an event that is used, or a read that is stored with one, changed shape."""
    return not compare(codec).broken & (EVENT_KEYS | {key(READS[name]) for name in SIZED_BY})


def fingerprint(codec: RuntimeCodec) -> dict[str, Any]:
    """The shape of each declared read that a runtime has, and the names of all it could read."""
    shape = _Shapes(codec)
    apis = codec.runtime_api_map
    events = _events(codec, shape)
    shapes = {}
    for read in READS.values():
        if "view" in read.kind:
            method = apis.get(read.container, {}).get(read.item)
            if method:
                taken = ", ".join(f"{name}: {shape(kind)}" for name, kind in method["inputs"])
                shapes[key(read)] = f"({taken}) -> {shape(method['output'])}"
            continue
        try:
            entry = codec.storage_entry(read.container, read.item)
        except StorageFunctionNotFound:
            continue
        hashed = zip(entry.param_hashers, entry.param_types, strict=True)
        taken = ", ".join(f"{hasher} {shape(kind)}" for hasher, kind in hashed)
        value = f"{shape(entry.value_type)}, {entry.modifier} 0x{entry.default_bytes.hex()}"
        shapes[key(read)] = f"({taken}) -> {value}"
    # The type of System.Events is every event of the chain, so each declared one stands for itself.
    for name in sorted(EVENT_KEYS):
        if name in events:
            shapes[name] = events[name]
    pallets = {EVENTS.container} | {r.container for r in READS.values() if "view" not in r.kind}
    pallets |= set(USED_EVENTS)
    names = [
        *(
            f"{pallet.name}.{item.name}"
            for pallet in codec.metadata_ir().pallets
            if pallet.name in pallets
            for item in pallet.storage
        ),
        *(name for name in events if name.split(".")[0] in pallets),
        *(
            f"{api}.{method}"
            for api in {r.container for r in READS.values() if "view" in r.kind}
            for method in apis.get(api, {})
        ),
    ]
    return {"spec": codec.spec_version, "shapes": shapes, "names": sorted(names)}


def _events(codec: RuntimeCodec, shape: "_Shapes") -> dict[str, str]:
    """The fields of every event, by its name in the form of `EVENT_KEYS`."""
    [chain_event] = [
        one["type"]
        for one in shape.types.values()
        if one["type"].get("path", [])[-1:] == ["RuntimeEvent"]
    ]
    found = {}
    for pallet in chain_event["def"]["variant"]["variants"]:
        [holder] = pallet["fields"]
        for event in shape.types[holder["type"]]["type"]["def"]["variant"].get("variants", []):
            found[f"{pallet['name']}.{event['name']} event"] = shape.fields(event)
    return found


class _Shapes:
    """Writes out the types of a runtime, down to the numbers they are made of."""

    def __init__(self, codec: RuntimeCodec) -> None:
        self.types = {one["id"]: one for one in codec.registry_types()}

    def __call__(self, name: str) -> str:
        """The shape of a type by the SDK's name for it, such as `scale_info::42`."""
        prefix, _, number = name.rpartition("::")
        return self._of(int(number), ()) if prefix == "scale_info" else name

    def fields(self, holder: dict[str, Any], inside: tuple[int, ...] = ()) -> str:
        parts = [
            f"{one['name']}: {self._of(one['type'], inside)}"
            if one.get("name")
            else self._of(one["type"], inside)
            for one in holder.get("fields", [])
        ]
        return f"{{{', '.join(parts)}}}"

    def _of(self, number: int, inside: tuple[int, ...]) -> str:
        if number in inside:
            return f"^{len(inside) - inside.index(number)}"
        inside = (*inside, number)
        [(kind, held)] = self.types[number]["type"]["def"].items()
        if kind == "primitive":
            return held
        if kind == "composite":
            return self.fields(held, inside)
        if kind == "variant":
            options = [
                f"{one['index']} {one['name']}"
                + (self.fields(one, inside) if one.get("fields") else "")
                for one in held.get("variants", [])
            ]
            return f"<{' | '.join(options)}>"
        if kind == "sequence":
            return f"[{self._of(held['type'], inside)}]"
        if kind == "array":
            return f"[{self._of(held['type'], inside)}; {held['len']}]"
        if kind == "tuple":
            return f"({', '.join(self._of(one, inside) for one in held)})"
        if kind == "compact":
            return f"compact {self._of(held['type'], inside)}"
        return f"{kind} {json.dumps(held, sort_keys=True)}"
