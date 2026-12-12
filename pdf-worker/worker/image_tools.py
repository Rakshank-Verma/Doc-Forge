"""Image processing: shrinks logos before they go into a PDF, so files stay small."""
import base64
import io

from PIL import Image

MAX_LOGO_SIZE = 400  # pixels (width and height)


def shrink_logo(logo_base64: str) -> str:
    """Resizes a base64 image to at most 400x400 (keeping its shape) and returns a PNG data URI."""
    image = Image.open(io.BytesIO(base64.b64decode(logo_base64)))
    image.thumbnail((MAX_LOGO_SIZE, MAX_LOGO_SIZE))

    output = io.BytesIO()
    image.save(output, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode()


def prepare_images(data: dict) -> dict:
    """If the request has 'logo_base64', replace it with a smaller 'logo_data_uri' for the template."""
    if "logo_base64" not in data:
        return data
    prepared = dict(data)
    prepared["logo_data_uri"] = shrink_logo(prepared.pop("logo_base64"))
    return prepared
