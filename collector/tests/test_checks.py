"""A change to `main` goes in as git commits, the check's verdict comes out."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

COLLECTOR = Path(__file__).parents[1]
PACKAGE = "collector/src/collector"
SCHEMA = f"{PACKAGE}/pass.schema.json"

# The number the next real migration would take.
NEXT = f"{len(list((COLLECTOR / 'src/collector/migrations').glob('*.sql'))) + 1:04}"


class Repo:
    """A git repo with a `main` branch and a `pr` branch cut from it."""

    def __init__(self, root: Path):
        self.root = root
        self.git("init", "--quiet", "--initial-branch=main")

    def git(self, *args: str) -> None:
        identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"]
        subprocess.run(["git", *identity, *args], cwd=self.root, check=True, capture_output=True)

    def commit(self, branch: str, files: dict[str, str | None]) -> None:
        """Commit files to a branch. `None` deletes the file."""
        self.git("switch", "--quiet", branch)
        for name, text in files.items():
            path = self.root / name
            if text is None:
                path.unlink()
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text)
        self.git("add", "--all")
        self.git("commit", "--quiet", "--allow-empty", "--message=change")

    def check(self, name: str, folder: str = ".") -> tuple[bool, str]:
        """Whether the check passes on `pr`, and what it printed."""
        done = subprocess.run(
            [sys.executable, COLLECTOR / "checks" / f"{name}.py", "main", "pr"],
            cwd=self.root / folder,
            capture_output=True,
            text=True,
        )
        assert "Traceback" not in done.stderr, done.stderr
        return done.returncode == 0, done.stdout + done.stderr


@pytest.fixture
def repo(tmp_path):
    """The committed schema and migrations on `main`, with `pr` level with it."""
    repo = Repo(tmp_path)
    real = COLLECTOR / "src" / "collector"
    sources = [real / "pass.schema.json", *(real / "migrations").glob("*.sql")]
    files = {f"{PACKAGE}/{f.relative_to(real)}": f.read_text() for f in sources}
    (tmp_path / "README.md").write_text("test\n")
    repo.git("add", "--all")
    repo.git("commit", "--quiet", "--message=first")
    repo.commit("main", files)
    repo.git("branch", "pr")
    return repo


# schema


def edit_schema(repo: Repo, branch: str, edit) -> None:
    schema = json.loads((COLLECTOR / "src/collector/pass.schema.json").read_text())
    edit(schema)
    repo.commit(branch, {SCHEMA: json.dumps(schema, indent=2)})


def figures(schema: dict) -> dict:
    return schema["$defs"]["subnet"]["properties"]["figures"]["properties"]


def test_schema_passes_on_an_added_field(repo):
    edit_schema(repo, "pr", lambda s: figures(s).update(volume={"$ref": "#/$defs/figure"}))
    passed, output = repo.check("schema")
    assert passed, output


def test_schema_fails_on_a_removed_field(repo):
    edit_schema(repo, "pr", lambda s: figures(s).pop("pool_tao"))
    passed, output = repo.check("schema")
    assert not passed
    assert "subnets[].figures.pool_tao: removed or renamed" in output


@pytest.mark.parametrize(
    ("path", "edit"),
    [
        (
            "pass.spec",
            lambda s: s["properties"]["pass"]["properties"]["spec"].update(type="string"),
        ),
        (
            "subnets[].name",
            lambda s: s["$defs"]["subnet"]["properties"]["name"].update(type="string"),
        ),
        ("version", lambda s: s["properties"]["version"].update(const="1")),
        (
            "subnets[].figures.pool_tao.status",
            lambda s: s["$defs"]["figure"]["properties"]["status"].update(enum=[1, 2]),
        ),
    ],
)
def test_schema_fails_on_a_changed_type(repo, path, edit):
    edit_schema(repo, "pr", edit)
    passed, output = repo.check("schema")
    assert not passed
    assert f"{path}: type changed" in output


def test_schema_passes_when_only_the_layout_of_the_file_changes(repo):
    def inline_figure(schema):
        figure = schema["$defs"].pop("figure")
        subnet = schema["$defs"]["subnet"]["properties"]
        network = schema["properties"]["network"]["properties"]
        for owner in (figures(schema), subnet["flags"]["properties"], network):
            owner.update(dict.fromkeys(owner, figure))

    edit_schema(repo, "pr", inline_figure)
    passed, output = repo.check("schema")
    assert passed, output


def test_schema_fails_on_a_field_removed_from_a_keyed_object(repo):
    def by_key(*names):
        entry = {"type": "object", "properties": {n: {"type": "number"} for n in names}}
        return lambda s: s["properties"].update(band={"additionalProperties": entry})

    edit_schema(repo, "main", by_key("price", "volume"))
    repo.git("branch", "--force", "pr", "main")
    edit_schema(repo, "pr", by_key("price"))
    passed, output = repo.check("schema")
    assert not passed
    assert "band{*}.volume: removed or renamed" in output


def test_schema_fails_on_a_keyword_it_cannot_follow(repo):
    edit_schema(repo, "pr", lambda s: s.update(patternProperties={"^x": {"type": "string"}}))
    passed, output = repo.check("schema")
    assert not passed
    assert "does not support patternProperties" in output


def test_schema_passes_on_a_pr_that_is_behind_main(repo):
    edit_schema(repo, "main", lambda s: figures(s).update(volume={"$ref": "#/$defs/figure"}))
    repo.commit("pr", {"README.md": "changed\n"})
    passed, output = repo.check("schema")
    assert passed, output


def test_schema_fails_when_the_file_is_gone(repo):
    repo.commit("pr", {SCHEMA: None})
    passed, _ = repo.check("schema")
    assert not passed


def swap_for_a_lookalike(schema):
    del schema["properties"]["pass"]["properties"]["spec"]
    schema["properties"]["pass.spec"] = {"type": "integer"}


def make_optional_through_a_branch(schema):
    whole = schema["properties"]["pass"]
    part = json.loads(json.dumps(whole))
    del part["properties"]["spec"]
    schema["properties"]["pass"] = {"anyOf": [part, whole]}


@pytest.mark.parametrize(
    ("edit", "message"),
    [
        (swap_for_a_lookalike, "pass.spec: removed or renamed"),
        (make_optional_through_a_branch, "pass.spec: removed or renamed"),
        (
            lambda s: s["$defs"]["figure"]["else"]["properties"]["value"].update(type="null"),
            "subnets[].figures.pool_tao(else).value: type changed",
        ),
        (lambda s: s["properties"]["subnets"].update(maxItems=0), "does not support maxItems"),
        (lambda s: s["properties"]["version"].update({"not": {}}), "does not support not"),
    ],
)
def test_schema_fails_on_a_hidden_removal(repo, edit, message):
    edit_schema(repo, "pr", edit)
    passed, output = repo.check("schema")
    assert not passed
    assert message in output


def test_schema_fails_when_a_field_gains_a_type_through_a_branch(repo):
    either = {"anyOf": [{"type": "integer"}, {"type": "null"}]}
    edit_schema(repo, "pr", lambda s: s["properties"]["pass"]["properties"].update(spec=either))
    passed, output = repo.check("schema")
    assert not passed
    assert "pass.spec: type changed from integer to integer or null" in output


# migrations


def migration(name: str) -> str:
    return f"{PACKAGE}/migrations/{name}"


ADDITIVE = """
-- A comment; with a semicolon.
CREATE TABLE cross_check (block INTEGER PRIMARY KEY, note TEXT DEFAULT 'a;b') WITHOUT ROWID;
CREATE INDEX cross_check_note ON cross_check (note);
/* DROP TABLE pass; */
ALTER TABLE "pass" ADD COLUMN backfilled INTEGER NOT NULL DEFAULT 0;
"""


@pytest.mark.parametrize("folder", [".", "collector"])
def test_migrations_pass_on_an_additive_migration(repo, folder):
    repo.commit("pr", {migration(f"{NEXT}_cross_check.sql"): ADDITIVE})
    passed, output = repo.check("migrations", folder)
    assert passed, output


def test_migrations_fail_on_an_edited_migration(repo):
    name = migration("0001_passes.sql")
    repo.commit("pr", {name: (repo.root / name).read_text() + "-- Edited.\n"})
    passed, output = repo.check("migrations")
    assert not passed
    assert "0001_passes.sql: changed, renamed or removed" in output


@pytest.mark.parametrize(
    "files",
    [
        {"0001_passes.sql": None},
        {"0001_passes.sql": None, "0001_renamed.sql": "CREATE TABLE t (a);"},
    ],
)
def test_migrations_fail_on_a_removed_or_renamed_migration(repo, files):
    repo.commit("pr", {migration(name): text for name, text in files.items()})
    passed, output = repo.check("migrations")
    assert not passed
    assert "0001_passes.sql: changed, renamed or removed" in output


@pytest.mark.parametrize(
    "statement",
    [
        "DROP TABLE figure",
        "DELETE FROM pass",
        "UPDATE pass SET spec = 1",
        "INSERT INTO pass VALUES (1, 'a', 1, 1, 'a')",
        "ALTER TABLE pass DROP COLUMN spec",
        "ALTER TABLE pass RENAME TO passes",
        "ALTER TABLE pass RENAME COLUMN spec TO version",
        'ALTER TABLE "pass ADD COLUMN x" DROP COLUMN y',
        "CREATE UNIQUE INDEX one_spec ON pass (spec)",
        # These depend on the rows, so they can fail on the real store or reject new passes.
        "ALTER TABLE pass ADD COLUMN x INTEGER CHECK (spec < 100)",
        "ALTER TABLE pass ADD COLUMN x TEXT DEFAULT 'a' CHECK (commit_id <> 'b')",
        "ALTER TABLE pass ADD COLUMN x INTEGER NOT NULL AS (nullif(spec, 602))",
        "CREATE INDEX i ON pass (json_extract(commit_id, '$'))",
        "CREATE INDEX i ON pass (spec) WHERE json(commit_id)",
        "CREATE TRIGGER t AFTER INSERT ON pass BEGIN DELETE FROM pass; END",
        "CREATE VIEW v AS SELECT * FROM pass",
        "PRAGMA user_version = 9",
        "COMMIT",
        "/* CREATE TABLE */ DROP TABLE pass",
    ],
)
def test_migrations_fail_outside_the_allowlist(repo, statement):
    sql = f"CREATE TABLE t (a TEXT DEFAULT ';');\n{statement};\n"
    repo.commit("pr", {migration(f"{NEXT}_next.sql"): sql})
    passed, output = repo.check("migrations")
    assert not passed
    assert f"{NEXT}_next.sql: not allowed: " in output


@pytest.mark.parametrize("tail", ["CREATE TABLE t (a)", "CREATE TABLE t (a); /* open"])
def test_migrations_fail_when_the_file_would_swallow_the_commit(repo, tail):
    repo.commit("pr", {migration(f"{NEXT}_next.sql"): tail})
    passed, output = repo.check("migrations")
    assert not passed
    assert "not closed with a semicolon" in output


def test_migrations_fail_when_they_do_not_apply(repo):
    repo.commit("pr", {migration(f"{NEXT}_next.sql"): "CREATE INDEX i ON missing (a);"})
    passed, output = repo.check("migrations")
    assert not passed
    assert "no such table" in output


def test_migrations_fail_on_a_column_that_needs_an_empty_table(repo):
    sql = "ALTER TABLE pass ADD COLUMN kind TEXT NOT NULL;"
    repo.commit("pr", {migration(f"{NEXT}_next.sql"): sql})
    passed, output = repo.check("migrations")
    assert not passed
    assert "on a store with rows" in output


def test_migrations_fail_on_a_number_main_already_used(repo):
    repo.commit("main", {migration(f"{NEXT}_mine.sql"): "CREATE TABLE a (x);"})
    repo.commit("pr", {migration(f"{NEXT}_yours.sql"): "CREATE TABLE b (x);"})
    passed, output = repo.check("migrations")
    assert not passed
    assert f"{NEXT}_yours.sql: its number must be above {NEXT}" in output


def test_migrations_pass_on_a_pr_that_is_behind_main(repo):
    repo.commit("main", {migration(f"{NEXT}_mine.sql"): "CREATE TABLE a (x);"})
    repo.commit("pr", {"README.md": "changed\n"})
    passed, output = repo.check("migrations")
    assert passed, output
