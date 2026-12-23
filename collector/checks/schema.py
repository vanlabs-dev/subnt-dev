"""Fail when a change removes or renames a pass JSON field, or changes its type (ADR 0007).

Usage: python3 checks/schema.py <main commit> <changed commit>
"""

import json
import sys

from change import finish, git, trees

SCHEMA = "collector/src/collector/pass.schema.json"

# Keywords that can declare fields this check does not follow. Teach it before using one.
UNSUPPORTED = {"patternProperties", "prefixItems", "dependentSchemas", "$dynamicRef"}

TYPE_NAMES = {
    bool: "boolean",
    int: "integer",
    float: "number",
    str: "string",
    type(None): "null",
    list: "array",
    dict: "object",
}


def fields(schema: dict) -> dict[str, set[str]]:
    """Every field path in the schema, with the types it may have."""
    found: dict[str, set[str]] = {}

    def walk(node: dict | bool, path: str) -> None:
        types = found.setdefault(path, set())
        if isinstance(node, bool):
            types.add("anything" if node else "nothing")
            return
        if unknown := UNSUPPORTED & node.keys():
            sys.exit(f"{path}: this check does not support {', '.join(sorted(unknown))}")
        types.update(declared_types(node))
        if "$ref" in node:
            walk(resolve(schema, node["$ref"]), path)
        for keyword in ("anyOf", "oneOf", "allOf"):
            for option in node.get(keyword, []):
                walk(option, path)
        for name, child in node.get("properties", {}).items():
            walk(child, f"{path}.{name}" if path else name)
        if isinstance(node.get("additionalProperties"), dict):
            walk(node["additionalProperties"], f"{path}.*" if path else "*")
        if "items" in node:
            walk(node["items"], f"{path}[]")

    walk(schema, "")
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


def names(types: set[str]) -> str:
    return " or ".join(sorted(types)) or "undeclared"


def main() -> None:
    old, new = (fields(json.loads(git("show", f"{tree}:{SCHEMA}"))) for tree in trees())
    faults = [f"{path}: removed or renamed" for path in old if path not in new]
    faults += [
        f"{path}: type changed from {names(types)} to {names(new[path])}"
        for path, types in old.items()
        if path in new and new[path] != types
    ]
    finish(faults, "schema check: ok")


if __name__ == "__main__":
    main()
