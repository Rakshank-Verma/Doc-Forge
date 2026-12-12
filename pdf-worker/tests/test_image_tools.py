import base64
import io

from PIL import Image

from worker.image_tools import prepare_images


def make_base64_png(width: int, height: int) -> str:
    output = io.BytesIO()
    Image.new("RGB", (width, height), "navy").save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode()


def test_large_logo_is_shrunk_and_keeps_its_shape():
    data = prepare_images({"logo_base64": make_base64_png(2000, 1000), "name": "Acme"})

    assert "logo_base64" not in data
    assert data["name"] == "Acme"
    assert data["logo_data_uri"].startswith("data:image/png;base64,")

    png = base64.b64decode(data["logo_data_uri"].split(",", 1)[1])
    assert Image.open(io.BytesIO(png)).size == (400, 200)


def test_data_without_logo_is_unchanged():
    data = {"name": "Acme"}
    assert prepare_images(data) == {"name": "Acme"}
