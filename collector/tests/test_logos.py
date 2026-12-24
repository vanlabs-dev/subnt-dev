"""Logos from URLs that anyone can set: what is fetched, what is refused, and what the page gets."""

import io
import shutil
import socket
import threading
import time
from types import SimpleNamespace

import pytest
from conftest import RECORDED_AT
from PIL import Image

from collector import fetch as fetching
from collector import logos, picture, store
from collector.fetch import Refused, fetch
from collector.model import Pass, Subnet
from collector.picture import BadImage, to_logo

NOW = float(RECORDED_AT)
DAY = 86400
PUBLIC = "93.184.216.34"


def image(kind="PNG", size=(200, 100), color=(255, 0, 0, 255), **options) -> bytes:
    out = io.BytesIO()
    made = Image.new("RGBA", size, color)
    (made.convert("RGB") if kind == "JPEG" else made).save(out, kind, **options)
    return out.getvalue()


def opened(file: bytes) -> Image.Image:
    return Image.open(io.BytesIO(file)).convert("RGBA")


@pytest.fixture
def web():
    """A server that answers each path as it is told. Every name is a public host, unless told."""
    listener = socket.create_server(("127.0.0.1", 0))
    this = SimpleNamespace(answers={}, hosts={}, dialled=[], asked=[])

    def serve(client: socket.socket) -> None:
        with client:
            request = client.recv(65536).decode()
            this.asked.append(request)
            for part in this.answers[request.split(" ")[1]]:
                try:
                    client.sendall(part)
                except OSError:
                    return

    def accept() -> None:
        while True:
            try:
                client, _ = listener.accept()
            except OSError:
                return
            threading.Thread(target=serve, args=[client], daemon=True).start()

    def connect(address, timeout):
        this.dialled.append(address)
        # Not create_connection: it looks the address up, which no test may do.
        client = socket.socket()
        client.settimeout(timeout)
        client.connect(listener.getsockname())
        return client

    this.get = lambda url: fetch(url, lambda host, _: this.hosts.get(host, [PUBLIC]), connect)
    threading.Thread(target=accept, daemon=True).start()
    yield this
    listener.close()


def reply(body: bytes, status="200 OK", headers="") -> list[bytes]:
    return [f"HTTP/1.1 {status}\r\n{headers}Connection: close\r\n\r\n".encode() + body]


def redirect(to: str) -> list[bytes]:
    return reply(b"", "302 Found", f"Location: {to}\r\n")


def test_a_fetch_says_who_asks_and_goes_to_the_address_that_was_checked(web):
    web.answers = {"/a%20b.png?v=1": reply(b"body")}
    assert web.get("http://logo.example/a b.png?v=1") == b"body"
    assert web.dialled == [(PUBLIC, 80)]
    assert "User-Agent: subnt-dev/0.1.0 (+https://subnt.dev)\r\n" in web.asked[0]
    assert "Host: logo.example\r\n" in web.asked[0]


def test_three_redirects_are_followed_and_a_fourth_is_not(web):
    web.answers = {f"/{n}": redirect(f"/{n + 1}") for n in range(4)} | {"/4": reply(b"body")}
    assert web.get("http://logo.example/1") == b"body"
    with pytest.raises(Refused, match="over 3 redirects"):
        web.get("http://logo.example/0")


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1",
        "10.0.0.5",
        "172.17.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.100.100.100",
        "0.0.0.0",
        "224.0.0.1",
        "::1",
        "::ffff:127.0.0.1",
    ],
)
def test_a_private_address_is_refused_on_every_hop(web, address):
    web.hosts = {"inside.example": [address], "mixed.example": [PUBLIC, address]}
    web.answers = {"/": redirect("http://inside.example/secret")}
    for url in ("http://inside.example/", "http://mixed.example/", "http://logo.example/"):
        with pytest.raises(Refused, match="not a public address"):
            web.get(url)
    # Only the first hop of the last one was dialled.
    assert web.dialled == [(PUBLIC, 80)]


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://logo.example/",
        "logo.png",
        "http://",
        "http://a:b/",
        "http://[/",
    ],
)
def test_only_an_http_url_is_fetched(web, url):
    with pytest.raises(Refused, match="URL"):
        web.get(url)


@pytest.mark.parametrize("to", ["file:///etc/passwd", "http://a:b/", "http://[/"])
def test_a_redirect_goes_to_an_http_url_only(web, to):
    web.answers = {"/": redirect(to)}
    with pytest.raises(Refused, match="URL"):
        web.get("http://logo.example/")


def test_a_body_over_2_mb_and_an_error_are_refused(web):
    limit = fetching.MAX_BYTES
    web.answers = {
        "/fits": reply(b"x" * limit),
        "/large": reply(b"x" * (limit + 1)),
        "/gone": reply(b"", "404 Not Found"),
    }
    assert len(web.get("http://logo.example/fits")) == limit
    with pytest.raises(Refused, match="over 2 MB"):
        web.get("http://logo.example/large")
    with pytest.raises(Refused, match="HTTP 404"):
        web.get("http://logo.example/gone")


@pytest.mark.parametrize("before", [b"", b"HTTP/1.1 200 OK\r\n\r\n"])
def test_a_host_that_drips_bytes_is_cut_off(web, monkeypatch, before):
    monkeypatch.setattr(fetching, "FETCH_SECONDS", 0.4)

    def drip():
        yield before
        while True:
            time.sleep(0.05)
            yield b"x"

    web.answers = {"/": drip()}
    start = time.monotonic()
    with pytest.raises((Refused, OSError, fetching.http.client.HTTPException)):
        web.get("http://logo.example/")
    assert 0.3 < time.monotonic() - start < 2


# The image


@pytest.mark.parametrize("kind", ["PNG", "JPEG", "WEBP", "GIF", "ICO"])
def test_each_format_becomes_a_96_px_png(kind):
    logo = opened(to_logo(image(kind)))
    assert logo.size == (96, 96)
    red, green, _, alpha = logo.getpixel((48, 48))
    assert (red > 250, green < 5, alpha) == (True, True, 255)
    if kind != "ICO":
        # A wide image keeps its shape.
        assert logo.getpixel((48, 5))[3] == 0


def test_transparent_edges_are_cut_off():
    canvas = Image.new("RGBA", (300, 300))
    canvas.paste((0, 0, 255, 255), (100, 100, 150, 150))
    out = io.BytesIO()
    canvas.save(out, "PNG")
    assert opened(to_logo(out.getvalue())).getpixel((1, 1)) == (0, 0, 255, 255)


def test_the_first_frame_is_used():
    frames = [Image.new("RGB", (50, 50), color) for color in ("red", "blue")]
    out = io.BytesIO()
    frames[0].save(out, "GIF", save_all=True, append_images=frames[1:])
    assert opened(to_logo(out.getvalue())).getpixel((48, 48)) == (255, 0, 0, 255)


def test_a_large_file_gets_a_palette():
    noise = Image.effect_noise((400, 400), 90)
    out = io.BytesIO()
    Image.merge("RGB", [noise, noise.rotate(90), noise.rotate(180)]).save(out, "PNG")
    file = to_logo(out.getvalue())
    assert Image.open(io.BytesIO(file)).mode == "P"


@pytest.mark.parametrize(
    ("data", "why"),
    [
        (b"", "does not decode"),
        (b"plain text", "does not decode"),
        (b"<!doctype html><html></html>", "DOCTYPE"),
        (b"<html></html>", "not an SVG"),
        (image("BMP"), "does not decode"),
        (image("TIFF"), "does not decode"),
        (image()[:80], "does not decode"),
        (image(color=(0, 0, 0, 0)), "empty"),
        (image(size=(5001, 5000)), "pixels|decode"),
        (image(size=(9000, 9000)), "does not decode"),
    ],
)
def test_what_is_not_a_good_image_is_refused(data, why):
    with pytest.raises(BadImage, match=why):
        to_logo(data)


# The SVG

XLINK = 'xmlns:xlink="http://www.w3.org/1999/xlink"'


def svg(inside: str, start: str = "") -> bytes:
    return (
        f'{start}<svg xmlns="http://www.w3.org/2000/svg" {XLINK} width="40" height="40">'
        f'<rect width="40" height="40" fill="#0f0"/>{inside}</svg>'
    ).encode()


@pytest.mark.parametrize(
    "hostile",
    [
        svg('<image href="/etc/passwd"/>'),
        svg('<image xlink:href="file:///data/store.sqlite3"/>'),
        svg('<image xlink:href="logo.png"/>'),
        svg('<image href=" #a"/>'),
        svg('<image href="&#47;etc/passwd"/>'),
        svg('<image href="http://169.254.169.254/"/>'),
        svg('<image href="data:image/svg+xml;base64,PHN2Zy8+"/>'),
        svg('<image href="data:text/plain,hi"/>'),
        svg('<use HREF="other.svg#a"/>'),
        svg("&secret;", '<!DOCTYPE svg [<!ENTITY secret SYSTEM "file:///etc/passwd">]>'),
        svg("", "<!doctype svg>"),
        svg('<image href="/etc/passwd"/>', '<?xml version="1.0"?>\n'),
        b"\xef\xbb\xbf" + svg('<image href="/etc/passwd"/>'),
        svg("").decode().encode("utf-16"),
    ],
)
def test_an_svg_that_reads_another_file_never_reaches_the_renderer(hostile, monkeypatch):
    def run(*_args, **_kwargs):
        raise AssertionError("rendered")

    monkeypatch.setattr("subprocess.run", run)
    with pytest.raises(BadImage):
        to_logo(hostile)


@pytest.fixture
def renderer(tmp_path, monkeypatch):
    """Puts a stand-in for resvg first on the path."""

    def install(script: str) -> None:
        path = tmp_path / "resvg"
        path.write_text(f"#!/bin/sh\n{script}\n")
        path.chmod(0o755)
        monkeypatch.setenv("PATH", str(tmp_path), prepend=":")

    return install


def test_an_accepted_svg_goes_through_the_renderer(renderer, tmp_path):
    (tmp_path / "out.png").write_bytes(image(size=(384, 384), color=(0, 255, 0, 255)))
    renderer(f"cat > {tmp_path}/in.svg; cat {tmp_path}/out.png")
    data = svg('<use href="#a"/><image xlink:href="data:image/png;base64,iVBORw0KGgo="/>')
    assert opened(to_logo(data)).getpixel((48, 48)) == (0, 255, 0, 255)
    assert (tmp_path / "in.svg").read_bytes() == data


def test_a_renderer_that_hangs_is_stopped(renderer, monkeypatch):
    monkeypatch.setattr(picture, "SVG_SECONDS", 0.3)
    renderer("exec sleep 30")
    with pytest.raises(BadImage, match="too slowly"):
        to_logo(svg(""))


def test_a_renderer_that_fails_is_a_bad_image(renderer):
    renderer("exit 1")
    with pytest.raises(BadImage, match="does not render"):
        to_logo(svg(""))


@pytest.mark.skipif(not shutil.which("resvg"), reason="resvg is only in the collector's image")
def test_the_real_renderer():
    logo = opened(to_logo(svg('<circle cx="20" cy="20" r="10" fill="blue"/>')))
    assert logo.getpixel((48, 48)) == (0, 0, 255, 255)
    assert logo.getpixel((2, 2)) == (0, 255, 0, 255)


# The logos of a pass


@pytest.fixture
def kept(tmp_path):
    """The logos after a refresh with the given URLs, by netuid."""
    this = SimpleNamespace(files={}, asked=[], folder=tmp_path / "logos")

    def get(url: str) -> bytes:
        this.asked.append(url)
        if url not in this.files:
            raise Refused("HTTP 404")
        return this.files[url]

    def run(urls: dict, at=NOW, registered_at=100, get=get, seconds=60) -> dict[int, str]:
        subnets = [Subnet(n, registered_at, "x", {}, logo_url=url) for n, url in urls.items()]
        taken = Pass(9_787_326, "0x", round(at * 1000), 602, "abc", "live", {}, subnets)
        this.asked.clear()
        logos.refresh(db, tmp_path, taken, now=lambda: at, get=get, seconds=seconds)
        return this.shown(taken)

    this.run = run
    this.shown = lambda taken: {n: path for (n, _), path in logos.current(db, taken).items()}
    with store.open_store(tmp_path / "store.sqlite3") as db:
        yield this


def test_a_logo_is_named_by_its_content(kept):
    kept.files = {"a": image(), "b": image(), "c": image(color=(0, 0, 255, 255))}
    shown = kept.run({1: "a", 2: "b", 3: "c", 4: "gone", 5: ""})
    assert sorted(shown) == [1, 2, 3]
    assert shown[1] == shown[2] != shown[3]
    assert {f"logos/{path.name}" for path in kept.folder.iterdir()} == set(shown.values())


def test_a_logo_is_fetched_again_after_a_day_only(kept):
    kept.files = {"a": image()}
    first = kept.run({1: "a", 2: "gone"})
    assert kept.run({1: "a", 2: "gone"}, NOW + DAY - 1) == first
    assert kept.asked == []
    kept.files = {"a": image(color=(0, 0, 255, 255))}
    assert kept.run({1: "a", 2: "gone"}, NOW + DAY) != first
    assert sorted(kept.asked) == ["a", "gone"]


def test_a_failed_fetch_keeps_the_last_good_logo(kept):
    kept.files = {"a": image()}
    first = kept.run({1: "a"})
    kept.files = {}
    assert kept.run({1: "a"}, NOW + DAY) == first
    kept.files = {"a": b"not an image"}
    assert kept.run({1: "a"}, NOW + 2 * DAY) == first


def test_a_new_url_or_a_new_registration_drops_the_logo_at_once(kept):
    kept.files = {"a": image()}
    kept.run({1: "a", 2: "a"})
    # Before the fetch too: the pass itself shows no logo of the old URL.
    subnets = [
        Subnet(1, 100, "x", {}, logo_url="gone"),
        Subnet(2, 200, "x", {}, logo_url="a"),
    ]
    taken = Pass(1, "0x", 1, 602, "abc", "live", {}, subnets)
    assert kept.shown(taken) == {}
    assert kept.run({1: "gone"}, NOW + 60) == {}
    assert kept.asked == ["gone"]
    assert kept.run({1: ""}, NOW + 120) == {}


def test_a_failed_read_of_the_identities_changes_nothing(kept):
    kept.files = {"a": image()}
    first = kept.run({1: "a"})
    assert kept.run({1: None}, NOW + 2 * DAY) == first
    assert kept.asked == []


def test_a_file_is_deleted_a_day_after_its_last_subnet_dropped_it(kept):
    def files() -> int:
        return len(list(kept.folder.iterdir()))

    kept.files = {"a": image(), "b": image(color=(0, 0, 255, 255))}
    # The file is ten days old when the subnet drops it.
    for days in range(11):
        kept.run({1: "a"}, NOW + days * DAY)
    dropped = NOW + 10 * DAY + 1800
    kept.run({1: "b"}, dropped)
    kept.run({1: "b"}, dropped + DAY - 3600)
    assert files() == 2
    kept.run({1: "b"}, dropped + DAY + 60)
    assert files() == 1


def test_a_hanging_host_takes_no_more_than_the_limit(kept):
    stop = threading.Event()

    def get(url: str) -> bytes:
        if url == "slow":
            stop.wait(20)
        return image()

    start = time.monotonic()
    shown = kept.run({n: "slow" if n < 5 else "a" for n in range(1, 30)}, get=get, seconds=1)
    assert time.monotonic() - start < 3
    stop.set()
    assert sorted(shown) == list(range(5, 30))
    # It is still due.
    kept.run({1: "slow", 5: "a"}, NOW + 60)
    assert kept.asked == ["slow"]


def test_slow_svgs_leave_time_for_the_other_logos(kept, renderer, monkeypatch):
    monkeypatch.setattr(picture, "SVG_SECONDS", 0.5)
    renderer("exec sleep 30")
    kept.files = {"slow": svg(""), "a": image()}
    start = time.monotonic()
    shown = kept.run({n: "slow" if n < 5 else "a" for n in range(1, 30)}, seconds=1.8)
    assert time.monotonic() - start < 2.5
    assert sorted(shown) == list(range(5, 30))
