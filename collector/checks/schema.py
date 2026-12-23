"""Fail when a change removes or renames a pass JSON field, or changes its type (ADR 0007).

The second merge of a planned breaking change fails here too. The owner merges it by bypass.

Usage: python3 checks/schema.py <main commit> <changed commit>
"""

import json
import sys

from change import finish, git, trees

SCHEMA = "collector/src/collector/pass.schema.json"

# Any other keyword could remove a field or a type unseen. Teach this check before using one.
KNOWN = set(
    "$schema $defs $ref title description type const enum properties required "
    "additionalProperties items anyOf oneOf allOf if then else "
    "minimum maximum minLength maxLength minItems pattern format".split()
)

TYPE_NAMES = {
    bool: "boolean",
    int: "integer",
    float: "number",
    str: "string",
    type(None): "null",
    list: "array",
    dict: "object",
}

# One part per step, so a field named "a.b" is never taken for "b" inside "a".
Path = tuple[str, ...]


def fields(schema: dict) -> dict[Path, set[str]]:
    """Every field in the schema, with the types it may have."""
    found: dict[Path, set[str]] = {}

    def walk(node: dict | bool, path: Path) -> set[str]:
        types = found.setdefault(path, set())
        if isinstance(node, bool):
            types.add("anything" if node else "nothing")
            return types
        if unknown := node.keys() - KNOWN:
            sys.exit(f"{show(path)}: this check does not support {', '.join(sorted(unknown))}")
        types |= declared_types(node)
        if "$ref" in node:
            walk(resolve(schema, node["$ref"]), path)
        for keyword in ("anyOf", "oneOf", "allOf"):
            for number, option in enumerate(node.get(keyword, [])):
                types |= walk(option, (*path, f"({keyword} {number})"))
        for keyword in ("then", "else"):
            if keyword in node:
                walk(node[keyword], (*path, f"({keyword})"))
        for name, child in node.get("properties", {}).items():
            walk(child, (*path, f".{name}"))
        if isinstance(node.get("additionalProperties"), dict):
            walk(node["additionalProperties"], (*path, "{*}"))
        if "items" in node:
            walk(node["items"], (*path, "[]"))
        return types

    walk(schema, ())
    return found


def declared_types(node: dict) -> set[str]:
    if "type" in node:
        declared = node["type"]
        return {declared} if isinstance(declared, str) else set(declared)
    values = [node["const"]] if "const" in node else node.get("enum", [])
    return {TYPE_NAMES[type(value)] for value in values}


def resolve(schema: dict, ref: str) -> dict:
    node = schema
    for part in ref.removeprefix("#/").split("/"):
        node = node[part]
    return node


def show(path: Path) -> str:
    return "".join(path).removeprefix(".") or "the document"


def describe(types: set[str]) -> str:
    return " or ".join(sorted(types)) or "undeclared"


def main() -> None:
    old, new = (fields(json.loads(git("show", f"{tree}:{SCHEMA}"))) for tree in trees())
    faults = [f"{show(path)}: removed or renamed" for path in old if path not in new]
    faults += [
        f"{show(path)}: type changed from {describe(types)} to {describe(new[path])}"
        for path, types in old.items()
        if path in new and new[path] != types
    ]
    finish(faults, "schema check: ok")


if __name__ == "__main__":
    main()
