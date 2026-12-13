# BayesLab web app. Coolify builds this file and puts its proxy in front of port 8000.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    MPLCONFIGDIR=/tmp/matplotlib \
    HOST=0.0.0.0 \
    PORT=8000 \
    TRUST_PROXY=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY server.py .
COPY bonus ./bonus
COPY project_code ./project_code
COPY data ./data
COPY web ./web

# run as a normal user, not as root
RUN useradd --create-home --uid 1000 app
USER app

EXPOSE 8000

# the first start computes the main runs in the background, so give it some time
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=4)"

CMD ["python", "server.py"]
