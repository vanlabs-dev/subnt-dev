"""Makes the logo that the page shows from an image file that no one has checked."""

import io
import re
import subprocess
from xml.etree import ElementTree

from PIL import Image, ImageOps

SIZE = 96
# A larger file gets a palette.
MAX_FILE = 12 * 1024
FORMATS = ("PNG", "JPEG", "WEBP", "GIF", "ICO")
MAX_PIXELS = 25_000_000

SVG_SECONDS = 5
SVG_MEMORY = 512 * 1024**2
# Larger than the logo, because the empty edges are cut off after.
SVG_SIZE = 384

# Pillow itself refuses an image with twice this many. That also covers an image inside an ICO.
Image.MAX_IMAGE_PIXELS = MAX_PIXELS

INSIDE = re.compile(r"#.*|data:image/(png|jpeg|gif|webp)[;,].*", re.IGNORECASE | re.DOTALL)


class BadImage(Exception):
    pass


def to_logo(data: bytes) -> bytes:
    """A 96x96 PNG with the first frame of the image. Raises BadImage."""
    if data.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<"):
        data = _render_svg(data)
    try:
        with Image.open(io.BytesIO(data), formats=FORMATS) as opened:
            if opened.width * opened.height > MAX_PIXELS:
                raise BadImage("too many pixels")
            image = ImageOps.exif_transpose(opened).convert("RGBA")
    except BadImage:
        raise
    except Exception as error:
        # Pillow raises many kinds for a damaged file.
        raise BadImage(f"does not decode: {type(error).__name__}") from error
    edges = image.getchannel("A").getbbox()
    if edges is None:
        raise BadImage("empty")
    fitted = ImageOps.contain(image.crop(edges), (SIZE, SIZE), Image.Resampling.LANCZOS)
    logo = Image.new("RGBA", (SIZE, SIZE))
    logo.paste(fitted, ((SIZE - fitted.width) // 2, (SIZE - fitted.height) // 2))
    file = _png(logo)
    return file if len(file) <= MAX_FILE else _png(logo.quantize(method=Image.Quantize.FASTOCTREE))


def _png(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()


def check_svg(data: bytes) -> None:
    """Refuse an SVG that could make the renderer read anything but the SVG itself."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise BadImage("an SVG that is not UTF-8") from None
    if "<!doctype" in text.lower():
        raise BadImage("an SVG with a DOCTYPE")
    try:
        root = ElementTree.fromstring(text)
    except (ElementTree.ParseError, ValueError):
        raise BadImage("not an SVG") from None
    if root.tag.rpartition("}")[2] != "svg":
        raise BadImage("not an SVG")
    for element in root.iter():
        for name, value in element.attrib.items():
            if name.rpartition("}")[2].lower() == "href" and not INSIDE.fullmatch(value):
                raise BadImage("an SVG with a link to another file")


def _render_svg(data: bytes) -> bytes:
    check_svg(data)
    size = str(SVG_SIZE)
    command = ["prlimit", f"--as={SVG_MEMORY}", "resvg", "-w", size, "-h", size, "-", "-c"]
    try:
        done = subprocess.run(command, input=data, capture_output=True, timeout=SVG_SECONDS)
    except subprocess.TimeoutExpired:
        raise BadImage("an SVG that renders too slowly") from None
    except OSError as error:
        raise BadImage(f"no SVG renderer: {type(error).__name__}") from error
    if done.returncode:
        raise BadImage("an SVG that does not render")
    return done.stdout
