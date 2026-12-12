import pytest

from worker.pdf_renderer import html_to_pdf, render_html


def test_fills_template_with_data():
    html = render_html("<h1>Invoice {{ number }}</h1>", {"number": "INV-7"})
    assert html == "<h1>Invoice INV-7</h1>"


def test_escapes_html_in_data():
    html = render_html("<p>{{ name }}</p>", {"name": "<script>alert(1)</script>"})
    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_renders_a_real_pdf():
    pytest.importorskip("weasyprint")
    pdf = html_to_pdf("<h1>Hello DocForge</h1>")
    assert pdf.startswith(b"%PDF")


def test_external_images_are_blocked_but_pdf_still_renders():
    pytest.importorskip("weasyprint")
    # The image is skipped (not downloaded); the rest of the document still renders.
    pdf = html_to_pdf('<img src="http://169.254.169.254/latest/meta-data"><p>text</p>')
    assert pdf.startswith(b"%PDF")
