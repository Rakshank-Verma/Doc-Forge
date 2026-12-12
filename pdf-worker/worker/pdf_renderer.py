"""Turns a template + data into HTML, then HTML into a PDF."""
from jinja2 import Environment

# autoescape=True: values like "<script>" in the client's data are shown as text,
# so nobody can inject HTML into a document.
_jinja = Environment(autoescape=True)


def render_html(template_html: str, data: dict) -> str:
    """Fills the Jinja2 template with the request data."""
    return _jinja.from_string(template_html).render(**data)


def html_to_pdf(html: str) -> bytes:
    # Imported here because WeasyPrint needs system libraries (installed in the Docker image).
    from weasyprint import HTML
    from weasyprint.urls import URLFetcher

    # Security: only allow images embedded as "data:" URIs, never network downloads.
    # Templates and data come from clients, so otherwise a template could make our
    # server fetch internal URLs (an attack called SSRF). Blocked resources are skipped.
    only_embedded_files = URLFetcher(allowed_protocols={"data"})

    return HTML(string=html, url_fetcher=only_embedded_files).write_pdf()
