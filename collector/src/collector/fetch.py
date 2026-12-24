"""Fetches a small file from a URL that anyone can set on chain.

Every redirect hop goes through the same guards: a public address only, and the connection goes to
the address that was checked.
"""

import http.client
import ipaddress
import socket
import ssl
import threading
import time
from collections.abc import Callable
from importlib.metadata import version
from urllib.parse import quote, urljoin, urlsplit

FETCH_SECONDS = 10
MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
USER_AGENT = f"subnt-dev/{version('collector')} (+https://subnt.dev)"

Resolve = Callable[[str, int], list[str]]
Connect = Callable[[tuple[str, int], float], socket.socket]


class Refused(Exception):
    """A guard stopped the fetch, or the answer is of no use."""

    def __init__(self, why: str, status: int | None = None) -> None:
        super().__init__(why)
        self.status = status


def _resolve(host: str, port: int) -> list[str]:
    # The container has no IPv6. The resolver has its own time limit, of some 20 seconds.
    found = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
    return [address[0] for *_, address in found]


def fetch(
    url: str, resolve: Resolve = _resolve, connect: Connect = socket.create_connection
) -> bytes:
    """The body at a URL. Raises Refused, OSError or HTTPException."""
    until = time.monotonic() + FETCH_SECONDS
    for _ in range(MAX_REDIRECTS + 1):
        body, url = get_once(url, until, {"Accept": "image/*"}, resolve, connect)
        if body is not None:
            return body
    raise Refused(f"over {MAX_REDIRECTS} redirects")


def get_once(
    url: str,
    until: float,
    headers: dict[str, str],
    resolve: Resolve = _resolve,
    connect: Connect = socket.create_connection,
) -> tuple[bytes | None, str]:
    """One hop: the body, or None and the URL to go to. It ends at `until`, in monotonic time."""
    try:
        parts = urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        raise Refused("not a URL") from None
    if parts.scheme not in ("http", "https") or not host:
        raise Refused("not an http or https URL")
    port = port or (443 if parts.scheme == "https" else 80)
    address = _public_address(host, port, resolve)
    left = until - time.monotonic()
    if left <= 0:
        raise Refused("too slow")
    sock = connect((address, port), left)
    if parts.scheme == "https":
        sock = ssl.create_default_context().wrap_socket(
            sock, server_hostname=host, do_handshake_on_connect=False
        )
    connection = http.client.HTTPConnection(host, port)
    connection.sock = sock
    # A timeout of the socket starts again at each byte. This one does not. It holds the socket
    # itself, because the connection lets go of it once the headers are in.
    cut = threading.Timer(max(until - time.monotonic(), 0), _shut, [sock])
    cut.daemon = True
    cut.start()
    try:
        if parts.scheme == "https":
            sock.do_handshake()
        path = quote(parts.path or "/", safe="/%:=&~+!$,;'@()*")
        if parts.query:
            path += "?" + quote(parts.query, safe="/%:=&~+!$,;'@()*?[]")
        headers = {"User-Agent": USER_AGENT, "Connection": "close"} | headers
        connection.request("GET", path, headers=headers)
        response = connection.getresponse()
        if response.status in (301, 302, 303, 307, 308):
            target = response.getheader("Location")
            if not target:
                raise Refused("a redirect to nowhere")
            try:
                return None, urljoin(url, target)
            except ValueError:
                raise Refused("a redirect to what is not a URL") from None
        if response.status != 200:
            raise Refused(f"HTTP {response.status}", response.status)
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise Refused("over 2 MB")
        if time.monotonic() >= until:
            raise Refused("too slow")
        return body, url
    finally:
        cut.cancel()
        connection.close()


def _public_address(host: str, port: int, resolve: Resolve) -> str:
    try:
        addresses = resolve(host, port)
    except UnicodeError:
        raise Refused("not a host name") from None
    if not addresses:
        raise Refused("the host has no address")
    for address in map(ipaddress.ip_address, addresses):
        if not address.is_global or address.is_multicast:
            raise Refused("not a public address")
    return addresses[0]


def _shut(sock: socket.socket) -> None:
    """End a read that is under way in another thread."""
    try:
        # Not the method of an SSL socket, which drops state that the read still uses.
        socket.socket.shutdown(sock, socket.SHUT_RDWR)
    except OSError:
        pass  # It has just closed.
