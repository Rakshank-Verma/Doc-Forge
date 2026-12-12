FROM python:3.12-slim

# System libraries WeasyPrint needs to lay out text, plus a basic font.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY worker ./worker

# Don't run as root.
RUN useradd --create-home worker
USER worker

CMD ["python", "-m", "worker.main"]
