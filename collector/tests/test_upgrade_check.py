"""A PR that raises `reviewed_spec` goes in as git commits, the check's verdict comes out.

`main` here is reviewed up to 607, and the PR reviews 608 with the real fixture.
"""

import json
import shutil
import sys

import pytest
from test_checks import COLLECTOR, PACKAGE, Repo

from collector import tags

sys.path.insert(0, str(COLLECTOR / "checks"))
import upgrade  # noqa: E402

REVIEW = f"{PACKAGE}/review.json"
PATHS = f"{PACKAGE}/paths.json"
REVIEWS = "collector/reviews/608.json"
FIXTURE = "collector/tests/fixtures/spec-608.json.gz"

OWNER_KEYS = "pallets/subtensor/src/swap/swap_hotkey.rs"
IDENTITY = "pallets/subtensor/src/utils/identity.rs"
VERDICT = {
    "meaning": "unchanged",
    "why": "A swap only moves the owner to the new hotkey.",
    "source": [f"{OWNER_KEYS}#L10-L20"],
    "expected": {"64": 0},
}


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """The real collector on both branches. The PR has a full review of the only flagged figure."""
    repo = Repo(tmp_path)
    shutil.copytree(
        COLLECTOR / "src", tmp_path / "collector/src", ignore=shutil.ignore_patterns("__pycache__")
    )
    (tmp_path / "collector/tests/fixtures").mkdir(parents=True)
    shutil.copy(COLLECTOR / "tests/fixtures/spec-608.json.gz", tmp_path / FIXTURE)
    (tmp_path / REVIEW).write_text(json.dumps({"reviewed_spec": 607, "breaks": []}))
    repo.git("add", "--all")
    repo.git("commit", "--quiet", "--message=first")
    repo.git("branch", "pr")
    repo.commit("pr", {REVIEW: review(608), REVIEWS: verdicts(contested=VERDICT)})
    monkeypatch.chdir(tmp_path)
    return repo


@pytest.fixture(autouse=True)
def subtensor(monkeypatch):
    """The files at each tag. The hash of a file is a letter here."""
    trees = {607: {OWNER_KEYS: "a", IDENTITY: "a"}, 608: {OWNER_KEYS: "b", IDENTITY: "b"}}

    def fetch(spec: int) -> dict[str, str]:
        if spec not in trees:
            raise tags.NoTag(f"Subtensor has no tag v{spec}")
        return trees[spec]

    monkeypatch.setattr(tags, "fetch_files", fetch)
    return trees


def review(spec: int) -> str:
    return json.dumps({"reviewed_spec": spec, "breaks": []})


def verdicts(**by_figure) -> str:
    return json.dumps({"verdicts": by_figure})


@pytest.fixture
def check(monkeypatch, capsys):
    def run() -> tuple[bool, str]:
        monkeypatch.setattr(sys, "argv", ["upgrade.py", "main", "pr"])
        try:
            upgrade.main()
        except SystemExit as stopped:
            return not stopped.code, str(stopped.code)
        return True, capsys.readouterr().out

    return run


def test_it_passes_at_once_when_the_reviewed_spec_stays(repo, check, monkeypatch):
    repo.commit("pr", {REVIEW: review(607), REVIEWS: None})
    monkeypatch.setattr(tags, "fetch_files", None)  # It must not ask GitHub.
    assert check() == (True, "upgrade check: ok, reviewed_spec stays 607\n")


def test_it_passes_on_a_full_review(repo, check):
    assert check() == (True, "upgrade check: ok, 1 figures reviewed\n")


def test_it_passes_on_a_full_review_from_inside_collector(repo, check, monkeypatch):
    monkeypatch.chdir(repo.root / "collector")  # As CI runs it.
    assert check() == (True, "upgrade check: ok, 1 figures reviewed\n")


def test_it_fails_when_the_reviewed_spec_goes_down(repo, check):
    repo.commit("pr", {REVIEW: review(604)})
    passed, output = check()
    assert not passed
    assert "went down from 607 to 604" in output


@pytest.mark.parametrize("missing", [REVIEWS, FIXTURE])
def test_it_fails_without_the_review_or_the_fixture(repo, check, missing):
    repo.commit("pr", {missing: None})
    assert check() == (False, f"{missing}: missing")


@pytest.mark.parametrize(
    ("verdict", "fault"),
    [
        (None, "contested: no verdict"),
        (VERDICT | {"meaning": "fine"}, "contested: `meaning` is not"),
        (VERDICT | {"why": ""}, "contested: no `why`"),
        (VERDICT | {"source": []}, "contested: no `source` lines"),
        (VERDICT | {"source": [OWNER_KEYS]}, "is not lines of a file at the new tag"),
        (VERDICT | {"source": ["pallets/gone.rs#L1"]}, "is not lines of a file at the new tag"),
        (VERDICT | {"expected": {}}, "contested: no `expected` value"),
        (VERDICT | {"expected": {"64": None}}, "contested: no `expected` value"),
        (VERDICT | {"expected": {"64": 1}}, "contested, 64: expected 1, got 0"),
        (VERDICT | {"expected": {"999": 1}}, "contested, 999: expected 1, got no such figure"),
    ],
)
def test_it_fails_on_a_verdict_that_is_not_complete_or_not_true(repo, check, verdict, fault):
    repo.commit("pr", {REVIEWS: verdicts(contested=verdict) if verdict else verdicts()})
    passed, output = check()
    assert not passed
    assert fault in output


def test_it_fails_on_a_fixture_of_another_spec(repo, check, subtensor):
    subtensor[609] = subtensor[608]
    old = (repo.root / FIXTURE).read_bytes()
    repo.commit(
        "pr", {REVIEW: review(609), "collector/reviews/609.json": verdicts(contested=VERDICT)}
    )
    (repo.root / FIXTURE.replace("608", "609")).write_bytes(old)
    repo.commit("pr", {})
    assert check() == (False, "spec-609.json.gz was recorded at spec 608")


def test_it_fails_when_the_fingerprint_does_not_match(repo, check):
    path = repo.root / PACKAGE / "fingerprint.json"
    known = json.loads(path.read_text())
    known["shapes"]["SubtensorModule.SubnetTAO"] = "another"
    repo.commit("pr", {f"{PACKAGE}/fingerprint.json": json.dumps(known)})
    passed, output = check()
    assert not passed
    assert "fingerprint.json does not match" in output


def test_a_pr_cannot_take_a_figure_out_of_the_check_by_its_own_map(repo, check):
    path_map = json.loads((repo.root / PATHS).read_text())
    path_map.pop(OWNER_KEYS)
    repo.commit("pr", {PATHS: json.dumps(path_map), REVIEWS: verdicts()})
    passed, output = check()
    assert not passed
    assert "contested: no verdict" in output


def test_it_fails_while_the_new_tag_is_missing(repo, check, subtensor):
    del subtensor[608]
    with pytest.raises(tags.NoTag):
        check()
