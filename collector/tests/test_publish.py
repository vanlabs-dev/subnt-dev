"""A data folder goes in. What a bucket receives comes out, over real HTTP."""

import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

import pytest

from collector import publish

A, B, C = (f"logos/{letter * 64}.png" for letter in "abc")
KEY = {"access_key_id": "an-id", "secret_access_key": "a-secret"}


@pytest.fixture
def bucket(monkeypatch):
    """A bucket on this machine. `refused` holds the paths it answers with an error."""
    this = SimpleNamespace(objects={}, requests=[], refused=set())

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def answer(self, status: int, body: bytes = b"") -> None:
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def key(self) -> str | None:
            path = self.path.split("?")[0].removeprefix("/public").removeprefix("/")
            this.requests.append((self.command, path))
            if path in this.refused:
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.answer(403)
                return None
            return path

        def do_GET(self) -> None:
            if (path := self.key()) is None:
                return
            assert path == "" and "prefix=logos" in self.path
            rows = "".join(
                f"<Contents><Key>{k}</Key></Contents>" for k in this.objects if "logos/" in k
            )
            self.answer(200, f"<ListBucketResult>{rows}</ListBucketResult>".encode())

        def do_PUT(self) -> None:
            if key := self.key():
                body = self.rfile.read(int(self.headers["Content-Length"]))
                headers = (self.headers["Content-Type"], self.headers["Cache-Control"])
                this.objects[key] = (body, *headers)
                self.answer(200)

        def do_DELETE(self) -> None:
            if key := self.key():
                del this.objects[key]
                self.answer(204)

        def log_message(self, *_args) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    # The other tests may look up no host at all.
    monkeypatch.setattr(
        "socket.getaddrinfo",
        lambda *_args, **_kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port))
        ],
    )
    this.secret = {"endpoint": f"http://127.0.0.1:{port}", "bucket": "public", **KEY}
    this.site = publish.Site(**this.secret)
    yield this
    server.shutdown()
    server.server_close()


@pytest.fixture
def data(tmp_path):
    """A data folder with a pass that names logos A and B, and with files that are not public."""
    (tmp_path / "logos").mkdir()
    for logo in (A, B, C):
        (tmp_path / logo).write_bytes(logo.encode())
    for private in ("store.sqlite3", "health.json", "heartbeat"):
        (tmp_path / private).write_text("private")
    name(tmp_path, A, B, None)
    return tmp_path


def name(data, *logos: str | None) -> None:
    (data / "pass.json").write_text(json.dumps({"subnets": [{"logo": logo} for logo in logos]}))


def test_the_pass_and_the_logos_it_names_go_up_and_nothing_else(bucket, data):
    bucket.site.publish(data)
    forever = "public, max-age=31536000, immutable"
    assert bucket.objects == {
        "pass.json": (
            (data / "pass.json").read_bytes(),
            "application/json",
            "public, max-age=60",
        ),
        A: (A.encode(), "image/png", forever),
        B: (B.encode(), "image/png", forever),
    }
    # The page must find the logos that the pass names.
    assert bucket.requests[-1] == ("PUT", "pass.json")


def test_a_logo_goes_up_once_and_the_pass_each_time(bucket, data):
    bucket.site.publish(data)
    bucket.requests.clear()
    name(data, A, B, C)
    bucket.site.publish(data)
    assert bucket.requests == [("GET", ""), ("PUT", C), ("PUT", "pass.json")]


def test_a_logo_goes_away_when_its_file_does(bucket, data):
    bucket.site.publish(data)
    name(data, A)
    bucket.site.publish(data)
    assert B in bucket.objects  # A page that is still open can use it.
    (data / B).unlink()
    bucket.site.publish(data)
    assert set(bucket.objects) == {"pass.json", A}


def test_a_logo_that_the_pass_names_is_never_deleted(bucket, data):
    bucket.site.publish(data)
    (data / B).unlink()
    bucket.site.publish(data)
    assert B in bucket.objects


@pytest.mark.parametrize("path", ["store.sqlite3", "logos/../store.sqlite3", "logos/x.png"])
def test_a_path_that_is_not_a_logo_never_goes_up(bucket, data, path):
    name(data, path)
    bucket.site.publish(data)
    assert set(bucket.objects) == {"pass.json"}


@pytest.mark.parametrize(
    ("refused", "left"),
    [
        ("", {"pass.json"}),
        (A, {"pass.json", B}),
        ("pass.json", {A, B}),
    ],
)
def test_an_upload_that_fails_is_logged_and_skipped(bucket, data, caplog, refused, left):
    bucket.refused = {refused}
    bucket.site.publish(data)
    assert set(bucket.objects) == left
    assert "ClientError" in caplog.text

    bucket.refused = set()
    bucket.site.publish(data)
    assert set(bucket.objects) == {"pass.json", A, B}


def test_a_logo_without_its_file_does_not_hold_up_the_others(bucket, data):
    (data / A).unlink()
    bucket.site.publish(data)
    assert set(bucket.objects) == {"pass.json", B}


def test_no_logo_is_deleted_while_the_public_pass_may_name_it(bucket, data):
    bucket.site.publish(data)
    name(data, A)
    (data / B).unlink()
    bucket.refused = {"pass.json"}
    bucket.site.publish(data)
    assert B in bucket.objects


def test_no_part_of_the_key_reaches_the_log(bucket, data, caplog):
    # The SDK puts the header with the ID in its message.
    publish.Site(**bucket.secret | {"access_key_id": "an-id\n"}).publish(data)
    assert "upload skipped, pass.json" in caplog.text
    assert "an-id" not in caplog.text and "Signature" not in caplog.text


def test_many_logos_do_not_hold_up_the_pass(bucket, data, monkeypatch):
    monkeypatch.setattr(publish, "LOGO_SECONDS", 0)
    bucket.site.publish(data)
    assert set(bucket.objects) == {"pass.json"}


def test_the_key_comes_from_a_file_and_never_shows(bucket, data, tmp_path, caplog):
    secret = tmp_path / "r2"
    secret.write_text(json.dumps(bucket.secret))
    publish.open_site(secret).publish(data)
    assert "pass.json" in bucket.objects
    for text in ("", "\n"):
        secret.write_text(text)
        assert publish.open_site(secret) is None
    for text in ('{"secret_access_key": "a-secret"', '{"a-secret": 1}', '"a-secret"'):
        secret.write_text(text)
        assert publish.open_site(secret) is None
    secret.chmod(0)
    assert publish.open_site(secret) is None
    assert "a-secret" not in caplog.text


def test_figures_that_turn_stale_go_up_too(collector, bucket):
    collector.site = bucket.site
    collector.run("18:59:50", "20:10:00")
    document = json.loads(bucket.objects["pass.json"][0])
    assert document["network"]["tao_usd"]["status"] == "stale"
    # Once for the pass of 19:00, for that of 19:30, and for the marks.
    assert bucket.requests.count(("PUT", "pass.json")) == 3


def test_the_upload_ends_before_a_deploy_may_stop_the_collector(collector, bucket, monkeypatch):
    seen = []
    monkeypatch.setattr(
        bucket.site, "publish", lambda *_: seen.append(collector.read("health.json")["idle"])
    )
    collector.site = bucket.site
    collector.run("18:59:50", "19:01:00")
    assert seen == [False]


def test_each_pass_is_published_and_a_fault_does_not_stop_the_next(collector, bucket, monkeypatch):
    collector.site = bucket.site
    collector.run("18:59:50", "19:01:00")
    first = json.loads(bucket.objects["pass.json"][0])
    assert first == collector.read("pass.json")

    def fail(*_args):
        raise RuntimeError("bug")

    monkeypatch.setattr(bucket.site, "publish", fail)
    collector.dials.clear()
    collector.run("19:29:50", "20:01:00")
    assert {*collector.dials} == {"19:30:00", "20:00:00"}


def test_a_failed_pass_is_not_published(collector, bucket):
    def refuse():
        raise ConnectionRefusedError("refused")

    collector.site, collector.on_connect = bucket.site, refuse
    collector.run("18:59:50", "19:01:00")
    assert bucket.requests == []
