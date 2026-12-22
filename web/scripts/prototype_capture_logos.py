# PROTOTYPE, throwaway. Downloads subnet logos for the screener prototype (issue #15).
# /// script
# requires-python = ">=3.10"
# dependencies = ["substrate-interface>=1.7.10", "Pillow>=11"]
# ///
"""Read every subnet's logo_url from SubtensorModule.SubnetIdentitiesV3 and write
96x96 PNGs plus a manifest to web/public/prototype-logos/.

Run from the repo root:
  uv run web/scripts/prototype_capture_logos.py [RAW_DIR]

RAW_DIR (default: a new temp dir) receives the untrusted downloads. Only Pillow
re-encoded PNGs reach web/public. SVG is never rendered: it becomes null.
"""

import concurrent.futures
import http.client
import io
import ipaddress
import json
import socket
import ssl
import sys
import tempfile
import time
import urllib.parse
import warnings
from pathlib import Path

from PIL import Image, ImageOps
from substrateinterface import SubstrateInterface

CHAIN_URL = "https://entrypoint-finney.opentensor.ai"
REPO = Path(__file__).resolve().parents[2]
PASS = REPO / "web/public/prototype-pass.json"
OUT = REPO / "web/public/prototype-logos"
UA = "subnt-dev-prototype/0.1"
TIMEOUT = 10.0
MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
SIZE = 96
FORMATS = ["PNG", "JPEG", "WEBP", "GIF", "ICO"]

Image.MAX_IMAGE_PIXELS = 20_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)


class Refused(Exception):
    pass


def vetted_ip(host: str, port: int) -> str:
    """Resolve host; refuse if any address is not globally routable. Return one address."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as e:
        raise Refused(f"dns: {e}") from None
    addrs = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_global or ip.is_multicast:
            raise Refused(f"non-public address {ip}")
        addrs.append(str(ip))
    if not addrs:
        raise Refused("no address")
    v4 = [a for a in addrs if ":" not in a]
    return (v4 or addrs)[0]


class PinnedHTTPS(http.client.HTTPSConnection):
    """Connect to the vetted IP, keep the hostname for SNI and cert checks."""

    def __init__(self, host, ip, port, timeout):
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self):
        sock = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


class PinnedHTTP(http.client.HTTPConnection):
    def __init__(self, host, ip, port, timeout):
        super().__init__(host, port, timeout=timeout)
        self._ip = ip

    def connect(self):
        self.sock = socket.create_connection((self._ip, self.port), self.timeout)


def fetch(url: str) -> tuple[bytes, str]:
    """GET with SSRF checks on every hop, a byte cap and a wall-clock deadline."""
    deadline = time.monotonic() + TIMEOUT
    for _ in range(MAX_REDIRECTS + 1):
        u = urllib.parse.urlsplit(url)
        if u.scheme not in ("http", "https") or not u.hostname:
            raise Refused(f"scheme {u.scheme!r}")
        port = u.port or (443 if u.scheme == "https" else 80)
        ip = vetted_ip(u.hostname, port)
        cls = PinnedHTTPS if u.scheme == "https" else PinnedHTTP
        conn = cls(u.hostname, ip, port, TIMEOUT)
        try:
            path = urllib.parse.urlunsplit(("", "", u.path or "/", u.query, ""))
            conn.request("GET", path, headers={"User-Agent": UA, "Accept": "image/*,*/*;q=0.5"})
            r = conn.getresponse()
            if r.status in (301, 302, 303, 307, 308):
                loc = r.getheader("Location")
                if not loc:
                    raise Refused(f"redirect {r.status} without Location")
                url = urllib.parse.urljoin(url, loc)
                continue
            if r.status != 200:
                raise Refused(f"http {r.status}")
            ctype = r.getheader("Content-Type", "")
            buf = bytearray()
            while True:
                if time.monotonic() > deadline:
                    raise Refused("timeout")
                chunk = r.read(65536)
                if not chunk:
                    break
                buf += chunk
                if len(buf) > MAX_BYTES:
                    raise Refused("over 2 MB")
            return bytes(buf), ctype
        finally:
            conn.close()
    raise Refused("too many redirects")


def looks_svg(data: bytes, ctype: str) -> bool:
    head = data[:512].lstrip().lower()
    return "svg" in ctype.lower() or head.startswith(b"<svg") or (
        head.startswith(b"<?xml") and b"<svg" in data[:4096].lower())


def to_png(data: bytes) -> bytes:
    """Decode with an allowlist of formats, contain-fit to 96x96, re-encode as PNG."""
    im = Image.open(io.BytesIO(data), formats=FORMATS)
    if im.format == "ICO":
        im.size = max(im.info.get("sizes") or [im.size])
    im.seek(0)
    im.load()
    im = ImageOps.exif_transpose(im).convert("RGBA")
    bbox = im.getchannel("A").getbbox()
    if bbox:
        im = im.crop(bbox)
    im = ImageOps.contain(im, (SIZE, SIZE), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    out = io.BytesIO()
    canvas.save(out, "PNG", optimize=True)
    if out.tell() > 12 * 1024:
        out = io.BytesIO()
        canvas.quantize(256, method=Image.Quantize.FASTOCTREE).save(out, "PNG", optimize=True)
    return out.getvalue()


def read_logo_urls() -> dict[int, str]:
    si = SubstrateInterface(url=CHAIN_URL)
    urls = {}
    for k, v in si.query_map("SubtensorModule", "SubnetIdentitiesV3", page_size=1000):
        urls[int(k.value)] = (v.value.get("logo_url") or "").strip()
    return urls


def main() -> None:
    t0 = time.monotonic()
    raw = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.mkdtemp(prefix="logos-raw-"))
    raw.mkdir(parents=True, exist_ok=True)
    netuids = sorted(s["netuid"] for s in json.loads(PASS.read_text())["subnets"] if s["netuid"] != 0)
    urls = read_logo_urls()
    print(f"chain: {len(urls)} identities, {len(netuids)} netuids in pass", file=sys.stderr)

    reasons: dict[int, str] = {}
    todo: dict[str, list[int]] = {}
    for n in netuids:
        if n not in urls:
            reasons[n] = "no identity"
        elif not urls[n]:
            reasons[n] = "no URL"
        else:
            todo.setdefault(urls[n], []).append(n)

    def work(item):
        url, ns = item
        try:
            data, ctype = fetch(url)
        except (Refused, OSError, http.client.HTTPException) as e:
            return ns, None, f"dead link ({type(e).__name__}: {str(e)[:80]})"
        (raw / f"{ns[0]}.bin").write_bytes(data)
        if looks_svg(data, ctype):
            return ns, None, "SVG skipped"
        try:
            return ns, to_png(data), None
        except Exception as e:  # noqa: BLE001 - any decode failure means not usable
            return ns, None, f"not an image ({type(e).__name__}: {str(e)[:60]}; {ctype[:40]})"

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()
    manifest: dict[str, str | None] = {str(n): None for n in netuids}
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        for ns, png, why in ex.map(work, todo.items()):
            for n in ns:
                if png:
                    (OUT / f"{n}.png").write_bytes(png)
                    manifest[str(n)] = f"/prototype-logos/{n}.png"
                else:
                    reasons[n] = why

    (OUT / "index.json").write_text(json.dumps(manifest, indent=2) + "\n")
    sizes = [p.stat().st_size for p in OUT.glob("*.png")]
    print(f"logos {len(sizes)}, null {len(reasons)}, total {sum(sizes) / 1024:.1f} KB, "
          f"max {max(sizes, default=0) / 1024:.1f} KB, {time.monotonic() - t0:.1f} s", file=sys.stderr)
    for n in sorted(reasons):
        print(f"  {n}: {reasons[n]} {urls.get(n, '')[:100]}", file=sys.stderr)


if __name__ == "__main__":
    main()
