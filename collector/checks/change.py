"""The change under check: `main`, and `main` with the change merged in.

Files are read as git objects and never executed, so a PR cannot alter its own verdict. The last
step of upgrade.py is the one exception.
"""

import subprocess
import sys


def trees() -> tuple[str, str]:
    """`main` and the merged result, from the two commits on the command line."""
    if len(sys.argv) != 3:
        sys.exit(f"usage: {sys.argv[0]} <main commit> <changed commit>")
    main, changed = sys.argv[1:]
    # The merged result, not the branch: a branch behind `main` lacks files `main` has gained.
    return main, git("merge-tree", "--write-tree", main, changed).splitlines()[0]


def git(*args: str) -> str:
    done = subprocess.run(["git", *args], capture_output=True, text=True)
    if done.returncode:
        sys.exit(f"git {args[0]} failed:\n{done.stdout}{done.stderr}")
    return done.stdout


def finish(faults: list[str], ok: str) -> None:
    if faults:
        sys.exit("\n".join(faults))
    print(ok)
